// Hand-traced surroundings for circuits, for anything the OpenStreetMap scenery files
// (tracks/scenery/<id>.json, built from OSM data around each circuit) don't cover.
// World coordinates: metres, x east, y north, same frame as the circuit's centreline.
//
// Each circuit can have:
//   shapes: [{ k: kind, p: [[x, y], ...], label?, c? }]   polygons (or polylines for k: 'road')
//   noAutoPits / noAutoStands: drop the generic pit building / auto grandstands
//   randomTrees: multiplier for the scattered trees
//
// Kinds: field, grass, golf, forest (noFill: trees only), water, sand, gravel, tarmac, carpark, banking,
//        urban, road (w = width), building (c = roof colour), stand, tent
//
// When tracing from a satellite crop, write the points in the crop's pixels and convert them with
// traced(cal, shapes), cal = { x0, y0, sx, sy }: world x = x0 + px * sx, world y = y0 - py * sy.
export function traced(cal, shapes) {
    const conv = ([u, v]) => [+(cal.x0 + u * cal.sx).toFixed(1), +(cal.y0 - v * cal.sy).toFixed(1)];
    return shapes.map(([k, pts, extra]) => ({ k, p: pts.map(conv), ...(extra || {}) }));
}

export const REAL = {};

// ---------- Cartoon look ----------
// The scenery is drawn like the cars: flat bold fills, rounded shapes, an ink outline and one soft shadow
// (light from the top left in world terms). Real map data says where things are; these say how they look.

/** Chaikin corner cutting: rounds a jagged map polygon into a clean blobby outline. */
export function rounded(p, iterations = 2) {
    let pts = p;
    for (let it = 0; it < iterations; it++) {
        const out = [];
        for (let i = 0; i < pts.length; i++) {
            const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
            out.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25], [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
        }
        pts = out;
    }
    return pts;
}

/** Direction of a polygon's longest side, radians: lines up car-park bays and crop rows with the plot. */
export function longAxis(p) {
    let best = 0, a = 0;
    p.forEach(([ax, ay], k) => { const [bx, by] = p[(k + 1) % p.length], d = Math.hypot(bx - ax, by - ay); if (d > best) { best = d; a = Math.atan2(by - ay, bx - ax); } });
    return a;
}

/** A cheap repeatable hash of a polygon, to pick its colour from a palette the same way every time. */
export const polyHash = p => Math.abs(Math.round(p[0][0] * 7.31 + p[0][1] * 3.17 + p.length * 13)) >>> 0;

function tile(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
export const TEAM = ['#E8002D', '#FF8000', '#27F4D2', '#3671C6', '#FFD12E', '#229971', '#0093CC', '#FF87BC', '#64C4FF', '#B6BABD', '#ffffff', '#6692FF'];

/** Spectators: a confetti of heads and shirts over the seat rows. */
export const crowdTile = tile(64, 64, g => {
    const shirts = TEAM.concat(['#ffffff', '#ffffff', '#f4d35e', '#ee964b']);
    let seed = 7;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let y = 4; y < 64; y += 8) for (let x = 4; x < 64; x += 8) {
        if (rnd() < 0.3) continue;                                     // empty seats
        g.fillStyle = shirts[Math.floor(rnd() * shirts.length)];
        g.beginPath(); g.arc(x + (rnd() - 0.5) * 2, y + (rnd() - 0.5) * 2, 2.6, 0, Math.PI * 2); g.fill();
    }
});

/** Car-park bays, two rows per tile, about half full of brightly coloured cars. 4 px = 1 m. */
export const carParkTile = tile(80, 88, (g, w) => {
    g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1.2;
    for (const row of [0, 44]) {
        for (let x = 0; x <= w; x += 10) { g.beginPath(); g.moveTo(x, row + 2); g.lineTo(x, row + 21); g.moveTo(x, row + 23); g.lineTo(x, row + 42); g.stroke(); }
        for (let k = 0; k < 16; k++) {
            if ((k * 7 + row * 3) % 10 < 5) continue;
            const x = (k % 8) * 10 + 1.5, y = row + (k < 8 ? 3 : 24);
            g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.roundRect(x + 1, y + 1.5, 7, 16, 2.5); g.fill();
            g.fillStyle = TEAM[(k * 5 + row) % TEAM.length]; g.beginPath(); g.roundRect(x, y, 7, 16, 2.5); g.fill();
            g.fillStyle = 'rgba(30,40,60,0.75)'; g.fillRect(x + 1, y + (k < 8 ? 4 : 9), 5, 3);
        }
    }
});

