// Convert cached Overpass downloads into compact per-circuit scenery files in game coordinates.
// Output: static/tracks/scenery/<id>.json = { v, src, shapes: [[kind, [x0,y0,x1,y1,...], extra?], ...] }
const fs = require('fs');
const path = require('path');
const { buildSea } = require('./sea.js');
const fits = JSON.parse(fs.readFileSync(path.join(__dirname, 'fits.json'), 'utf8'));
const TRACKS = process.argv[2];
const OUT = path.join(TRACKS, 'scenery');
const only = process.argv[3] ? process.argv[3].split(',') : Object.keys(fits);
fs.mkdirSync(OUT, { recursive: true });

const INFIELD = { interlagos: 'grass', mexico: 'grass' };
const ORDER = { sea: -3, land: -2, infield: -1,  field: 0, urban: 1, industrial: 1, grass: 2, golf: 2, scrub: 3, pitch: 3, forest: 4, sand: 5, beach: 5, dune: 5, water: 6,
    pool: 7, carpark: 7, tarmac: 7, athletics: 7, runway: 7, rail: 8, river: 8, road: 9, raceway: 9, pier: 9.5, building: 10, stand: 11, coaster: 12, wheel: 12 };
// Natural shapes are drawn rounded (Chaikin) by the game, so they can be simplified harder
const LOOSE = new Set(['forest', 'grass', 'golf', 'scrub', 'field', 'sand', 'beach', 'dune', 'water', 'urban', 'industrial', 'river']);

function toGame(f, lon, lat) {
    const gx = (lon - f.lon0) * f.kx - f.tx, gy = (lat - f.lat0) * f.ky - f.ty;
    const c = Math.cos(-f.th), s = Math.sin(-f.th);
    return [(c * gx - s * gy) / f.s, (s * gx + c * gy) / f.s];
}

function clipBox(pts, [x0, y0, x1, y1]) {     // Sutherland-Hodgman against an axis-aligned box
    const edges = [[p => p[0] >= x0, (a, b) => [x0, a[1] + (b[1] - a[1]) * (x0 - a[0]) / (b[0] - a[0])]],
        [p => p[0] <= x1, (a, b) => [x1, a[1] + (b[1] - a[1]) * (x1 - a[0]) / (b[0] - a[0])]],
        [p => p[1] >= y0, (a, b) => [a[0] + (b[0] - a[0]) * (y0 - a[1]) / (b[1] - a[1]), y0]],
        [p => p[1] <= y1, (a, b) => [a[0] + (b[0] - a[0]) * (y1 - a[1]) / (b[1] - a[1]), y1]]];
    for (const [inside, cut] of edges) {
        const out = [];
        for (let i = 0; i < pts.length; i++) {
            const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i];
            if (inside(b)) { if (!inside(a)) out.push(cut(a, b)); out.push(b); } else if (inside(a)) out.push(cut(a, b));
        }
        pts = out; if (!pts.length) break;
    }
    return pts;
}
function simplify(pts, tol) {          // Douglas-Peucker
    if (pts.length < 4) return pts;
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
        const [a, b] = stack.pop();
        const [ax, ay] = pts[a], [bx, by] = pts[b];
        const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
        let md = 0, mi = -1;
        for (let i = a + 1; i < b; i++) { const d = Math.abs(dy * (pts[i][0] - ax) - dx * (pts[i][1] - ay)) / len; if (d > md) { md = d; mi = i; } }
        if (md > tol) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
    }
    return pts.filter((_, i) => keep[i]);
}
const area = pts => Math.abs(pts.reduce((a, [x, y], i) => { const [qx, qy] = pts[(i + 1) % pts.length]; return a + x * qy - qx * y; }, 0) / 2);

/** Join multipolygon member ways into closed rings. */
function rings(members) {
    const segs = members.filter(m => m.geometry && m.role !== 'inner').map(m => m.geometry.map(g => [g.lon, g.lat]));
    const out = [];
    while (segs.length) {
        let ring = segs.shift();
        let grew = true;
        while (grew && (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1])) {
            grew = false;
            for (let i = 0; i < segs.length; i++) {
                const sg = segs[i], end = ring[ring.length - 1];
                if (sg[0][0] === end[0] && sg[0][1] === end[1]) { ring = ring.concat(sg.slice(1)); segs.splice(i, 1); grew = true; break; }
                if (sg[sg.length - 1][0] === end[0] && sg[sg.length - 1][1] === end[1]) { ring = ring.concat(sg.slice(0, -1).reverse()); segs.splice(i, 1); grew = true; break; }
            }
        }
        out.push(ring);
    }
    return out;
}

