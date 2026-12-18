// Replays for the live broadcast: a rolling record of the last few seconds of the race, and a clip of it (a crash,
// contact, a spin, a good overtake) played back in a small window under the picture in picture, like TV does:
// twice by itself (the second time in slow motion), then again, slower or faster, until it's closed.
//
// The record is a fixed ring of samples (every car's x, y, heading and whether it's out), so it costs the same
// whatever the race; a clip is a copy of the stretch around the incident, played back with the cars eased
// between samples. race.js draws it (drawReplay); this module keeps the record, the clip and the buttons.

const HZ = 20, KEEP = 12;                       // samples a second of race time, seconds kept
const PRE = 5000, POST = 2500, MAX_POST = 4500;  // a clip: from 5 s before the incident to 2.5 s after (more if it goes on)
const AUTO = [1, 0.5];                          // by itself: once at full speed, once in slow motion
const SPEEDS = [1, 0.5, 0.25];
const HOLD = 700, IDLE_CLOSE = 9000;            // the last frame held between plays; closed this long after the last play if left alone

export function createReplay({ state, $ }) {
    const N = HZ * KEEP;
    let cars = null, slots = 0, data = null, head = 0, count = 0, lastAt = -1e9, sc = null;
    const times = new Float64Array(N);
    let pending = null, next = null, rp = null, lastShown = -1e9;

    // ---------- The record ----------
    function record(now) {
        if (now < lastAt) { count = 0; lastAt = -1e9; }    // (the clock went back)
        if (now - lastAt < 1000 / HZ - 1) return;
        if (cars !== state.cars) { cars = state.cars; slots = cars.length + 1; data = new Float32Array(N * slots * 4); head = count = 0; }
        lastAt = now;
        if (state.scCar) sc = state.scCar;
        const o = head * slots * 4;
        for (let k = 0; k < slots; k++) {
            const c = k < cars.length ? cars[k] : state.scCar, j = o + k * 4;
            const seen = c && !c.spectator && !c.cleared;
            data[j] = seen ? c.x : 0; data[j + 1] = seen ? c.y : 0; data[j + 2] = seen ? c.h : 0;
            data[j + 3] = seen ? (c.out ? 2 : 1) : 0;
        }
        times[head] = now;
        head = (head + 1) % N; count = Math.min(N, count + 1);
    }

    /** A copy of the record from t0 to t1 (null if there isn't enough of it, e.g. the race was skipped through). */
    function cut(t0, t1) {
        const idx = [];
        for (let n = count; n > 0; n--) { const i = (head - n + N) % N; if (times[i] >= t0 && times[i] <= t1) idx.push(i); }
        if (idx.length < 2) return null;
        const span = times[idx[idx.length - 1]] - times[idx[0]];
        if (span < 2500 || idx.length < span / 1000 * 5) return null;
        const f = new Float32Array(idx.length * slots * 4), ts = new Float64Array(idx.length);
        idx.forEach((i, k) => { f.set(data.subarray(i * slots * 4, (i + 1) * slots * 4), k * slots * 4); ts[k] = times[i]; });
        const who = cars.slice();
        who.push(sc || { isSC: true, colours: ['#c9ccd6', '#1e1e2a'] });
        return { frames: f, times: ts, slots, proxies: who.map(c => ({ x: 0, y: 0, h: 0, image: c.image, colours: c.colours, isSC: c.isSC, name: c.name, hitFlash: 0, out: false, seen: false })) };
    }

    // ---------- Incidents ----------
    /** Something worth a replay: { cars, tag, title, prio } (prio: 1 a pass, 2 a spin, 3 contact or a crash). */
    function incident(ev, now) {
        if (!cars) return;
        const near = p => now - p.t < 3000 && (ev.cars.some(c => p.cars.includes(c)) || ev.cars.some(c => p.cars.some(o => Math.hypot(o.x - c.x, o.y - c.y) < 80)));
        if (pending && near(pending)) {                       // the same moment going on: one clip, with everyone in it
            for (const c of ev.cars) if (!pending.cars.includes(c) && pending.cars.length < 4) pending.cars.push(c);
            if (ev.prio > pending.prio) Object.assign(pending, { prio: ev.prio, tag: ev.tag, title: ev.title });
            pending.ready = Math.min(pending.t + MAX_POST, Math.max(pending.ready, now + 1500));
            return;
        }
        if (pending && pending.prio >= ev.prio) return;
        pending = { cars: ev.cars.slice(0, 4), tag: ev.tag, title: ev.title, prio: ev.prio, t: now, ready: now + POST };
    }

    function offer(clip) {
        // A pass only when the window's free (and not one after another); contact or a crash takes over a replay
        // that's been left to play by itself, once it's been seen through once
        if (clip.prio === 1 && performance.now() - lastShown < 25000) return;
        const busy = rp && (rp.touched || !rp.ended && (rp.play === 0 || rp.clip.prio >= clip.prio));
        if (!busy && (clip.prio > 1 || !rp || rp.ended)) show(clip);
        else if (clip.prio > 1 && (!next || next.prio <= clip.prio)) next = clip;
    }

    // ---------- Playback ----------
    function show(clip) {
        rp = { clip, play: 0, speed: AUTO[0], start: performance.now(), held: 0, ended: false, touched: false, idleAt: 0, snap: true };
        lastShown = performance.now();
        next = null;
        ui();
    }
    function close() { rp = null; ui(); if (next && performance.now() - next.at < 30000) show(next); else next = null; }
    function again() {
        if (!rp) return;
        Object.assign(rp, { start: performance.now(), held: 0, ended: false, snap: true });
        if (!rp.chosen) rp.speed = 1;                  // (the slow motion it played by itself was its own choice)
        ui();
    }
    function slower() {
        if (!rp) return;
        const t = clipT(performance.now());
        rp.speed = SPEEDS[(SPEEDS.indexOf(rp.speed) + 1) % SPEEDS.length];
        rp.chosen = true;
        if (rp.ended || rp.held) again();             // finished: slow motion means watch it again, slower
        else { rp.start = performance.now() - (t - rp.clip.times[0]) / rp.speed; ui(); }
    }
    const clipT = real => rp.clip.times[0] + (real - rp.start) * rp.speed;

    /** Each frame: moves the clip on (loops, holds, closes). Returns what to draw, or null. */
    function view(real) {
        if (!rp) return null;
        const c = rp.clip, end = c.times[c.times.length - 1];
        let t = Math.min(end, clipT(real));
        if (!rp.ended && t >= end) {
            if (!rp.held) rp.held = real;
            else if (real - rp.held > HOLD) {
                rp.play++;
                if (rp.play < AUTO.length && !rp.touched) {
                    if (!rp.chosen) { rp.speed = AUTO[rp.play]; ui(); }
                    rp.start = real; rp.held = 0; rp.snap = true; t = c.times[0];
                } else { rp.ended = true; rp.idleAt = real; ui(); }
            }
        }
        if (rp.ended && real - rp.idleAt > IDLE_CLOSE) { close(); return rp && view(real); }
        // The cars at t, eased between the two samples either side
        const ts = c.times;
        let lo = 0, hi = ts.length - 1;
        while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] <= t) lo = m; else hi = m; }
        const u = Math.max(0, Math.min(1, (t - ts[lo]) / Math.max(1, ts[hi] - ts[lo])));
        const S = c.slots * 4, a = lo * S, b = hi * S, f = c.frames;
        for (let k = 0; k < c.slots; k++) {
            const p = c.proxies[k], j = k * 4, sa = f[a + j + 3], sb = f[b + j + 3];
            p.seen = sa > 0 && sb > 0;
            if (!p.seen) continue;
            p.x = f[a + j] + (f[b + j] - f[a + j]) * u;
            p.y = f[a + j + 1] + (f[b + j + 1] - f[a + j + 1]) * u;
            const dh = Math.atan2(Math.sin(f[b + j + 2] - f[a + j + 2]), Math.cos(f[b + j + 2] - f[a + j + 2]));
            p.h = f[a + j + 2] + dh * u;
            p.out = sa === 2;
        }
        // The camera: on the cars in it that are near the main one (the others join in as they close up), out far
        // enough to keep them in
        // (each weighted from 1 within 50 m of it down to 0 at 80 m, so nothing jumps)
        const all = c.focus.map(k => c.proxies[k]).filter(p => p.seen), lead = all[0];
        const wt = p => Math.max(0, Math.min(1, (80 - Math.hypot(p.x - lead.x, p.y - lead.y)) / 30));
        let x = 0, y = 0, sw = 0;
        for (const p of all) { const q = wt(p); x += p.x * q; y += p.y * q; sw += q; }
        if (sw) { x /= sw; y /= sw; c.camX = x; c.camY = y; } else { x = c.camX ?? 0; y = c.camY ?? 0; }
        let span = 0;
        for (const p of all) span = Math.max(span, Math.hypot(p.x - x, p.y - y) * wt(p));
        const snap = rp.snap; rp.snap = false;
        return { cars: c.proxies, x, y, span, snap, tag: c.tag, title: c.title, speed: rp.speed, progress: (t - ts[0]) / Math.max(1, end - ts[0]), ended: rp.ended };
    }

    // ---------- The buttons (race.js places the panel under the PiP) ----------
    const el = $('bcReplay');
    const speedLabel = s => s === 1 ? '1×' : s === 0.5 ? '½×' : '¼×';
    function ui() {
        el.hidden = !rp;
        document.body.classList.toggle('bc-replaying', !!rp);
        if (!rp) return;
        $('bcrSlowSpeed').textContent = speedLabel(rp.speed);
        $('bcrSlow').classList.toggle('on', rp.speed < 1);
        $('bcrAgain').classList.toggle('pulse', rp.ended);
    }
    const touch = () => { if (rp) { rp.touched = true; rp.idleAt = performance.now(); } };
    $('bcrAgain').addEventListener('click', () => { touch(); again(); });
    $('bcrSlow').addEventListener('click', () => { touch(); slower(); });
    $('bcrClose').addEventListener('click', () => { next = null; close(); });

    return {
        /** Once a frame, with the race clock: keep the record, and cut the clip once an incident's played out. */
        tick(now) {
            record(now);
            if (pending && now >= pending.ready) {
                const p = pending; pending = null;
                const clip = cut(p.t - PRE, now);
                if (clip) {
                    clip.focus = p.cars.map(c => cars.indexOf(c)).filter(k => k >= 0);
                    Object.assign(clip, { tag: p.tag, title: p.title, prio: p.prio, at: performance.now() });
                    if (clip.focus.length) offer(clip);
                }
            }
            if (rp && next && !rp.touched && (rp.ended || rp.play >= 1 && rp.clip.prio < next.prio)) show(next);
        },
        incident,
        view,
        close,
        get open() { return !!rp; },
        /** (for tools/mobile-check/replay.js) where the replay is up to */
        get status() {
            if (!rp) return null;
            const c = rp.clip, len = c.times[c.times.length - 1] - c.times[0];
            return { tag: c.tag, title: c.title, play: rp.play, speed: rp.speed, ended: rp.ended, t: Math.min(len, clipT(performance.now()) - c.times[0]), len };
        },
    };
}
