// Build a new game circuit from its f1-circuits outline: a smoothed centreline at ~10 m spacing in local
// metres (x east, y north), starting where the outline starts (the start/finish line in f1-circuits).
// Usage: node make-track.js TRACKS id geoId "Name" "Country" circuitId halfWidth [reverse]
const fs = require('fs');
const [TR, ID, GID, NAME, COUNTRY, CID, HW, REV] = process.argv.slice(2);
const geo = JSON.parse(fs.readFileSync(__dirname + '/f1-circuits.geojson', 'utf8'));
let g = geo.features.find(f => f.properties.id === GID).geometry.coordinates.map(c => c.slice(0, 2));
if (Math.hypot(g[0][0] - g.at(-1)[0], g[0][1] - g.at(-1)[1]) < 1e-6) g.pop();
if (REV === 'reverse') { g.reverse(); g.unshift(g.pop()); }
const R = 6371008.8, rad = Math.PI / 180;
const lat0 = g.reduce((a, c) => a + c[1], 0) / g.length, lon0 = g.reduce((a, c) => a + c[0], 0) / g.length;
const kx = R * rad * Math.cos(lat0 * rad), ky = R * rad;
const raw = g.map(([lo, la]) => [(lo - lon0) * kx, (la - lat0) * ky]);
// centripetal Catmull-Rom at 1 m steps
const S = [], n = raw.length;
for (let i = 0; i < n; i++) {
  const p0 = raw[(i - 1 + n) % n], p1 = raw[i], p2 = raw[(i + 1) % n], p3 = raw[(i + 2) % n];
  const d = (a, b) => Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.5) || 1e-3;
  const t0 = 0, t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
  const k = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1])));
  for (let j = 0; j < k; j++) {
    const t = t1 + (t2 - t1) * j / k, P = [];
    for (const ax of [0, 1]) {
      const A1 = ((t1 - t) * p0[ax] + (t - t0) * p1[ax]) / (t1 - t0), A2 = ((t2 - t) * p1[ax] + (t - t1) * p2[ax]) / (t2 - t1), A3 = ((t3 - t) * p2[ax] + (t - t2) * p3[ax]) / (t3 - t2);
      const B1 = ((t2 - t) * A1 + (t - t0) * A2) / (t2 - t0), B2 = ((t3 - t) * A2 + (t - t1) * A3) / (t3 - t1);
      P.push(((t2 - t) * B1 + (t - t1) * B2) / (t2 - t1));
    }
    S.push(P);
  }
}
// light smoothing to take the polyline kinks out, then resample by arc length to ~10 m
const M = S.length;
for (let pass = 0; pass < 4; pass++) { const cp = S.map(p => p.slice()); for (let i = 0; i < M; i++) for (const q of [0, 1]) S[i][q] = (cp[(i - 2 + M) % M][q] + 2 * cp[(i - 1 + M) % M][q] + 3 * cp[i][q] + 2 * cp[(i + 1) % M][q] + cp[(i + 2) % M][q]) / 9; }
let L = 0; const cum = [0]; for (let i = 0; i < M; i++) { L += Math.hypot(S[(i + 1) % M][0] - S[i][0], S[(i + 1) % M][1] - S[i][1]); cum.push(L); }
const N = Math.round(L / 10), pts = []; let j = 0;
for (let k = 0; k < N; k++) {
  const s = L * k / N; while (cum[j + 1] < s) j++;
  const a = S[j], b = S[(j + 1) % M], t = (s - cum[j]) / ((cum[j + 1] - cum[j]) || 1);
  pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, +HW, +HW]);
}
const round = v => Math.round(v * 10) / 10;
const def = { id: ID, name: NAME, country: COUNTRY, circuitId: CID, length: Math.round(L), points: pts.map(p => p.map(round)) };
fs.writeFileSync(TR + '/' + ID + '.json', JSON.stringify(def));
console.log(ID, 'length', Math.round(L), 'points', N);
