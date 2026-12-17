// Rebuild sea polygons inside a rectangle from OSM coastline lines (land on the left, water on the right).
// Returns { sea: [polygon...], land: [polygon...] } in the same coordinates as the input.

/** Join coastline ways (each a list of [x, y]) that continue one another. */
function chains(ways) {
    const left = ways.map(w => w.slice());
    const out = [];
    const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
    while (left.length) {
        let c = left.shift();
        let grew = true;
        while (grew) {
            grew = false;
            for (let i = 0; i < left.length; i++) {
                const w = left[i];
                if (same(c[c.length - 1], w[0])) { c = c.concat(w.slice(1)); left.splice(i, 1); grew = true; break; }
                if (same(w[w.length - 1], c[0])) { c = w.concat(c.slice(1)); left.splice(i, 1); grew = true; break; }
            }
        }
        out.push(c);
    }
    return out;
}

/** Clip a polyline to the rectangle [x0, y0, x1, y1]: pieces { pts, startOnEdge, endOnEdge }. */
function clip(line, R) {
    const [x0, y0, x1, y1] = R;
    const pieces = [];
    let cur = null;
    for (let i = 0; i < line.length - 1; i++) {
        const a = line[i], b = line[i + 1], dx = b[0] - a[0], dy = b[1] - a[1];
        let t0 = 0, t1 = 1, ok = true;
        for (const [p, q] of [[-dx, a[0] - x0], [dx, x1 - a[0]], [-dy, a[1] - y0], [dy, y1 - a[1]]]) {   // Liang-Barsky
            if (p === 0) { if (q < 0) ok = false; continue; }
            const r = q / p;
            if (p < 0) { if (r > t1) ok = false; else if (r > t0) t0 = r; }
            else { if (r < t0) ok = false; else if (r < t1) t1 = r; }
        }
        if (!ok) continue;
        const pa = [a[0] + dx * t0, a[1] + dy * t0], pb = [a[0] + dx * t1, a[1] + dy * t1];
        if (!cur || t0 > 0) { if (cur) pieces.push(cur); cur = { pts: [pa], startOnEdge: t0 > 0 }; }
        cur.pts.push(pb);
        if (t1 < 1) { cur.endOnEdge = true; pieces.push(cur); cur = null; }
    }
    if (cur) { cur.endOnEdge = false; pieces.push(cur); }
    return pieces;
}

function signedArea(poly) { let a = 0; for (let i = 0; i < poly.length; i++) { const [x, y] = poly[i], [qx, qy] = poly[(i + 1) % poly.length]; a += x * qy - qx * y; } return a / 2; }

function buildSea(ways, R) {
    const [x0, y0, x1, y1] = R, W = x1 - x0, H = y1 - y0, P = 2 * (W + H);
    // position along the edge, clockwise from the top-left corner (y points up)
    const param = ([x, y]) => {
        const e = 1e-6 * (W + H);
        if (Math.abs(y - y1) < e) return x - x0;
        if (Math.abs(x - x1) < e) return W + (y1 - y);
        if (Math.abs(y - y0) < e) return W + H + (x1 - x);
        return 2 * W + H + (y - y0);
    };
    const corners = [[W, [x1, y1]], [W + H, [x1, y0]], [2 * W + H, [x0, y0]], [P, [x0, y1]]];
    const sea = [], land = [];
    const open = [];
    for (const c of chains(ways)) {
        const closed = c.length > 3 && Math.abs(c[0][0] - c[c.length - 1][0]) < 1e-6 && Math.abs(c[0][1] - c[c.length - 1][1]) < 1e-6;
        const allIn = c.every(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
        if (closed && allIn) { (signedArea(c) > 0 ? land : sea).push(c.slice(0, -1)); continue; }
        for (const p of clip(c, R)) if (p.startOnEdge && p.endOnEdge && p.pts.length >= 2) open.push({ pts: p.pts, s: param(p.pts[0]), e: param(p.pts[p.pts.length - 1]) });
    }
    const used = new Set();
    for (const first of open) {
        if (used.has(first)) continue;
        const poly = [];
        let cur = first;
        for (let guard = 0; guard < 500; guard++) {
            used.add(cur);
            poly.push(...cur.pts);
            // follow the edge clockwise (water stays on the right) to the next coastline that comes in
            let best = null, bd = Infinity;
            for (const q of open) {
                if (used.has(q) && q !== first) continue;
                const d = ((q.s - cur.e) % P + P) % P;
                if (d < bd) { bd = d; best = q; }
            }
            if (!best) break;
            corners.map(([t, p]) => [((t - cur.e) % P + P) % P, p]).filter(([d]) => d > 0 && d < bd).sort((a, b) => a[0] - b[0]).forEach(([, p]) => poly.push(p));
            if (best === first) break;
            cur = best;
        }
        if (poly.length >= 3) sea.push(poly);
    }
    // No coastline crosses the box but there are islands in it: it's all sea around them
    if (!open.length && land.length) sea.push([[x0, y1], [x1, y1], [x1, y0], [x0, y0]]);
    return { sea, land };
}

module.exports = { buildSea };