function classify(t) {
    if (t.attraction === 'big_wheel') return { k: 'wheel', point: true };
    if (t.attraction === 'roller_coaster') return { k: 'coaster', line: true };
    if (['pier', 'breakwater', 'groyne'].includes(t.man_made)) return { k: 'pier', lineIfOpen: true, w: t.man_made === 'pier' ? 4 : 7 };
    if (t.leisure === 'swimming_pool') return { k: 'pool' };
    if (t.building) {
        const name = (t.name || '') + ' ' + (t['name:en'] || '');
        if (t.building === 'grandstand' || /grandstand|tribun|stand\b/i.test(name)) return { k: 'stand' };
        const kind = t.building;
        const res = ['house', 'residential', 'apartments', 'detached', 'semidetached_house', 'terrace', 'bungalow', 'villa'].includes(kind);
        const ind = ['industrial', 'warehouse', 'commercial', 'retail', 'hangar', 'garages', 'service', 'office', 'manufacture'].includes(kind);
        return { k: 'building', roof: res ? 'res' : ind ? 'ind' : 'other' };
    }
    const pitName = /pit\s*-?\s*lane|pit (entry|exit|road)|corsia box|voie des stands|boxengasse/i.test((t.name || '') + ' ' + (t['name:en'] || ''));
    if (t.highway === 'raceway') return { k: 'raceway', line: true, w: 9, pit: pitName };
    if (t.highway === 'service' && pitName) return { k: 'raceway', line: true, w: 9, pit: true };
    if (t.highway) {
        const w = { motorway: 20, trunk: 15, primary: 12, secondary: 10, tertiary: 8, motorway_link: 8, trunk_link: 8, primary_link: 8,
            residential: 6, unclassified: 6, living_street: 5, pedestrian: 5, service: 4 }[t.highway] || 5;
        return { k: 'road', line: true, w };
    }
    if (t.railway === 'rail') return { k: 'rail', line: true, w: 3 };
    if (t.waterway && ['river', 'canal', 'stream'].includes(t.waterway)) return { k: 'river', line: true, w: t.waterway === 'river' ? 14 : t.waterway === 'canal' ? 9 : 3 };
    if (t.aeroway === 'runway' || t.aeroway === 'taxiway') return { k: 'runway', line: true, w: t.aeroway === 'runway' ? 45 : 18 };
    if (t.aeroway === 'apron') return { k: 'runway' };
    if (t.natural === 'water' || t.waterway === 'riverbank' || t.waterway === 'dock' || ['reservoir', 'basin'].includes(t.landuse) || t.leisure === 'marina')
        return { k: 'water', marina: t.leisure === 'marina' || ['harbour', 'marina', 'dock'].includes(t.water) || t.waterway === 'dock' || t.harbour === 'yes' };
    if (t.natural === 'beach') return { k: 'beach' };
    if (t.natural === 'dune') return { k: 'dune' };
    if (t.leisure === 'golf_course') return { k: 'golf' };
    if (t.natural === 'wood' || t.landuse === 'forest') return { k: 'forest' };
    if (t.leisure === 'pitch') return { k: 'pitch' };
    if (t.leisure === 'track') return { k: 'athletics' };
    if (t.leisure === 'stadium' || t.leisure === 'sports_centre') return { k: 'tarmac', c: '#7d7d88', big: false };
    if (t.amenity === 'parking') return { k: 'carpark' };
    if (['sand', 'beach', 'bare_rock'].includes(t.natural) || ['construction', 'brownfield', 'quarry', 'landfill'].includes(t.landuse)) return { k: 'sand' };
    if (t.natural === 'scrub' || t.natural === 'heath') return { k: 'scrub' };
    if (t.natural === 'wetland' || t.leisure === 'water_park' || ['theme_park', 'zoo'].includes(t.tourism)) return { k: 'grass' };
    if (['grass', 'meadow', 'recreation_ground', 'village_green', 'greenfield', 'cemetery', 'allotments'].includes(t.landuse) || t.natural === 'grassland' || ['park', 'garden'].includes(t.leisure)) return { k: 'grass' };
    if (['farmland', 'farmyard', 'orchard', 'vineyard', 'plant_nursery'].includes(t.landuse)) return { k: 'field', crop: /palm/i.test((t.trees || '') + (t.crop || '')) ? 2 : t.landuse === 'orchard' || t.landuse === 'vineyard' ? 1 : undefined };
    if (t.landuse === 'residential') return { k: 'urban' };
    if (['commercial', 'retail', 'industrial', 'railway', 'garages', 'military', 'education', 'institutional', 'religious'].includes(t.landuse)) return { k: 'industrial', big: t.landuse === 'industrial' || t.landuse === 'commercial' || t.landuse === 'retail' ? undefined : false };
    return null;
}

