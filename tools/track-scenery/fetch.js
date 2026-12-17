// Download OpenStreetMap features around each circuit from the Overpass API (raw, cached per track).
// Area features (land use, water, parks, big roads) come from a box around the circuit; buildings and
// small streets only from within ~420 m of the track, which keeps dense suburbs manageable.
const fs = require('fs');
const path = require('path');
const fits = JSON.parse(fs.readFileSync(path.join(__dirname, 'fits.json'), 'utf8'));
const TRACKS = process.argv[2];
const only = process.argv[3] ? process.argv[3].split(',') : Object.keys(fits);
const MARGIN = 800;   // metres beyond the circuit's extent
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

const toGeo = (f, x, y) => {
    const c = Math.cos(f.th), s = Math.sin(f.th);
    const gx = f.s * (c * x - s * y) + f.tx, gy = f.s * (s * x + c * y) + f.ty;
    return [f.lon0 + gx / f.kx, f.lat0 + gy / f.ky];
};

(async () => {
    fs.mkdirSync(path.join(__dirname, 'raw'), { recursive: true });
    for (const id of only) {
        const out = path.join(__dirname, 'raw', id + '.json');
        if (fs.existsSync(out)) { console.log(id, 'cached'); continue; }
        const f = fits[id];
        const def = JSON.parse(fs.readFileSync(path.join(TRACKS, id + '.json'), 'utf8'));
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const [x, y] of def.points) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
        const corners = [[minX - MARGIN, minY - MARGIN], [maxX + MARGIN, minY - MARGIN], [maxX + MARGIN, maxY + MARGIN], [minX - MARGIN, maxY + MARGIN]].map(([x, y]) => toGeo(f, x, y));
        const s = Math.min(...corners.map(c => c[1])), n = Math.max(...corners.map(c => c[1]));
        const w = Math.min(...corners.map(c => c[0])), e = Math.max(...corners.map(c => c[0]));
        const bb = `${s.toFixed(6)},${w.toFixed(6)},${n.toFixed(6)},${e.toFixed(6)}`;
        // the circuit as a lat/lon polyline (every ~60 m) for "around" filters
        const step = Math.max(1, Math.floor(def.points.length / 90));
        const line = def.points.filter((_, i) => i % step === 0).map(([x, y]) => toGeo(f, x, y)).map(([lo, la]) => `${la.toFixed(6)},${lo.toFixed(6)}`);
        line.push(line[0]);
        const around = `around:480,${line.join(',')}`;
        const q = `[out:json][timeout:180];(
way["landuse"](${bb});relation["landuse"]["type"="multipolygon"](${bb});
way["natural"~"^(wood|water|scrub|sand|beach|dune|grassland|heath|wetland|bare_rock)$"](${bb});relation["natural"~"^(wood|water|scrub|sand|beach)$"]["type"="multipolygon"](${bb});
way["leisure"~"^(golf_course|park|pitch|stadium|track|garden|marina|sports_centre)$"](${bb});relation["leisure"~"^(golf_course|park|stadium)$"](${bb});
way["waterway"~"^(riverbank|river|canal|stream|dock)$"](${bb});
way["amenity"="parking"](${bb});
way["man_made"~"^(pier|breakwater|groyne)$"](${bb});
nwr["attraction"~"^(big_wheel|roller_coaster)$"](${bb});
way["tourism"~"^(theme_park|zoo)$"](${bb});
way["leisure"~"^(swimming_pool|water_park)$"](${around});
way["highway"~"^(motorway|trunk|primary|secondary|tertiary|raceway|motorway_link|trunk_link|primary_link)$"](${bb});
way["railway"="rail"](${bb});
way["aeroway"~"^(runway|taxiway|apron)$"](${bb});
way["building"](${around});relation["building"]["type"="multipolygon"](${around});
way["highway"~"^(residential|unclassified|service|living_street|pedestrian)$"](${around});
way["building"~"^(grandstand|industrial|warehouse|commercial|retail|hangar)$"](${bb});
);out geom;`;
        for (let attempt = 0; attempt < 8; attempt++) {
            const ep = ENDPOINTS[attempt % ENDPOINTS.length];
            try {
                const r = await fetch(ep, { method: 'POST', body: 'data=' + encodeURIComponent(q),
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'f1-hub-racer-scenery/1.0 (local build script)' } });
                const t = await r.text();
                if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + t.replace(/\s+/g, ' ').slice(0, 120));
                if (t[0] !== '{') throw new Error('not JSON: ' + t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 160));
                const j = JSON.parse(t);
                if (j.remark && /runtime error|timed out/i.test(j.remark)) throw new Error('remark: ' + j.remark.slice(0, 120));
                fs.writeFileSync(out, t);
                console.log(id, 'via', new URL(ep).host, 'elements', j.elements.length, (t.length / 1e6).toFixed(1) + ' MB');
                break;
            } catch (err) {
                console.log(id, 'attempt', attempt + 1, new URL(ep).host, 'failed:', err.message);
                await new Promise(r => setTimeout(r, 6000));
            }
        }
        await new Promise(r => setTimeout(r, 3000));   // be polite to the public servers
    }
})();