/** Crop rows over a field's own colour, and an orchard's rows of trees. */
export const rowsTile = tile(16, 16, g => { g.fillStyle = 'rgba(0,0,0,0.09)'; g.fillRect(0, 0, 16, 6); g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(0, 8, 16, 2); });
export const orchardTile = tile(24, 24, g => { g.fillStyle = 'rgba(25,70,25,0.55)'; g.beginPath(); g.arc(6, 6, 5, 0, Math.PI * 2); g.arc(18, 18, 5, 0, Math.PI * 2); g.fill(); });
/** Golf fairways and football pitches: broad mown stripes. */
export const mowTile = tile(32, 32, g => { g.fillStyle = 'rgba(255,255,255,0.1)'; g.fillRect(0, 0, 16, 32); });
/** Sand ripples for deserts, dunes and beaches. */
export const rippleTile = tile(64, 64, g => {
    g.strokeStyle = 'rgba(150,100,30,0.16)'; g.lineWidth = 2; g.lineCap = 'round';
    for (let k = 0; k < 6; k++) { const y = 6 + k * 10; g.beginPath(); g.moveTo(4, y); g.quadraticCurveTo(20, y - 5, 32, y); g.quadraticCurveTo(44, y + 5, 60, y); g.stroke(); }
});

export const INK = '#1e1e2a';

