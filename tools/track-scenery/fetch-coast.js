// Download OSM coastlines (natural=coastline ways) around the coastal circuits into raw/<id>.coast.json.
// The sea isn't mapped as polygons in OSM: convert.js rebuilds it from these lines.
const fs = require('fs');
const path = require('path');
const fits = JSON.parse(fs.readFileSync(path.join(__dirname, 'fits.json'), 'utf8'));
const TRACKS = process.argv[2];
const ids = (process.argv[3] || 'yasmarina,monaco,zandvoort,melbourne,lusail').split(',');
const MARGIN = 800;
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const toGeo = (f, x, y) => {
    const c = Math.cos(f.th), s = Math.sin(f.th);
    const gx = f.s * (c * x - s * y) + f.tx, gy = f.s * (s * x + c * y) + f.ty;
    return [f.lon0 + gx / f.kx, f.lat0 + gy / f.ky];
};
(async () => {
    for (const id of ids) {
        const out = path.join(__dirname, 'raw', id + '.coast.json');
        if (fs.existsSync(out)) { console.log(id, 'cached'); continue; }
        const f = fits[id];
        const def = JSON.parse(fs.readFileSync(path.join(TRACKS, id + '.json'), 'utf8'));
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const [x, y] of def.points) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
        const c = [[minX - MARGIN, minY - MARGIN], [maxX + MARGIN, maxY + MARGIN]].map(([x, y]) => toGeo(f, x, y));
        // a generous box: whole coastline ways are returned, the converter clips them
        const s = Math.min(c[0][1], c[1][1]) - 0.01, n = Math.max(c[0][1], c[1][1]) + 0.01;
        const w = Math.min(c[0][0], c[1][0]) - 0.01, e = Math.max(c[0][0], c[1][0]) + 0.01;
        const q = `[out:json][timeout:90];way["natural"="coastline"](${s},${w},${n},${e});out geom;`;
        for (let attempt = 0; attempt < 6; attempt++) {
            const ep = ENDPOINTS[attempt % ENDPOINTS.length];
            try {
                const r = await fetch(ep, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'f1-hub-racer-scenery/1.0 (local build script)' } });
                const t = await r.text();
                if (!r.ok || t[0] !== '{') throw new Error('HTTP ' + r.status + ' ' + t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 100));
                fs.writeFileSync(out, t);
                console.log(id, 'coastline ways', JSON.parse(t).elements.length);
                break;
            } catch (err) { console.log(id, 'attempt', attempt + 1, 'failed:', err.message); await new Promise(r => setTimeout(r, 5000)); }
        }
    }
})();