for (const id of only) {
    const raw = path.join(__dirname, 'raw', id + '.json');
    if (!fs.existsSync(raw)) { console.log(id, 'no download yet'); continue; }
    const f = fits[id];
    const def = JSON.parse(fs.readFileSync(path.join(TRACKS, id + '.json'), 'utf8'));
    const C = def.points.map(p => [p[0], p[1]]);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of C) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
    const M = 800;
    // distance to the circuit, on a grid
    const cell = 50, grid = new Map(), key = (a, b) => a + ',' + b;
    const dense = [];
    for (let i = 0; i < C.length; i++) { const [ax, ay] = C[i], [bx, by] = C[(i + 1) % C.length]; const k = Math.ceil(Math.hypot(bx - ax, by - ay) / 5); for (let j = 0; j < k; j++) dense.push([ax + (bx - ax) * j / k, ay + (by - ay) * j / k]); }
    dense.forEach(([x, y]) => { const k = key(Math.floor(x / cell), Math.floor(y / cell)); (grid.get(k) || grid.set(k, []).get(k)).push([x, y]); });
    const dist = (x, y) => {
        const cx = Math.floor(x / cell), cy = Math.floor(y / cell); let bd = Infinity;
        for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) for (const [px, py] of grid.get(key(cx + a, cy + b)) || []) bd = Math.min(bd, Math.hypot(px - x, py - y));
        return bd;
    };
    const j = JSON.parse(fs.readFileSync(raw, 'utf8'));
    const shapes = [];
    let dropped = 0, circuit = 0;
    const wheels = [];
    for (const el of j.elements) {
        const t = el.tags || {};
        let cls = classify(t);
        if (!cls) continue;
        const parts = el.type === 'way' ? [el.geometry.map(g => [g.lon, g.lat])] : el.type === 'relation' ? rings(el.members || []) : el.type === 'node' ? [[[el.lon, el.lat]]] : [];
        for (const part of parts) {
            if (!part || !part.length) continue;
            let pts = part.map(([lo, la]) => toGame(f, lo, la));
            // a fairground wheel: a point, or a short line (its outline from above): keep its centre and size
            if (cls.point) {
                let cx = 0, cy = 0; for (const [x, y] of pts) { cx += x; cy += y; } cx /= pts.length; cy /= pts.length;
                const r = pts.length > 1 ? Math.max(14, Math.min(40, Math.max(...pts.map(([x, y]) => Math.hypot(x - cx, y - cy))))) : 22;
                if (!(cx > minX - M && cx < maxX + M && cy > minY - M && cy < maxY + M)) { dropped++; continue; }
                if (!wheels.some(([x, y]) => Math.hypot(x - cx, y - cy) < 30)) { wheels.push([cx, cy]); shapes.push(['wheel', [Math.round(cx), Math.round(cy)], { r: Math.round(r) }]); }
                continue;
            }
            if (pts.length < 2) continue;
            const ring = pts.length > 3 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1];
            if (cls.lineIfOpen && !ring) { cls = { ...cls, line: true }; }
            const closed = !cls.line && pts.length > 3;
            if (closed && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts = pts.slice(0, -1);
            // outside the area we draw?
            const inBox = pts.some(([x, y]) => x > minX - M && x < maxX + M && y > minY - M && y < maxY + M);
            if (!inBox) { dropped++; continue; }
            // a whole sea or lake (the Caspian at Baku) would be hundreds of km across: cut it to the area we draw
            if (closed) { const B = [minX - M - 300, minY - M - 300, maxX + M + 300, maxY + M + 300]; if (pts.some(([x, y]) => x < B[0] || x > B[2] || y < B[1] || y > B[3])) { pts = clipBox(pts, B); if (pts.length < 3) { dropped++; continue; } } }
            const near = Math.min(...pts.filter((_, i) => i % 3 === 0).map(([x, y]) => dist(x, y)));
            // the circuit itself is drawn by the game
            if (cls.k === 'raceway') {
                const on = pts.filter(([x, y]) => dist(x, y) < 12).length / pts.length;
                if (on > 0.6) { circuit++; continue; }
            }
            if (cls.k === 'building') { const a = area(pts); if (a < 25 || (near > 480 && a < 1500)) { dropped++; continue; } }
            // whole-venue outlines (a circuit tagged as one big sports centre) would paint everything grey
            if (cls.big === false && area(pts) > 40000) { dropped++; continue; }
            // ...and a whole island tagged as one town (Yas) would paint over its marinas
            if ((cls.k === 'urban' || cls.k === 'industrial') && area(pts) > 8e6) { dropped++; continue; }
            if (cls.k === 'road' && ['residential', 'unclassified', 'service', 'living_street', 'pedestrian'].includes(t.highway) && near > 600) { dropped++; continue; }
            if (closed && area(pts) < 30 && cls.k !== 'building' && cls.k !== 'stand' && cls.k !== 'pool') { dropped++; continue; }
            const tol = cls.k === 'building' || cls.k === 'stand' || cls.k === 'pool' ? 0.6 : LOOSE.has(cls.k) && !cls.line ? 2.5 : 1.5;
            pts = simplify(pts, tol);
            if (pts.length < (cls.line ? 2 : 3)) { dropped++; continue; }
            const flat = [];
            for (const [x, y] of pts) flat.push(Math.round(x * 2) / 2, Math.round(y * 2) / 2);
            const extra = {};
            if (cls.w) extra.w = cls.w;
            if (cls.c) extra.c = cls.c;
            if (cls.roof) extra.r = cls.roof;
            if (cls.pit) extra.pit = 1;
            if (cls.marina) extra.m = 1;
            if (cls.crop) extra.o = cls.crop;           // 1 orchard or vineyard, 2 palm plantation
            if (cls.k === 'raceway' && /sopraelevat|alta velocit|banking|anello|oval/i.test((t.name || '') + ' ' + (t.description || ''))) extra.bank = 1;
            if (cls.line) extra.l = 1;
            if ((cls.k === 'stand' || cls.k === 'building') && t.name) extra.n = String(t.name).slice(0, 40);
            shapes.push([cls.k, flat, Object.keys(extra).length ? extra : undefined]);
        }
    }
    // The sea: OSM only has coastlines (land on the left), so rebuild the water inside our box from them
    const coastFile = path.join(__dirname, 'raw', id + '.coast.json');
    if (fs.existsSync(coastFile)) {
        const ways = JSON.parse(fs.readFileSync(coastFile, 'utf8')).elements.filter(e => e.geometry).map(e => e.geometry.map(g => toGame(f, g.lon, g.lat)));
        // the sea reaches further than the land data (the coastline download covers ~0.8 km more): less of a hard edge
        const SM = M + 650;
        const { sea, land } = buildSea(ways, [minX - SM, minY - SM, maxX + SM, maxY + SM]);
        const put = (k, poly) => { const pts = simplify(poly, 2); const flat = []; for (const [x, y] of pts) flat.push(Math.round(x * 2) / 2, Math.round(y * 2) / 2); shapes.push([k, flat]); };
        sea.forEach(p => put('sea', p)); land.forEach(p => put('land', p));
        console.log(id, 'sea polygons', sea.length, 'islands', land.length);
    }
    // City circuits: the ground is city-coloured, so the infield (inside the circuit) gets its own grass
    if (INFIELD[id]) { const ring = simplify(C, 2); const flat = []; for (const [x, y] of ring) flat.push(Math.round(x * 2) / 2, Math.round(y * 2) / 2); shapes.push([INFIELD[id], flat, { infield: 1 }]); }
    // The pit lane: a raceway or service road running alongside the start straight. Which side is it on?
    let pit = null;
    {
        const n = C.length, S = [0];
        for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(C[i][0] - C[i - 1][0], C[i][1] - C[i - 1][1]));
        const L = S[n - 1] + Math.hypot(C[0][0] - C[n - 1][0], C[0][1] - C[n - 1][1]);
        let votes = 0, count = 0;
        for (const sh of shapes) {
            if (!(sh[2] && sh[2].pit)) continue;
            const flat = sh[1], samples = [];
            for (let k = 0; k + 3 < flat.length; k += 2) {                 // every ~5 m along the lane
                const ax = flat[k], ay = flat[k + 1], bx = flat[k + 2], by = flat[k + 3];
                const m = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 5));
                for (let q = 0; q < m; q++) samples.push([ax + (bx - ax) * q / m, ay + (by - ay) * q / m]);
            }
            for (const [px, py] of samples) {
                let bi = 0, bd = Infinity;
                for (let i = 0; i < n; i++) { const d = (C[i][0] - px) ** 2 + (C[i][1] - py) ** 2; if (d < bd) { bd = d; bi = i; } }
                const sPos = Math.min(S[bi], L - S[bi]);
                if (sPos > 300) continue;
                const j = (bi + 1) % n, tx = C[j][0] - C[bi][0], ty = C[j][1] - C[bi][1], tl = Math.hypot(tx, ty) || 1;
                const lat = (tx * (py - C[bi][1]) - ty * (px - C[bi][0])) / tl;
                if (Math.abs(lat) < 7 || Math.abs(lat) > 60) continue;
                votes += Math.sign(lat); count++;
            }
        }
        if (count >= 8 && Math.abs(votes) > count * 0.6) pit = { side: votes >= 0 ? 1 : -1, n: count };
    }
    // Are the gravel traps mapped? (sand within 60 m of the track at several places)
    const gravel = shapes.filter(sh => sh[0] === 'sand' && (() => { for (let k = 0; k < sh[1].length; k += 2) if (dist(sh[1][k], sh[1][k + 1]) < 60) return true; return false; })()).length;
    // Individually mapped trees and tree rows
    const treePts = [];
    const treeFile = path.join(__dirname, 'raw', id + '.trees.json');
    if (fs.existsSync(treeFile)) {
        for (const el of JSON.parse(fs.readFileSync(treeFile, 'utf8')).elements) {
            if (el.type === 'node') treePts.push(toGame(f, el.lon, el.lat));
            else if (el.geometry) {
                const pts = el.geometry.map(g => toGame(f, g.lon, g.lat));
                for (let i = 0; i < pts.length - 1; i++) {
                    const [ax, ay] = pts[i], [bx, by] = pts[i + 1], m = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 6));
                    for (let q = 0; q < m; q++) treePts.push([ax + (bx - ax) * q / m, ay + (by - ay) * q / m]);
                }
            }
        }
    }
    const trees = [];
    for (const [x, y] of treePts) if (dist(x, y) > 10) trees.push(Math.round(x * 2) / 2, Math.round(y * 2) / 2);
    shapes.sort((a, b) => (a[2] && a[2].infield ? -1 : ORDER[a[0]]) - (b[2] && b[2].infield ? -1 : ORDER[b[0]]));
    const json = JSON.stringify({ v: 1, src: 'OpenStreetMap contributors (ODbL)', pit, gravel, trees, shapes: shapes.map(s => s[2] ? s : s.slice(0, 2)) });
    fs.writeFileSync(path.join(OUT, id + '.json'), json);
    const counts = {}; for (const s of shapes) counts[s[0]] = (counts[s[0]] || 0) + 1;
    console.log(id.padEnd(12), 'trees', trees.length / 2, 'gravel', gravel, 'pit', pit ? (pit.side > 0 ? 'left' : 'right') + '/' + pit.n : 'none', (json.length / 1024).toFixed(0) + ' KB', 'shapes', shapes.length, 'dropped', dropped, 'circuit ways', circuit, JSON.stringify(counts));
}