/** A yacht, motorboat or sailing dinghy seen from above. b = { x, y, a, len, c, sail?, wake? } */
export function drawBoat(ctx, b, night) {
    const L = b.len, w = L * (b.sail ? 0.34 : 0.38);
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a);
    if (b.wake) {                                                   // a white V behind a moving boat
        ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 0.7; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-L * 0.45, w * 0.4); ctx.lineTo(-L * 2.2, w * 1.9); ctx.moveTo(-L * 0.45, -w * 0.4); ctx.lineTo(-L * 2.2, -w * 1.9); ctx.stroke();
        ctx.lineCap = 'butt';
    }
    const hull = () => {
        ctx.beginPath(); ctx.moveTo(-L / 2, -w / 2); ctx.lineTo(L * 0.12, -w / 2);
        ctx.quadraticCurveTo(L * 0.42, -w * 0.42, L / 2, 0); ctx.quadraticCurveTo(L * 0.42, w * 0.42, L * 0.12, w / 2);
        ctx.lineTo(-L / 2, w / 2); ctx.closePath();
    };
    ctx.save(); ctx.translate(0.6, -0.6); hull(); ctx.fillStyle = 'rgba(0,30,60,0.3)'; ctx.fill(); ctx.restore();
    hull(); ctx.fillStyle = night ? '#9aa0b4' : '#fbfbff'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.3; ctx.stroke();
    if (b.sail) {                                                   // a fat white sail on its boom, a coloured masthead
        ctx.fillStyle = night ? '#b8bccc' : '#ffffff';
        ctx.beginPath(); ctx.moveTo(L * 0.15, 0); ctx.quadraticCurveTo(-L * 0.1, w * 1.4, -L * 0.45, w * 0.35); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = b.c; ctx.beginPath(); ctx.arc(L * 0.15, 0, Math.max(0.35, w * 0.2), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else {                                                        // a coloured deck, a white cabin and a dark windscreen
        ctx.fillStyle = night ? '#55586a' : b.c;
        ctx.beginPath(); ctx.roundRect(-L * 0.38, -w * 0.32, L * 0.56, w * 0.64, w * 0.2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.roundRect(-L * 0.26, -w * 0.2, L * 0.28, w * 0.4, w * 0.12); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#26324a'; ctx.beginPath(); ctx.roundRect(L * 0.04, -w * 0.22, L * 0.07, w * 0.44, w * 0.08); ctx.fill();
    }
    ctx.restore();
}

/** A beach umbrella and a towel. u = { x, y, a, c, t } */
export function drawUmbrella(ctx, u) {
    ctx.save(); ctx.translate(u.x, u.y); ctx.rotate(u.a);
    ctx.fillStyle = u.t; ctx.fillRect(1.0, -0.55, 1.9, 1.1);                                   // towel
    ctx.fillStyle = 'rgba(110,70,10,0.25)'; ctx.beginPath(); ctx.arc(0.4, -0.4, 1.3, 0, Math.PI * 2); ctx.fill();
    for (let k = 0; k < 8; k++) {
        ctx.fillStyle = k % 2 ? '#ffffff' : u.c;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 1.3, k * Math.PI / 4, (k + 1) * Math.PI / 4); ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = INK; ctx.lineWidth = 0.15; ctx.beginPath(); ctx.arc(0, 0, 1.3, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
}

/** The fairground wheel: a ring of coloured gondolas round a hub (stylised: a real one is a line from above). */
export function drawWheel(ctx, f) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.arc(f.x + 4, f.y - 4, f.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#f4f4f8'; ctx.lineWidth = 1.3; ctx.stroke();
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; ctx.moveTo(f.x, f.y); ctx.lineTo(f.x + Math.cos(a) * f.r, f.y + Math.sin(a) * f.r); }
    ctx.stroke();
    for (let k = 0; k < 16; k++) {
        const a = k / 16 * Math.PI * 2;
        ctx.fillStyle = ['#E8002D', '#FFD12E', '#27F4D2', '#FF8000'][k % 4];
        ctx.beginPath(); ctx.arc(f.x + Math.cos(a) * f.r, f.y + Math.sin(a) * f.r, Math.max(1.6, f.r * 0.09), 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 0.3; ctx.stroke();
    }
    ctx.fillStyle = '#E8002D'; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 0.12, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = INK; ctx.stroke();
}

/** A rollercoaster: a red track on white ties, with its shadow on the ground. pts = [[x, y], ...] */
export function drawCoaster(ctx, pts) {
    const line = () => { ctx.beginPath(); pts.forEach(([px, py], k) => k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)); };
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.save(); ctx.translate(2.5, -2.5); line(); ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.lineWidth = 2.4; ctx.stroke(); ctx.restore();
    line(); ctx.strokeStyle = INK; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.strokeStyle = '#E8002D'; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.8; ctx.setLineDash([0.4, 1.6]); ctx.stroke(); ctx.setLineDash([]);
    ctx.lineCap = 'butt';
}

/** A dome landmark (the Biosphère, the Casino's cupola...): a disc with a few struts and a shine. */
export function drawDome(ctx, x, y, r, colour = '#eef3f8') {
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.arc(x + r * 0.15, y - r * 0.15, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.stroke();
    ctx.strokeStyle = 'rgba(30,60,90,0.35)'; ctx.lineWidth = 0.4;
    for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.arc(x, y, r * k / 4, 0, Math.PI * 2); ctx.stroke(); }
    ctx.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.beginPath(); ctx.arc(x - r * 0.35, y + r * 0.35, r * 0.28, 0, Math.PI * 2); ctx.fill();
}

/** The TV blimp drifting slowly round the circuit, its shadow far below on the ground. */
export function drawBlimp(ctx, x, y, a, colours, night) {
    const L = 34, W = 11;
    ctx.save(); ctx.translate(x + 26, y - 26); ctx.rotate(a);                     // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.beginPath(); ctx.ellipse(0, 0, L / 2, W / 2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.fillStyle = colours[1]; ctx.strokeStyle = INK; ctx.lineWidth = 0.4;       // tail fins
    for (const s of [1, -1]) { ctx.beginPath(); ctx.moveTo(-L * 0.32, 0); ctx.lineTo(-L * 0.56, s * W * 0.75); ctx.lineTo(-L * 0.5, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = night ? '#c9ccd8' : '#f6f6fa';
    ctx.beginPath(); ctx.ellipse(0, 0, L / 2, W / 2, 0, 0, Math.PI * 2); ctx.fill(); ctx.lineWidth = 0.6; ctx.stroke();
    ctx.save(); ctx.clip();
    ctx.fillStyle = colours[0]; ctx.fillRect(-L * 0.12, -W, L * 0.2, W * 2);
    ctx.fillStyle = colours[1]; ctx.fillRect(L * 0.08, -W, L * 0.05, W * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.ellipse(L * 0.1, W * 0.18, L * 0.3, W * 0.14, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#26324a'; ctx.beginPath(); ctx.roundRect(L * 0.05, -1, 4, 2, 0.8); ctx.fill();
    ctx.restore();
}

/** Named buildings drawn as landmarks instead of plain roofs. match: tested against the OSM name. */
export const LANDMARKS = [
    { match: /ferrari world/i, c: '#E8002D' },
    { match: /biosph/i, dome: '#eef3f8' },
    { match: /casino de monte|^casino$/i, c: '#f2d7a6', dome: '#7fc7b0' },
];

/** A swimming pool on its deck, with lane ropes. a: direction of the lanes. */
export function drawPool(ctx, x, y, a, L, W, night) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.fillStyle = 'rgba(20,20,40,0.25)'; ctx.beginPath(); ctx.roundRect(-L / 2 - 2.2, -W / 2 - 3.8, L + 4, W + 4, 2); ctx.fill();
    ctx.fillStyle = night ? '#9a96a8' : '#f4efe4'; ctx.beginPath(); ctx.roundRect(-L / 2 - 2, -W / 2 - 2, L + 4, W + 4, 2); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 0.5; ctx.stroke();
    ctx.fillStyle = night ? '#2f7f9a' : '#4fd8ea'; ctx.beginPath(); ctx.roundRect(-L / 2, -W / 2, L, W, 1.2); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 0.45; ctx.setLineDash([1.2, 1.2]);
    for (let k = 1; k < 8; k++) { const ly = -W / 2 + W * k / 8; ctx.strokeStyle = k % 2 ? '#E8002D' : '#ffffff'; ctx.beginPath(); ctx.moveTo(-L / 2 + 0.6, ly); ctx.lineTo(L / 2 - 0.6, ly); ctx.stroke(); }
    ctx.setLineDash([]);
    ctx.restore();
}
