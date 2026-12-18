// Fit each game circuit (local metres) onto its real-world outline (lon/lat) with a similarity
// transform: geo-local metres = s * R(theta) * game + t. Writes fits.json.
const fs = require('fs');
const path = require('path');
const TRACKS = process.argv[2];               // static/tracks directory
const MAP = {
    austin: 'us-2012', hungaroring: 'hu-1986', catalunya: 'es-1991', melbourne: 'au-1953', mexico: 'mx-1962',
    montreal: 'ca-1978', monza: 'it-1922', bahrain: 'bh-2002', interlagos: 'br-1940', sepang: 'my-1999',
    shanghai: 'cn-2004', silverstone: 'gb-1948', spa: 'be-1925', redbullring: 'at-1969', suzuka: 'jp-1962',
    yasmarina: 'ae-2009', zandvoort: 'nl-1948', lusail: 'qa-2004', monaco: 'mc-1929',
    jeddah: 'sa-2021', miami: 'us-2022', madring: 'es-2026', baku: 'az-2016', marinabay: 'sg-2008', lasvegas: 'us-2023',
};
const geo = JSON.parse(fs.readFileSync(path.join(__dirname, 'f1-circuits.geojson'), 'utf8'));
const R = 6371008.8, rad = Math.PI / 180;

function resample(pts, step, closed) {
    const out = [];
    const n = pts.length, m = closed ? n : n - 1;
    for (let i = 0; i < m; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % n];
        const k = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
        for (let j = 0; j < k; j++) out.push([ax + (bx - ax) * j / k, ay + (by - ay) * j / k]);
    }
    return out;
}

const fits = {};
for (const [id, gid] of Object.entries(MAP)) {
    const feat = geo.features.find(f => f.properties.id === gid);
    const coords = feat.geometry.coordinates;
    const lat0 = coords.reduce((a, c) => a + c[1], 0) / coords.length, lon0 = coords.reduce((a, c) => a + c[0], 0) / coords.length;
    const kx = R * rad * Math.cos(lat0 * rad), ky = R * rad;
    const G = resample(coords.map(([lo, la]) => [(lo - lon0) * kx, (la - lat0) * ky]), 2, true);
    const def = JSON.parse(fs.readFileSync(path.join(TRACKS, id + '.json'), 'utf8'));
    const P = resample(def.points.map(p => [p[0], p[1]]), 6, true);
    // grid for nearest-point lookups on the geo line
    const cell = 20, grid = new Map(), key = (a, b) => a + ',' + b;
    G.forEach((g, i) => { const k = key(Math.floor(g[0] / cell), Math.floor(g[1] / cell)); (grid.get(k) || grid.set(k, []).get(k)).push(i); });
    const nearest = (x, y) => {
        const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
        let best = -1, bd = Infinity;
        for (let r = 1; r <= 12 && best < 0; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (const i of grid.get(key(cx + a, cy + b)) || []) {
            const d = (G[i][0] - x) ** 2 + (G[i][1] - y) ** 2; if (d < bd) { bd = d; best = i; }
        }
        if (best < 0) for (let i = 0; i < G.length; i++) { const d = (G[i][0] - x) ** 2 + (G[i][1] - y) ** 2; if (d < bd) { bd = d; best = i; } }
        return best;
    };
    let bestFit = null;
    for (const th0 of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.3, -0.3]) for (const flip of [1]) {
        // initial guess: centroids, given rotation, scale 1
        const pc = P.reduce((a, p) => [a[0] + p[0] / P.length, a[1] + p[1] / P.length], [0, 0]);
        const gc = G.reduce((a, p) => [a[0] + p[0] / G.length, a[1] + p[1] / G.length], [0, 0]);
        let s = 1, th = th0, tx = gc[0] - (Math.cos(th) * pc[0] - Math.sin(th) * pc[1]), ty = gc[1] - (Math.sin(th) * pc[0] + Math.cos(th) * pc[1]);
        let rms = Infinity;
        for (let it = 0; it < 60; it++) {
            const c = Math.cos(th), sn = Math.sin(th);
            const A = P.map(([x, y]) => [s * (c * x - sn * y) + tx, s * (sn * x + c * y) + ty]);
            const B = A.map(([x, y]) => G[nearest(x, y)]);
            // similarity Procrustes from P (source) to B (targets)
            const n = P.length;
            const mp = P.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n], [0, 0]), mb = B.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n], [0, 0]);
            let sxx = 0, sxy = 0, varP = 0;
            for (let i = 0; i < n; i++) {
                const px = P[i][0] - mp[0], py = P[i][1] - mp[1], bx = B[i][0] - mb[0], by = B[i][1] - mb[1];
                sxx += px * bx + py * by; sxy += px * by - py * bx; varP += px * px + py * py;
            }
            th = Math.atan2(sxy, sxx); s = 1;   // both are in metres: rigid fit
            const c2 = Math.cos(th), s2 = Math.sin(th);
            tx = mb[0] - s * (c2 * mp[0] - s2 * mp[1]); ty = mb[1] - s * (s2 * mp[0] + c2 * mp[1]);
            rms = Math.sqrt(A.reduce((a, [x, y], i) => a + (x - B[i][0]) ** 2 + (y - B[i][1]) ** 2, 0) / n);
        }
        if (!bestFit || rms < bestFit.rms) bestFit = { s, th, tx, ty, rms };
    }
    fits[id] = { gid, lat0, lon0, kx, ky, ...bestFit };
    console.log(id.padEnd(12), 'rms', bestFit.rms.toFixed(1), 'm  scale', bestFit.s.toFixed(4), ' rot', (bestFit.th * 180 / Math.PI).toFixed(2), 'deg');
}
fs.writeFileSync(path.join(__dirname, 'fits.json'), JSON.stringify(fits, null, 1));
