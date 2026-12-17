// Download individually mapped trees (natural=tree nodes) and tree rows (natural=tree_row ways) within
// ~480 m of each circuit into raw/<id>.trees.json. convert.js adds them to the scenery file.
const fs = require('fs');
const path = require('path');
const fits = JSON.parse(fs.readFileSync(path.join(__dirname, 'fits.json'), 'utf8'));
const TRACKS = process.argv[2];
const only = process.argv[3] ? process.argv[3].split(',') : Object.keys(fits);
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const toGeo = (f, x, y) => {
    const c = Math.cos(f.th), s = Math.sin(f.th);
    const gx = f.s * (c * x - s * y) + f.tx, gy = f.s * (s * x + c * y) + f.ty;
    return [f.lon0 + gx / f.kx, f.lat0 + gy / f.ky];
};
(async () => {
    for (const id of only) {
        const out = path.join(__dirname, 'raw', id + '.trees.json');
        if (fs.existsSync(out)) { console.log(id, 'cached'); continue; }
        const f = fits[id];
        const def = JSON.parse(fs.readFileSync(path.join(TRACKS, id + '.json'), 'utf8'));
        const step = Math.max(1, Math.floor(def.points.length / 90));
        const line = def.points.filter((_, i) => i % step === 0).map(([x, y]) => toGeo(f, x, y)).map(([lo, la]) => `${la.toFixed(6)},${lo.toFixed(6)}`);
        line.push(line[0]);
        const around = `around:480,${line.join(',')}`;
        const q = `[out:json][timeout:120];(node["natural"="tree"](${around});way["natural"="tree_row"](${around}););out geom;`;
        for (let attempt = 0; attempt < 8; attempt++) {
            const ep = ENDPOINTS[attempt % ENDPOINTS.length];
            try {
                const r = await fetch(ep, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'f1-hub-racer-scenery/1.0 (local build script)' } });
                const t = await r.text();
                if (!r.ok || t[0] !== '{') throw new Error('HTTP ' + r.status + ' ' + t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 100));
                fs.writeFileSync(out, t);
                const els = JSON.parse(t).elements;
                console.log(id, 'trees', els.filter(e => e.type === 'node').length, 'rows', els.filter(e => e.type === 'way').length);
                break;
            } catch (err) { console.log(id, 'attempt', attempt + 1, 'failed:', err.message); await new Promise(r => setTimeout(r, 6000)); }
        }
        await new Promise(r => setTimeout(r, 2500));
    }
})();
