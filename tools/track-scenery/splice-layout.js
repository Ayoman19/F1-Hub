// Splice the current layout of a circuit (its f1-circuits outline) into the game's centreline wherever the
// two differ by more than 9 m, keeping the game's own points elsewhere.
// Usage: node splice-layout.js TRACKS id out.json
const fs = require('fs');
const TR = process.argv[2], ID = process.argv[3], OUT = process.argv[4];
const f = JSON.parse(fs.readFileSync('fits.json', 'utf8'))[ID];
const g = JSON.parse(fs.readFileSync('f1-circuits.geojson', 'utf8')).features.find(x => x.properties.id === f.gid).geometry.coordinates;
const def = JSON.parse(fs.readFileSync(TR + '/' + ID + '.json', 'utf8'));
const c = Math.cos(f.th), s = Math.sin(f.th);
const toGame = ([lo, la]) => { const x = (lo - f.lon0) * f.kx - f.tx, y = (la - f.lat0) * f.ky - f.ty; return [c * x + s * y, -s * x + c * y]; };
let raw = g.map(toGame); if (Math.hypot(raw[0][0] - raw.at(-1)[0], raw[0][1] - raw.at(-1)[1]) < 1) raw.pop();
// centripetal Catmull-Rom through the outline, 1 m steps
const G = []; const n = raw.length;
for (let i = 0; i < n; i++) {
  const p0 = raw[(i - 1 + n) % n], p1 = raw[i], p2 = raw[(i + 1) % n], p3 = raw[(i + 2) % n];
  const d = (a, b) => Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.5) || 1e-3;
  const t0 = 0, t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
  const L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), k = Math.max(1, Math.ceil(L));
  for (let j = 0; j < k; j++) {
    const t = t1 + (t2 - t1) * j / k, P = [];
    for (const ax of [0, 1]) {
      const A1 = ((t1 - t) * p0[ax] + (t - t0) * p1[ax]) / (t1 - t0), A2 = ((t2 - t) * p1[ax] + (t - t1) * p2[ax]) / (t2 - t1), A3 = ((t3 - t) * p2[ax] + (t - t2) * p3[ax]) / (t3 - t2);
      const B1 = ((t2 - t) * A1 + (t - t0) * A2) / (t2 - t0), B2 = ((t3 - t) * A2 + (t - t1) * A3) / (t3 - t1);
      P.push(((t2 - t) * B1 + (t - t1) * B2) / (t2 - t1));
    }
    G.push(P);
  }
}
const near = (x, y) => { let bi = 0, bd = Infinity; for (let i = 0; i < G.length; i++) { const d = (G[i][0] - x) ** 2 + (G[i][1] - y) ** 2; if (d < bd) { bd = d; bi = i; } } return [bi, Math.sqrt(bd)]; };
const old = def.points, N = old.length;
const dist = old.map(p => near(p[0], p[1]));
// orientation of G relative to the old lap
let fwd = 0; for (let i = 0; i < N; i += 10) { const a = dist[i][0], b = dist[(i + 10) % N][0]; const dd = ((b - a) % G.length + G.length) % G.length; fwd += dd < G.length / 2 ? 1 : -1; }
if (fwd < 0) { G.reverse(); for (const d of dist) d[0] = G.length - 1 - d[0]; }
const bad = dist.map(([, d]) => d > 9);
const keep = bad.map((_, i) => { for (let k = -4; k <= 4; k++) if (bad[(i + k + N) % N]) return false; return true; });
const runs = []; for (let i = 0; i < N; i++) if (!keep[i] && keep[(i - 1 + N) % N]) { let j = i; while (!keep[j % N]) j++; runs.push([i - 1, j % N]); }
console.log('changed runs (old idx):', JSON.stringify(runs), 'old dist max', Math.max(...dist.map(d => d[1])).toFixed(1));
const out = [], fresh = [];
for (let i = 0; i < N; i++) {
  if (!keep[i]) continue;
  out.push(old[i].slice()); fresh.push(false);
  const r = runs.find(r => r[0] === i); if (!r) continue;
  // the new stretch between the last kept point and the next one, at ~10 m spacing
  const a = old[r[0]], b = old[r[1]], ga = dist[r[0]][0], gb = dist[r[1]][0];
  const len = ((gb - ga) % G.length + G.length) % G.length, k = Math.max(1, Math.round(len / 10));
  for (let j = 1; j < k; j++) { const t = j / k, q = G[(ga + Math.round(len * t)) % G.length]; out.push([q[0], q[1], a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t]); fresh.push(true); }
}
const M = out.length, res = out;
// smooth only the new stretches and a few points either side of each join
const soft = fresh.map((_, i) => { for (let d = -3; d <= 3; d++) if (fresh[(i + d + M) % M]) return true; return false; });
for (let pass = 0; pass < 3; pass++) { const cp = res.map(p => p.slice()); for (let i = 0; i < M; i++) if (soft[i]) for (const q of [0, 1]) res[i][q] = (cp[(i - 1 + M) % M][q] + 2 * cp[i][q] + cp[(i + 1) % M][q]) / 4; }
let L = 0; for (let i = 0; i < M; i++) { const a = res[i], b = res[(i + 1) % M]; L += Math.hypot(b[0] - a[0], b[1] - a[1]); }
const round = v => Math.round(v * 10) / 10;
def.points = res.map(p => p.map(round)); def.length = Math.round(L);
fs.writeFileSync(OUT, JSON.stringify(def));
console.log('new length', Math.round(L), 'points', M, 'rms vs real', Math.sqrt(res.reduce((a, p) => a + near(p[0], p[1])[1] ** 2, 0) / M).toFixed(1));
