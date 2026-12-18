// Live Grand Prix broadcast: a season race run in the game engine with nobody driving, shown like TV.
// A director picks the shot (battles, overtakes, crashes, pit stops, the lead), or you ride onboard
// with any driver; lower-thirds, a commentary feed and the championship as it would stand if the
// race finished now. At the flag the result goes back to the season page.
//
// race.js owns the simulation; this module only watches it and drives the camera and the graphics.

import { createReplay } from './race-replay.js?v=1';

const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
const pick = list => list[Math.floor(Math.random() * list.length)];
const surname = name => name.trim().split(/\s+/).pop();

/**
 * api: { state, sessionPositions, driverCode, fmtTime, escapeHtml, COMPOUNDS, $ } from race.js.
 * Returns hooks race.js calls: tick(now), contact(a, b, rel, now), finished(), and camera state.
 */
export function createBroadcast(gp, api) {
    const { state, sessionPositions, driverCode, fmtTime, escapeHtml, COMPOUNDS, $ } = api;
    const bc = {
        gp, mode: 'tv', shot: null, shotSince: 0, nextLook: 0, events: [], feed: [], lastLower: 0,
        prevRank: new Map(), rankAt: 0, lastLeader: null, fastest: null, wasPit: new Map(), wasOut: new Set(),
        lastSC: null, lastRed: false, started: false, lastLapCalled: false, done: false, incidents: [],
        passCool: new Map(), offs: [], packUntil: 2, standTab: 'd', standOpen: false, standAuto: 0, firstSC: null, savedResult: null,
    };

    const replay = createReplay({ state, $ });

    // ---------- Helpers ----------
    const running = () => sessionPositions().filter(c => !c.retired);
    const gapSec = (behind, ahead) => {
        const cp = behind.cpLast, tB = behind.cpTimes.get(cp), tA = ahead.cpTimes.get(cp);
        return tB == null || tA == null ? Infinity : (tB - tA) / 1000;
    };
    const posOf = c => sessionPositions().indexOf(c) + 1;
    const where = c => {
        const t = state.track, k = c.p ? t.cornerOf[c.p.i] : -1;
        return k >= 0 ? t.corners[k].label || `Turn ${k + 1}` : 'on the straight';
    };
    const atPlace = c => { const w = where(c); return w.startsWith('on') ? w : 'at ' + w; };
    const lapNow = () => {
        const lead = sessionPositions()[0];
        return lead ? Math.min(state.laps, Math.max(1, lead.laps + 1)) : 1;
    };
    const teamOf = c => c.team || c.label;

    // ---------- Graphics ----------
    function say(text, kind = '') {
        bc.feed.unshift({ text, kind, lap: lapNow() });
        bc.feed.length = Math.min(bc.feed.length, 5);
        $('bcFeed').innerHTML = bc.feed.map((f, k) => `<div class="bcf ${f.kind}${k ? '' : ' new'}"><span>L${f.lap}</span>${escapeHtml(f.text)}</div>`).join('');
    }
    let lowerTimer = null;
    function lower(tag, title, sub, colour = '#e10600', kind = '') {
        const el = $('bcLower');
        el.className = 'bc-lower ' + kind;
        el.style.setProperty('--team', colour);
        el.innerHTML = `<span class="bcl-bar"></span><div><span class="bcl-tag">${escapeHtml(tag)}</span><strong>${escapeHtml(title)}</strong><small>${escapeHtml(sub || '')}</small></div>`;
        el.hidden = false;
        void el.offsetWidth; el.classList.add('show');
        clearTimeout(lowerTimer);
        lowerTimer = setTimeout(() => { el.hidden = true; }, 5000);
        bc.lastLower = performance.now();
    }

    // ---------- Camera ----------
    // The camera is on a car (state.watchCar), or on a spot (state.camFixed): the pack at the start, or a
    // trackside camera at turn 1. Any change of shot glides across rather than jumping.
    const camPos = () => state.camFixed || state.watchCar;
    function glideFrom(from, to) {
        if (!from || !to || from === to) return;
        const o = state.camOff || { x: 0, y: 0, h: 0 };
        state.camOff = { x: from.x - to.x + o.x, y: from.y - to.y + o.y, h: (from.h - to.h) + o.h };
    }
    function cut(car, reason, now, partner = null) {
        if (!car) return;
        const from = camPos();
        state.camFixed = null;
        if (from !== car) glideFrom(from, car);
        state.watchCar = car;
        bc.shot = { car, partner, reason };
        bc.shotSince = now;
        renderChips();
    }
    function aim(spot) {                                   // spot: { kind, x, y, h, zoomK, label }
        const from = camPos();
        if (!state.camFixed || state.camFixed.kind !== spot.kind) glideFrom(from, spot);
        state.camFixed = Object.assign({ v: 0, vLat: 0 }, spot);
    }

    // Track helpers
    const T = () => state.track;
    const idxAt = s => { const t = T(); s = ((s % t.L) + t.L) % t.L; let lo = 0, hi = t.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t.s[m] <= s) lo = m; else hi = m; } return lo; };
    const headingAt = i => { const t = T(), j = (i + 3) % t.n; return Math.atan2(t.y[j] - t.y[i], t.x[j] - t.x[i]); };
    const ahead = (c, s) => { const t = T(); let d = s - c.p.s; if (d < -t.L / 2) d += t.L; else if (d > t.L / 2) d -= t.L; return d; };   // metres until c reaches s

    /**
     * Cars running together: each within about a second (or 60 m, before the gaps are timed) of the car in
     * front, however many that is, front of the race first. A car on its own isn't a fight.
     */
    function battles() {
        const order = running().filter(c => !c.pit);
        const out = [];
        let cur = order.length ? [order[0]] : [];
        const linked = new Set();
        for (let k = 1; k < order.length; k++) {
            const a = order[k - 1], b = order[k], g = gapSec(b, a), d = ahead(b, a.p.s);
            // (no cap: a 14-car bunch is one pack. Two cars already together stay together up to 1.3 s, so a
            // gap flickering round a second doesn't keep splitting the pack in two)
            const key = a.name + '|' + b.name, lim = bc.linked && bc.linked.has(key) ? 1.3 : 1.0;
            if ((g < lim || (g === Infinity && d < 60)) && d >= -5 && d < 140) { cur.push(b); linked.add(key); }
            else { out.push(cur); cur = [b]; }
        }
        if (cur.length) out.push(cur);
        bc.linked = linked;
        return out.filter(t => t.length >= 2);
    }

    /** Where to point a camera at a group of cars: the road between the first and last, zoomed to fit. */
    function groupView(cars) {
        const t = T(), first = cars[0], last = cars[cars.length - 1];
        const span = Math.max(20, ahead(last, first.p.s));
        const mid = idxAt(last.p.s + span / 2);
        return { x: t.x[mid], y: t.y[mid], h: headingAt(mid), span };
    }

    /** Ease the main camera onto a view (a new shot glides across; the same one is followed smoothly). */
    function frameView(v, key, label, now, minZoom = 0.3, maxZoom = 0.9) {
        const target = { x: v.x, y: v.y, h: v.h, zoomK: v.zoomK ?? Math.min(maxZoom, Math.max(minZoom, 45 / (v.span / 2 + 18))) };
        const dt = Math.min(0.2, (now - (bc.groupAt || now)) / 1000);
        bc.groupAt = now;
        const f = state.camFixed && state.camFixed.kind === key ? state.camFixed : null;
        if (!f) aim({ kind: key, label, ...target });
        else {
            const kp = 1 - Math.exp(-2.5 * dt), kh = 1 - Math.exp(-0.9 * dt), kz = 1 - Math.exp(-0.7 * dt);
            if (Math.hypot(target.x - f.x, target.y - f.y) > 150) {
                // A long way off (a different pack): glide across in one smooth move rather than crawling after it
                glideFrom({ x: f.x, y: f.y, h: f.h }, { x: target.x, y: target.y, h: f.h });
                f.x = target.x; f.y = target.y;
            } else {
                // Ride along with the pack like a helicopter (its own speed), and only ease out the small
                // corrections on top, so it doesn't trail 50 m behind a car at 300 km/h. The correction is
                // capped, so a pack changing shape can't make it lurch
                f.x += (v.vx || 0) * dt; f.y += (v.vy || 0) * dt;
                let mx = (target.x - f.x) * kp, my = (target.y - f.y) * kp;
                const mv = Math.hypot(mx, my), cap = 40 * dt;
                if (mv > cap) { mx *= cap / mv; my *= cap / mv; }
                f.x += mx; f.y += my;
            }
            f.h += Math.atan2(Math.sin(target.h - f.h), Math.cos(target.h - f.h)) * kh;
            f.zoomK += (target.zoomK - f.zoomK) * kz;
            f.label = label;
        }
    }
    const frameGroup = (cars, label, now, minZoom = 0.3) => {
        // Aimed at the cars themselves (the middle of the box round them, not the middle of the road between the
        // first and the last), zoomed so the whole box fits the screen whichever way the track runs across it
        // (the TV feed is north-up: x across, y up). A margin for the cars and their names; the tower on the
        // left and the PiP on the right take some of the width
        const v = groupView(cars);
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const c of cars) { x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y); }
        v.x = (x0 + x1) / 2; v.y = (y0 + y1) / 2;
        const Wp = innerWidth * 0.62, Hp = innerHeight * 0.7, pxPerM = 10 * Math.min(1.6, Math.max(0.55, innerHeight / 900));
        v.zoomK = Math.min(0.9, Math.max(0.1, Math.min(Wp / (x1 - x0 + 36), Hp / (y1 - y0 + 36)) / pxPerM));
        v.vx = cars.reduce((a, c) => a + c.v * Math.cos(c.h), 0) / cars.length;    // (the pack's own velocity, to ride along with)
        v.vy = cars.reduce((a, c) => a + c.v * Math.sin(c.h), 0) / cars.length;
        frameView(v, 'group', label, now, minZoom);
        state.watchCar = cars[0];
    };

    /** The mini player: another story, eased along the same way. */
    function pipOn(v, key, label, now, minZ = 3, cars = null) {
        // On the cars themselves (the middle of the box round them), riding along at their speed, only the small
        // corrections eased, like the main camera: no trailing behind, no jumps
        let span = v.span, vx = 0, vy = 0;
        if (cars && cars.length) {
            let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
            for (const c of cars) { x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y); vx += c.v * Math.cos(c.h) / cars.length; vy += c.v * Math.sin(c.h) / cars.length; }
            v = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }; span = Math.max(20, Math.hypot(x1 - x0, y1 - y0));
        }
        const z = Math.min(7, Math.max(minZ * 0.6, 130 / (span / 2 + 18)));
        const p = state.pip;
        if (!p) { state.pip = { key, x: v.x, y: v.y, z, label, at: now }; return; }
        const dt = Math.min(0.2, (now - (p.at || now)) / 1000);
        p.at = now; p.label = label;
        if (p.key !== key && Math.hypot(v.x - p.x, v.y - p.y) > 150) { Object.assign(p, { key, x: v.x, y: v.y }); }   // a different story far away: cut
        else {
            p.key = key;
            p.x += vx * dt; p.y += vy * dt;
            const kp = 1 - Math.exp(-3 * dt);
            p.x += (v.x - p.x) * kp; p.y += (v.y - p.y) * kp;
        }
        p.z += (z - p.z) * 0.05;
    }

    const battleName = t => `Battle for P${posOf(t[0])}`;          // the place they are fighting over
    const battleSub = t => t.map(c => surname(c.name)).join(' · ');
    const codes = (cars, sep = ' vs ') => cars.map(c => driverCode(c.name)).join(sep);

    /**
     * The start, from the lights until the midfield is through turn 2: a wide drone shot of the front of the
     * pack. Only a crash takes the main screen from it; the mini player picks up a scrap further back.
     */
    const frontPack = () => { const order = running().filter(c => !c.retired && !c.pit); return order.slice(0, 12).filter(c => { const d = ahead(c, order[0].p.s); return d > -5 && d < 400; }); };
    function startOn(now) {
        if (bc.startOver) return false;
        const t = T(), order = running(), c2 = t.corners[Math.min(1, t.corners.length - 1)];
        if (!order.length || !c2) { bc.startOver = true; return false; }
        const sinceGo = state.phase === 'countdown' ? -1 : (now - state.goAt) / 1000;
        const mid = order[Math.min(order.length - 1, 9)];
        if (sinceGo > 35 || (sinceGo > 5 && ahead(mid, t.s[c2.b] + 80) < 0)) { bc.startOver = true; return false; }
        return true;
    }

    // ---------- The director ----------
    // Everything worth a camera right now is a story with a score: a crash or contact (the cars in it, where it
    // happened) at the top, then fights (more cars, closer together, a move on, a recent touch: the better), and
    // the leader on their own at the bottom. The main screen takes the best story and holds it long enough to
    // read; the mini player takes the best one left that isn't the same cars or the same bit of track.
    const MIN_HOLD = 7000, INC_CUT = 1200, LEAD_HOLD = 2500, PIP_HOLD = 5000, LOST_GRACE = 2500, INC_LIVE = 9000;
    function incidentStories(now) {
        const groups = [];
        for (const i of bc.incidents) {
            if (now - i.t > INC_LIVE || !i.car) continue;
            if (i.x == null) { i.x = i.car.x; i.y = i.car.y; i.pi = i.car.p ? i.car.p.i : 0; }
            let g = groups.find(q => Math.hypot(q.x - i.x, q.y - i.y) < 120 && Math.abs(q.last - i.t) < 5000);
            if (!g) groups.push(g = { key: 'inc' + Math.round(i.t), last: i.t, x: i.x, y: i.y, pi: i.pi, cars: [], big: false, hits: 0, out: false });
            for (const c of [i.car, i.other]) if (c && !c.cleared && !g.cars.includes(c)) g.cars.push(c);
            g.big ||= i.big; g.last = Math.max(g.last, i.t); g.hits++; g.out ||= !!(i.car.retired && !i.car.dnfCause);
        }
        const out = [];
        for (const g of groups) {
            const age = now - g.last;
            const near = g.cars.filter(c => Math.hypot(c.x - g.x, c.y - g.y) < 180);
            if (!g.cars.length || (age > 3000 && !near.length)) continue;     // they've all driven on: nothing left to see
            let s = (g.big ? 130 : 60) + 12 * Math.min(4, g.cars.length - 1) + 5 * Math.min(4, g.hits - 1) + (g.out ? 20 : 0);
            if (age > 3000) s *= 1 - 0.45 * (age - 3000) / (INC_LIVE - 3000);
            const pts = [{ x: g.x, y: g.y }, ...near], cx = pts.reduce((a, p) => a + p.x, 0) / pts.length, cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
            const span = Math.max(40, 2 * Math.max(...pts.map(p => Math.hypot(p.x - cx, p.y - cy))));
            const w = T().cornerOf[g.pi], place = w >= 0 ? T().corners[w].label || `Turn ${w + 1}` : 'on track', what = g.big ? 'Incident' : 'Contact';
            out.push({ kind: 'incident', key: g.key, cars: g.cars, small: !g.big, score: s, view: { x: cx, y: cy, h: headingAt(g.pi), span },
                label: `${what} · ${place}`, pipLabel: `${what} · ${codes(g.cars.slice(0, 3), ' · ')}` });
        }
        return out;
    }
    function battleStory(t, now, touched, neutral, lapOne) {
        let close = 0, move = 0, hotK = 1, hotV = -1;
        for (let k = 1; k < t.length; k++) {
            const g = gapSec(t[k], t[k - 1]);
            const ck = Math.min(1, Math.max(0, 1 - (g === Infinity ? ahead(t[k], t[k - 1].p.s) / 60 : Math.max(0, g))));
            close = Math.max(close, ck);
            if (ck > hotV) { hotV = ck; hotK = k; }
        }
        for (const c of t) {
            const b = c.brain;
            if (b && b.target && t.includes(b.target) && now < (b.moveUntil || 0)) {
                move = Math.max(move, b.moveKind === 'dive' ? 35 : ['attack', 'switch'].includes(b.moveKind) ? 25 : 0);
                const k = Math.max(t.indexOf(c), t.indexOf(b.target));   // someone having a go: that's the fight
                if (k > 0 && hotV < 2) { hotV = 2; hotK = k; }
            }
        }
        // The fight itself: in a train of cars a second apart, the pair that's actually scrapping. The camera and
        // the name go on them, not on the middle of the train
        const focus = [t[hotK - 1], t[hotK]];
        // The shot: the whole bunch if it fits (~150 m of road), otherwise the stretch of it with the most cars in.
        // It stays where it is unless another stretch has clearly more (two cars or more): no hopping up and down a train
        const spanOf = (i, j) => ahead(t[j], t[i].p.s);   // (metres from the back car j up to the front car i)
        const win = i => { let j = i; while (j + 1 < t.length && spanOf(i, j + 1) <= 150) j++; return j; };
        let lo = 0, hi = win(0);
        for (let i = 1; i < t.length; i++) { const j = win(i); if (j - i > hi - lo) { lo = i; hi = j; } }
        const keepAt = bc.shotFront ? t.findIndex(c => c.name === bc.shotFront) : -1;
        if (keepAt >= 0) { const j = win(keepAt); if (j - keepAt >= hi - lo - 1) { lo = keepAt; hi = j; } }
        const shot = t.slice(lo, hi + 1);
        // Action: who's actually racing in this pack, not just sitting in the tow. Side by side (wheels
        // overlapping) counts double, then anyone having a go or just passed. Each car remembers it for a few
        // seconds so a pack's rating doesn't flicker
        const mem = bc.actionMem ||= new Map();
        for (let i = 0; i < t.length; i++) for (let j = i + 1; j < Math.min(t.length, i + 3); j++) {
            const along = Math.abs(ahead(t[j], t[i].p.s)), across = Math.abs(t[i].p.lat - t[j].p.lat);
            if (along < 6 && across > 1.6) { mem.set(t[i].name, { t: now, k: 2 }); mem.set(t[j].name, { t: now, k: 2 }); }
        }
        for (const c of t) {
            const b = c.brain, m = mem.get(c.name), fresh = m && now - m.t < 3000;
            const going = b && b.moveSide && ['attack', 'dive', 'switch'].includes(b.moveKind);
            const passed = b && b.passedAt && b.passedAt.some(p => now - p < 4000);
            if ((going || passed) && !(fresh && m.k > 1)) mem.set(c.name, { t: now, k: 1 });
        }
        let action = 0;
        for (const c of t) { const m = mem.get(c.name); if (m && now - m.t < 3500) action += m.k; }
        action /= 2;                                               // (two cars side by side: 2 for the pack)
        const pos = posOf(t[0]);
        // the pack is the show: every extra car in a bunch counts for more than one driver having a go, and
        // cars actually side by side count for more than a train sitting in each other's tow
        let s = 15 + 24 * (t.length - 1) * (0.6 + 0.4 * Math.min(1, action)) + 60 * Math.min(4, action) + 30 * close + 0.6 * move + (t.some(c => touched.has(c)) ? 20 : 0) + 18 * Math.max(0, 1 - (pos - 1) / 15);
        if (lapOne && t.length >= 3) s += 10;                     // the first lap: the pack scraps are the show
        if (neutral) s *= 0.5;                                     // safety car: queued up, not racing
        // hot: still a real fight (within ~0.6 s, or someone having a go), so the main camera doesn't leave it
        return { kind: 'battle', key: 'b' + t.map(c => c.name).join('|'), cars: t, focus, score: s, action, hot: close > 0.4 || move > 0,
            shot, label: battleName(shot), pipLabel: `${battleName(focus)} · ${codes(focus)}`, view: groupView(shot) };
    }
    function stories(now) {
        const list = incidentStories(now);
        const touched = new Set();
        for (const i of bc.incidents) if (!i.big && now - i.t < 6000) { touched.add(i.car); if (i.other) touched.add(i.other); }
        const neutral = !!(state.vsc || state.red || (state.sc && state.sc.phase !== 'restart'));
        const lead = running()[0], lapOne = !lead || lead.laps < 1;
        for (const t of battles()) {
            const st = battleStory(t, now, touched, neutral, lapOne);
            // a small touch in a fight is part of that fight: show the fight
            const inc = list.find(i => i.small && i.cars.every(c => t.includes(c)));
            if (inc) { st.score = Math.max(st.score, inc.score); list.splice(list.indexOf(inc), 1); }
            list.push(st);
        }
        if (lead && !list.some(s => s.cars.includes(lead))) list.push({ kind: 'lead', key: 'lead', cars: [lead], score: 8, label: `Leader · ${surname(lead.name)}`, pipLabel: `Leader · ${surname(lead.name)}` });
        for (const s of list) s.view ||= s.cars.length > 1 ? groupView(s.cars) : { x: s.cars[0].x, y: s.cars[0].y, h: s.cars[0].h, span: 20 };
        return list.sort((a, b) => b.score - a.score);
    }
    /** The same story a frame later: the same incident, or the fight with the most of the same cars in it. */
    function follow(prev, list, anchor) {
        if (!prev) return null;
        if (prev.kind !== 'battle') return list.find(s => s.key === prev.key) || null;
        // The pack the slot's anchor car (the front of its shot) is in: two packs close together, swapping a car
        // between them, can't flip the camera back and forth
        const anchored = anchor && list.find(s => s.kind === 'battle' && s.cars.some(c => c.name === anchor));
        if (anchored) return anchored;
        let best = null, most = 0;
        for (const s of list) {
            if (s.kind !== 'battle') continue;
            const n = s.cars.filter(c => prev.cars.includes(c)).length;
            if (n > most) { most = n; best = s; }
        }
        return best;
    }
    // (the start's drone shot is wide: anyone not in it is somewhere else, however close)
    const sameAction = (a, b) => a.cars.some(c => b.cars.includes(c)) || (a.kind !== 'start' && b.kind !== 'start' && !(a.kind === 'battle' && b.kind === 'battle') && Math.hypot(a.view.x - b.view.x, a.view.y - b.view.y) < 100);
    /** Hold `cur` unless `best` is clearly better and `cur` has been up long enough to read. */
    function better(best, cur, held, minHold, slot) {
        if (!cur) return best;
        if (!best || best === cur) return cur;
        // The main screen stays on its fight until it's settled: another fight goes in the PiP instead. After 45 s
        // a fight that's gone quiet can be left (a long train shouldn't take the whole race)
        // ...unless there's a much bigger pack going at it (two cars more or better): that's the shot, the small fight goes in the PiP
        // (from a little scrap, quickly; from a decent pack, only after a good look)
        const muchBigger = held > (cur.cars.length <= 3 ? 4000 : 12000) && best.cars.length >= Math.max(cur.cars.length + 3, cur.cars.length * 1.8);
        // ...or a pack where they're actually side by side while this one's just a tow train
        const moreAction = held > 5000 && (best.action || 0) >= 2 && (best.action || 0) >= (cur.action || 0) + 2;
        // ...or simply twice the story after a good look at this one: the PiP shouldn't sit on the better show
        const muchJuicier = held > 6000 && best.score > 2 * cur.score;
        // a crash somewhere else doesn't pull the camera off a proper pack: it goes in the PiP (and the replay)
        if (slot === 'main' && cur.kind === 'battle' && cur.cars.length >= 4 && best.kind === 'incident' && !best.cars.some(c => cur.cars.includes(c))) return cur;
        if (slot === 'main' && cur.kind === 'battle' && best.kind === 'battle' && (cur.hot || held < 45000) && !muchBigger && !moreAction && !muchJuicier) return cur;
        const hold = best.kind === 'incident' && !best.small ? INC_CUT : cur.kind === 'lead' ? LEAD_HOLD : minHold;
        const stick = held < 30000 ? 15 : 0;                       // after a long while on one fight, look around
        return held > hold && best.score > cur.score + stick ? best : cur;
    }
    /** Keep a slot (the main screen or the mini player) on its story, or move it on. Returns { story, fresh }. */
    function track(slot, list, now, minHold, exclude) {
        const pool = exclude ? list.filter(s => !sameAction(s, exclude)) : list;
        let cur = follow(bc[slot], pool, slot === 'main' ? bc.shotAnchor : bc.pipFront);
        if (cur) bc[slot + 'Lost'] = 0;
        else if (bc[slot] && bc[slot].kind === 'battle' && !(exclude && sameAction(bc[slot], exclude)) && now - (bc[slot + 'Lost'] ||= now) < LOST_GRACE) cur = bc[slot];   // a gap can open for a moment
        else bc[slot + 'Lost'] = 0;
        const next = better(pool[0], cur, now - (bc[slot + 'Since'] || 0), minHold, slot);
        const fresh = !!next && next !== cur;
        if (fresh) { bc[slot + 'Since'] = now; bc[slot + 'Id'] = (bc[slot + 'Id'] || 0) + 1; }
        bc[slot] = next || null;
        return next ? { story: next, fresh } : null;
    }

    function direct(now) {
        if (bc.mode !== 'tv') return;
        const lead = running()[0];
        if (!lead) return;
        // Incidents never take a camera: they're the replay's (race-replay.js). The main screen is for the
        // biggest pack, the PiP for the fight at the front
        const list = stories(now).filter(s => s.kind !== 'incident');
        let main;
        if (startOn(now)) {
            // The start: the drone shot of the front of the pack, unless something big happens
            const pack = frontPack();
            const startSt = { kind: 'start', key: 'start', cars: pack, score: 120, label: 'The start', view: groupView(pack) };
            if (!bc.main || !['start', 'incident'].includes(bc.main.kind)) { bc.main = startSt; bc.mainSince = now; bc.mainId = (bc.mainId || 0) + 1; }
            // (the drone shot holds through the opening corners: a scrape in the midfield goes in the PiP and the replay)
            main = track('main', [startSt], now, MIN_HOLD).story;
            if (main.kind === 'start') frameGroup(pack, 'The start', now, 0.2);
        } else {
            if (bc.main && bc.main.kind === 'start') bc.main = null;
            const m = track('main', list, now, MIN_HOLD);
            main = m && m.story;
            if (m && m.fresh && main.kind === 'battle' && performance.now() - bc.lastLower > 4000) {
                { const f = main.focus || main.cars; lower(battleName(f), battleSub(f), main.cars.length > 2 ? `Gap ${Math.max(0, gapSec(f[1], f[0])).toFixed(2)} s · ${main.cars.length} cars nose to tail` : `Gap ${Math.max(0, gapSec(f[1], f[0])).toFixed(2)} s`, f[0].colours[0]); }
                const f = main.focus || main.cars;
                if (bc.started && Math.random() < 0.6) say(pick([`Let's join the fight for P${posOf(f[0])}: ${battleSub(f)}.`,
                    `${surname(f[1].name)} is right on the gearbox of ${surname(f[0].name)}!`, `Great scrap for P${posOf(f[0])} here.`]));
            }
        }
        if (main && main.kind === 'battle') { bc.shotFront = main.shot[0].name; bc.shotAnchor = main.shot[main.shot.length >> 1].name; frameGroup(main.shot, main.label, now, 0.18); }
        else if (main && main.kind === 'incident') { frameView(main.view, 'shot' + bc.mainId, main.label, now, 0.35, 0.7); state.watchCar = main.cars[0]; }
        else if (main && main.kind === 'lead') {
            state.camFixed = null;
            if (state.watchCar !== lead) cut(lead, 'lead', now);
        }
        // Mini player: the best of the rest (nothing during the lights; at the start, a scrap behind the drone shot)
        // (the PiP leans to the front: a fight for the lead or the podium goes there whenever the main screen is elsewhere)
        const pipList = list.map(st => st.kind === 'battle' && posOf(st.cars[0]) <= 3 ? { ...st, score: st.score + 40 } : st).sort((a, b) => b.score - a.score);
        const pp = state.phase === 'countdown' ? null : track('pip', pipList, now, PIP_HOLD, main);
        const pip = pp && pp.story;
        bc.pipFront = pip && pip.kind === 'battle' ? pip.cars[pip.cars.length >> 1].name : null;   // (the middle of it: the least likely to drop out)
        // Never blank: its pick on the main screen already (the leader in the main pack)? The next best thing that
        // isn't. Nothing at all? Hold the last shot a few seconds
        let show = pip && !(pip.kind === 'lead' && main && main.cars.includes(lead)) ? pip : null;
        if (!show && state.phase !== 'countdown') show = pipList.find(st => st.kind !== 'incident' && !(main && sameAction(st, main)) && !(st.kind === 'lead' && main && main.cars.includes(lead))) || null;
        // Still nothing (the whole field in one pack on the main screen): the leader, on their own in the corner
        if (!show && state.phase !== 'countdown' && lead && !(main && main.kind === 'battle' && (main.shot || main.cars).includes(lead)))
            show = { kind: 'lead', key: 'lead', cars: [lead], pipLabel: `Leader · ${surname(lead.name)}`, view: { x: lead.x, y: lead.y, span: 20 } };
        // ...or the part of the main pack that doesn't fit in its shot (the back of a long train)
        if (!show && state.phase !== 'countdown' && main && main.kind === 'battle' && main.shot) {
            const rest = main.cars.filter(c => !main.shot.includes(c));
            const bit = rest.slice(0, 4);
            if (bit.length) show = { kind: 'battle', key: 'rest', cars: bit, pipLabel: `${battleName(bit)} · ${codes(bit.slice(0, 2))}`, view: groupView(bit) };
        }
        if (show) { bc.pipLost = 0; pipOn(show.view, 'pip' + (show === pip ? bc.pipId : show.key), show.pipLabel, now, 3, show.shot || show.cars); }
        else if (state.pip && now - (bc.pipLost ||= now) < 4000) {}       // (hold)
        else state.pip = null;
        state.director = { main, pip: state.pip ? pip : null, list };     // (for the checks in tools/mobile-check)
        // A move starting in either fight gets a call
        for (const st of [main, pip]) for (const c of st && st.kind === 'battle' ? st.cars : []) {
            const b = c.brain;
            if (!b || !['attack', 'dive', 'switch'].includes(b.moveKind) || !b.target || b.moveCalled === b.moveUntil) continue;
            b.moveCalled = b.moveUntil;
            const me = surname(c.name), them = surname(b.target.name), pos = posOf(b.target);
            if (b.moveKind === 'dive') { lower('Dive-bomb!', `${me} sends it`, `up the inside of ${them} for P${pos}`, c.colours[0]); say(pick([`${me} has SENT IT up the inside of ${them}!`, `Late lunge from ${me}! Does it stick?`]), 'big'); }
            else if (b.moveKind === 'switch') say(`Lovely switchback from ${me}, he's back at ${them}!`);
            else if (Math.random() < 0.5) say(pick([`${me} pulls out of the tow, he's having a look at ${them}!`, `${me} goes for it on ${them}!`, `Here's ${me}, alongside ${them}!`]));
        }
    }

    // TV framing: a touch wider than onboard, wide enough for both cars in a battle, or the spot's own
    function framing() {
        if (bc.mode !== 'tv') { state.camZoomK = 1; return; }
        const s = bc.shot;
        let k = 0.85;
        if (state.camFixed) k = state.camFixed.zoomK;
        else if (s && s.partner && !s.partner.out) {
            const d = Math.hypot(s.partner.x - s.car.x, s.partner.y - s.car.y);
            k = Math.min(0.85, 22 / Math.max(22, d));
        }
        state.camZoomK = (state.camZoomK || 1) + (Math.max(0.1, k) - (state.camZoomK || 1)) * 0.05;   // (a long pack needs room)
    }

    // ---------- What happened? ----------
    function watchRace(now) {
        const order = sessionPositions();
        const lead = order[0];
        if (!bc.started && state.phase === 'running') {
            bc.started = true;
            bc.standAuto = performance.now();      // (the first standings graphic waits its turn too)
            say('LIGHTS OUT AND AWAY WE GO!', 'big');
            lower('Lights out', `${gp.raceName}`, `${state.laps} laps · ${state.track.name}`);
        }
        // Lead changes
        if (lead && bc.started && lead.laps >= 0) {
            if (bc.lastLeader && lead !== bc.lastLeader && !lead.retired && !bc.lastLeader.pit) {
                say(pick([`${surname(lead.name)} takes the lead!`, `New leader: ${surname(lead.name)}!`, `${surname(lead.name)} is through into P1!`]), 'big');
                lower('New race leader', lead.name, teamOf(lead), lead.colours[0], 'gold');
            }
            bc.lastLeader = lead;
        }
        // Overtakes: a car up the order on the last look, still there now, past someone who didn't just pit
        if (now - bc.rankAt > 1500) {
            const run = running();
            const rank = new Map(run.map((c, k) => [c, k]));
            for (const c of run) {
                const was = bc.prevRank.get(c);
                if (was == null || c.pit) continue;
                const nowK = rank.get(c);
                if (nowK >= was) continue;
                const victim = run.find(o => o !== c && bc.prevRank.get(o) === nowK && rank.get(o) > nowK && !o.pit && now - (o.pitOutAt || -1e9) > 20000 && o.onTrack);
                if (!victim || now - (c.pitOutAt || -1e9) < 20000) continue;
                // (under a red flag, the safety car or the VSC that's no overtake: a stopped or crawling car being passed)
                if ((state.red || state.vsc || (state.sc && state.sc.phase !== 'restart')) && (victim.v < 12 || victim.retired)) continue;
                const key = c.name + '>' + victim.name;
                if (now - (bc.passCool.get(key) || -1e9) < 15000) continue;
                bc.passCool.set(key, now);
                const p = nowK + 1;
                say(pick([
                    `${surname(c.name)} gets by ${surname(victim.name)} for P${p}!`,
                    `Lovely move from ${surname(c.name)}, ${surname(victim.name)} drops to P${p + 1}.`,
                    `${surname(c.name)} up the inside of ${surname(victim.name)}, that's P${p}!`,
                    `${surname(victim.name)} couldn't hold on: ${surname(c.name)} takes P${p}.`,
                ]), p <= 3 ? 'big' : '');
                if (p <= 10 && performance.now() - bc.lastLower > 3000) lower('Overtake', `${surname(c.name)} → P${p}`, `past ${victim.name}`, c.colours[0]);
                if (p <= 10 && bc.startOver) replay.incident({ cars: [c, victim], tag: 'Overtake', title: `${driverCode(c.name)} on ${driverCode(victim.name)} · P${p}`, prio: 1 }, now);
            }
            bc.prevRank = rank;
            bc.rankAt = now;
        }
        for (const c of state.cars) {
            if (c.spectator) continue;
            // Pit stops
            const inPit = !!c.pit;
            if (inPit && !bc.wasPit.get(c)) say(`${surname(c.name)} dives into the pits from P${posOf(c)}.`);
            if (c.pit && c.pit.stage === 'out' && !c.pit.called) {
                c.pit.called = true;
                const slow = c.pit.stopFor > 4500;
                say(`${surname(c.name)}: ${(c.pit.stopFor / 1000).toFixed(1)} s stop, ${COMPOUNDS[c.tyre].name}s on.${slow ? ' A slow one!' : ''}`);
                if (posOf(c) <= 10) lower('Pit stop', `${surname(c.name)} · ${(c.pit.stopFor / 1000).toFixed(1)} s`, `${COMPOUNDS[c.tyre].name} tyres`, c.colours[0]);
            }
            if (!inPit && bc.wasPit.get(c)) c.pitOutAt = now;
            bc.wasPit.set(c, inPit);
            // Retirements
            if (c.retired && !bc.wasOut.has(c)) {
                bc.wasOut.add(c);
                c.dnfLap = lapNow();
                c.dnfWhere = where(c);
                if (c.dnfCause === 'Beached') say(pick([`${surname(c.name)} is beached! Can't get it out, that's the end of the race.`, `${surname(c.name)} is stuck in the run-off and out of the race.`]), 'bad');
                else if (c.dnfCause) say(pick([`${surname(c.name)} has stopped! ${c.dnfCause}.`, `Oh no, ${surname(c.name)} is slowing... ${c.dnfCause.toLowerCase()}, he's out.`, `Heartbreak for ${teamOf(c)}: ${c.dnfCause.toLowerCase()} for ${surname(c.name)}.`]), 'bad');
                else say(pick([`${surname(c.name)} is OUT! Heavy damage ${atPlace(c)}.`,
                    `Disaster for ${teamOf(c)}: ${surname(c.name)} retires.`, `That's the end of ${surname(c.name)}'s race.`]), 'bad');
                lower('Retirement', c.name, `${teamOf(c)} · lap ${c.dnfLap}`, c.colours[0], 'bad');
                bc.incidents.push({ car: c, t: now, big: true });
                if (!c.dnfCause) replay.incident({ cars: [c], tag: 'Crash', title: `${driverCode(c.name)} out ${atPlace(c)}`, prio: 3 }, now);
            }
            // Off at speed: on its own a mistake, but two or more off together nearby is a crash
            if (!c.onTrack && c.wasOn !== false && c.v > 18 && bc.started && !c.pit) {
                const buddies = bc.offs.filter(o => o.car !== c && now - o.t < 3000 && Math.hypot(o.car.x - c.x, o.car.y - c.y) < 70);
                bc.offs.push({ car: c, t: now });
                if (buddies.length) {
                    bc.incidents.push({ car: c, t: now, big: true });
                    replay.incident({ cars: [c, ...buddies.map(o => o.car)], tag: 'Crash', title: `${[c, ...buddies.map(o => o.car)].map(x => driverCode(x.name)).join(' · ')} off ${atPlace(c)}`, prio: 3 }, now);
                    if (!buddies.some(o => o.called)) { say(`${[c, ...buddies.map(o => o.car)].map(x => surname(x.name)).join(', ')} all off ${atPlace(c)}! Chaos!`, 'bad'); bc.offs[bc.offs.length - 1].called = true; }
                }
            }
            c.wasOn = c.onTrack;
            bc.offs = bc.offs.filter(o => now - o.t < 4000);
            // Moods (race.js: brain.mood, brain.rage): fuming after being passed again and again or losing a pile of
            // places, the red mist sending them up the inside from miles back, and a leader who's happy out front
            const br = c.brain;
            if (br && !c.retired && bc.started) {
                const lost = br.pos - br.startPos;
                if (br.mood > 1 && !c.fumingCalled) {
                    c.fumingCalled = true;
                    const why = br.passedAt.length >= 2 ? 'passed again and again' : lost >= 4 ? `down ${lost} places` : 'losing out';
                    say(pick([`${surname(c.name)} is FUMING! ${why[0].toUpperCase() + why.slice(1)}.`, `You can hear the radio from here: ${surname(c.name)} is not happy.`, `Steam coming out of ${surname(c.name)}'s helmet, ${why}!`]), 'bad');
                    if (br.pos <= 15 && performance.now() - bc.lastLower > 3000) lower('Red mist', `${surname(c.name)} is fuming`, `${why} · P${br.pos}`, c.colours[0], 'bad');
                } else if (br.mood < 0.5) c.fumingCalled = false;
                if (br.rage && br.rage !== c.rageCalled && br.target) {
                    c.rageCalled = br.rage;
                    say(pick([`RED MIST! ${surname(c.name)} launches it at ${surname(br.target.name)} from MILES back!`, `${surname(c.name)} has lost it, what a lunge on ${surname(br.target.name)}!`, `That's anger, not racecraft: ${surname(c.name)} sends it at ${surname(br.target.name)}!`]), 'big');
                    replay.incident({ cars: [c, br.target], tag: 'Red mist', title: `${driverCode(c.name)} lunges at ${driverCode(br.target.name)}`, prio: 2 }, now);
                }
                if (br.pos === 1 && now - (bc.calmCalled || 0) > 120000 && lapNow() > 1) {
                    bc.calmCalled = now;
                    say(pick([`${surname(c.name)} is cool as you like at the front.`, `Happy days for ${surname(c.name)}, managing it perfectly in the lead.`, `No drama from the leader: ${surname(c.name)} is in total control.`]));
                }
            }
            // Driver errors (race.js: brain.mistake): a lock-up, off over the kerb, a snap of oversteer
            const m = c.brain && c.brain.mistake;
            if (m && m.at !== c.calledMistake && !c.retired && bc.started) {
                c.calledMistake = m.at;
                const me = surname(c.name), at = m.where ? 'at ' + m.where : atPlace(c), p = posOf(c);
                if (m.kind === 'lockup') {
                    say(pick([`Big lock-up from ${me} ${at}! Straight on!`, `${me} locks up ${at} and goes deep!`, `Smoke from the fronts! ${me} misses the braking point ${at}.`]), 'bad');
                    if (p <= 10 && performance.now() - bc.lastLower > 3000) lower('Driver error', `${me} locks up`, `${at} · P${p}`, c.colours[0], 'bad');
                    replay.incident({ cars: [c], tag: 'Lock-up', title: `${driverCode(c.name)} locks up ${at}`, prio: 2 }, now);
                } else if (m.kind === 'wide') {
                    say(pick([`${me} runs wide ${at}, over the kerb!`, `Untidy from ${me} ${at}, that's off the track.`, `${me} gets it wrong ${at} and runs out of road!`]));
                    if (p <= 10 && performance.now() - bc.lastLower > 3000) lower('Driver error', `${me} runs wide`, `${at} · P${p}`, c.colours[0], 'bad');
                } else if (m.kind === 'snap') {
                    say(pick([`Big snap of oversteer for ${me} ${at}!`, `${me} nearly loses it ${at}! Lovely save.`, `Twitchy from ${me} there, the rear stepped out ${at}.`]));
                }
            }
            // Spins
            if (c.spinning && !c.wasSpinning && !c.retired && bc.started) {
                bc.incidents.push({ car: c, t: now, big: true });
                replay.incident({ cars: [c], tag: 'Spin', title: `${driverCode(c.name)} spins ${atPlace(c)}`, prio: 2 }, now);
                say(pick([`${surname(c.name)} spins ${atPlace(c)}!`, `Big moment for ${surname(c.name)}, round he goes!`]), 'bad');
            }
            c.wasSpinning = c.spinning;
            // Fastest lap
            if (c.lastLap && c.lastLap !== c.seenLap) {
                c.seenLap = c.lastLap;
                if (c.laps >= 2 && (!bc.fastest || c.lastLap < bc.fastest.t)) {
                    const first = !bc.fastest;
                    bc.fastest = { car: c, t: c.lastLap };
                    if (!first) {
                        say(`Fastest lap for ${surname(c.name)}: ${fmtTime(c.lastLap)}.`, 'purple');
                        lower('Fastest lap', surname(c.name), fmtTime(c.lastLap), '#a020f0', 'purple');
                    }
                }
            }
        }
        // Race control
        const sc = state.red ? 'red' : state.sc ? state.sc.phase : state.vsc ? (state.vsc.phase === 'ending' ? 'vsc-ending' : 'vsc') : null;
        if (sc !== bc.lastSC) {
            if (sc === 'out') {
                const debris = state.sc && state.sc.reason === 'debris';
                say(debris ? 'SAFETY CAR! Debris on the track, the marshals need to clear it.' : 'SAFETY CAR! Safety car deployed.', 'yellow');
                lower('Race control', 'Safety car deployed', debris ? 'Debris on track' : 'No overtaking', '#ffcc00', 'yellow');
                bc.firstSC ||= { lap: lapNow(), reason: debris ? 'debris on the racing line' : 'an incident on track' };
            }
            if (sc === 'vsc') { say('VIRTUAL SAFETY CAR! Everyone to the delta.', 'yellow'); lower('Race control', 'Virtual safety car', 'Slow down · no overtaking', '#ffcc00', 'yellow'); }
            if (sc === 'vsc-ending') say('VSC ending... get ready!', 'yellow');
            if (sc === null && (bc.lastSC === 'vsc' || bc.lastSC === 'vsc-ending')) say('Green flag! Back to racing.', 'big');
            if (sc === 'in') say('The safety car is coming in at the end of this lap.', 'yellow');
            if (sc === 'red' && state.red.blocked) { say('RED FLAG! The track is completely blocked, nobody can get through!', 'bad'); lower('Race control', 'Red flag', 'Track blocked: cars stopped across the road', '#e10600', 'bad'); }
            else if (sc === 'red' && state.red.repair) { say(`RED FLAG! Cars in the barriers ${state.red.repair}: the marshals need to fix the barrier.`, 'bad'); lower('Race control', 'Red flag', `Barrier repairs ${state.red.repair}`, '#e10600', 'bad'); }
            else if (sc === 'red') { say('RED FLAG! The session is suspended.', 'bad'); lower('Race control', 'Red flag', 'Back to the grid for a standing restart', '#e10600', 'bad'); }
            if (sc === null && bc.lastSC === 'restart') say('Green flag, we are racing again!', 'big');
            bc.lastSC = sc;
        }
        // Last lap
        if (lead && !bc.lastLapCalled && lead.laps === state.laps - 1) {
            bc.lastLapCalled = true;
            say('LAST LAP! Here we go!', 'big');
            lower('Final lap', `${surname(lead.name)} leads`, `${state.laps} of ${state.laps}`, lead.colours[0]);
        }
        bc.incidents = bc.incidents.filter(i => now - i.t < 10000);
    }

    // ---------- Driver chips: who to watch ----------
    function renderChips() {
        const order = sessionPositions();
        $('bcChips').innerHTML = order.map((c, k) => `<button type="button" data-follow="${k}" class="${c === state.watchCar && bc.mode === 'onboard' ? 'on' : ''}${c.retired ? ' out' : ''}" style="--team:${c.colours[0]}">${k + 1} ${driverCode(c.name)}</button>`).join('');
        $('bcTv').classList.toggle('on', bc.mode === 'tv');
    }
    $('bcChips').addEventListener('click', e => {
        const b = e.target.closest('[data-follow]');
        if (!b) return;
        const c = sessionPositions()[+b.dataset.follow];
        if (!c) return;
        bc.mode = 'onboard';
        cut(c, 'onboard', performance.now());
        lower('Onboard', c.name, `${teamOf(c)} · P${posOf(c)}`, c.colours[0]);
    });
    $('bcTv').addEventListener('click', () => { bc.mode = 'tv'; bc.nextLook = 0; bc.shot = null; renderChips(); });
    document.querySelectorAll('[data-speed]').forEach(b => b.addEventListener('click', () => {
        state.bcSpeed = +b.dataset.speed;
        document.querySelectorAll('[data-speed]').forEach(x => x.classList.toggle('on', x === b));
    }));
    $('bcStandBtn').addEventListener('click', () => { bc.standOpen = !bc.standOpen; bc.standAuto = performance.now(); bc.autoClose = 0; drawStandings(); });
    document.querySelectorAll('[data-st]').forEach(b => b.addEventListener('click', () => { bc.standTab = b.dataset.st; drawStandings(); }));

    // ---------- Live championship ----------
    function liveStandings() {
        const before = gp.standings || { drivers: {}, teams: {} };
        const drivers = {}, teams = {};
        for (const [n, p] of Object.entries(before.drivers || {})) drivers[n] = { before: p, now: p };
        for (const [n, p] of Object.entries(before.teams || {})) teams[n] = { before: p, now: p };
        sessionPositions().forEach((c, k) => {
            const pts = c.retired ? 0 : POINTS[k] || 0;
            drivers[c.name] ||= { before: 0, now: 0 };
            drivers[c.name].now += pts;
            const t = teamOf(c);
            teams[t] ||= { before: 0, now: 0 };
            teams[t].now += pts;
        });
        const rank = (obj, key) => Object.entries(obj).sort((a, b) => b[1][key] - a[1][key]).map(([n]) => n);
        return { drivers, teams, dBefore: rank(drivers, 'before'), dNow: rank(drivers, 'now'), tBefore: rank(teams, 'before'), tNow: rank(teams, 'now') };
    }
    function drawStandings() {
        const el = $('bcStand');
        el.hidden = !bc.standOpen;
        if (!bc.standOpen) return;
        const L = liveStandings(), d = bc.standTab === 'd';
        const list = d ? L.dNow : L.tNow, before = d ? L.dBefore : L.tBefore, src = d ? L.drivers : L.teams;
        const colourOf = n => { const c = state.cars.find(x => (d ? x.name : teamOf(x)) === n); return c ? c.colours[0] : '#888'; };
        document.querySelectorAll('[data-st]').forEach(b => b.classList.toggle('on', b.dataset.st === bc.standTab));
        $('bcStandList').innerHTML = list.slice(0, d ? 12 : 11).map((n, k) => {
            const moved = before.indexOf(n) - k, gain = src[n].now - src[n].before;
            return `<li><span class="bcs-pos">${k + 1}</span><span class="bcs-bar" style="background:${colourOf(n)}"></span>
                <span class="bcs-name">${escapeHtml(d ? surname(n) : n)}</span>
                <span class="bcs-move ${moved > 0 ? 'up' : moved < 0 ? 'down' : ''}">${moved > 0 ? '▲' + moved : moved < 0 ? '▼' + -moved : ''}</span>
                <span class="bcs-pts">${src[n].now}${gain ? `<small>+${gain}</small>` : ''}</span></li>`;
        }).join('');
    }

    // ---------- Header ----------
    function header() {
        const lead = sessionPositions()[0];
        $('bcLap').textContent = state.phase === 'countdown' ? 'Lights' : `Lap ${lapNow()}/${state.laps}`;
        const f = state.watchCar;
        if (state.camFixed && bc.mode === 'tv') { $('bcFocus').innerHTML = '📹 ' + escapeHtml(state.camFixed.label); return; }
        $('bcFocus').innerHTML = f ? `<span class="bcfo-bar" style="background:${f.colours[0]}"></span>${bc.mode === 'onboard' ? 'ONBOARD · ' : ''}P${posOf(f)} ${escapeHtml(surname(f.name))}
            <small>${Math.round(Math.abs(f.v) * 3.6)} km/h · ${f.tyre ? COMPOUNDS[f.tyre].name : ''}${f.boost ? ' · ⚡' : ''}${f.tow > 0.1 ? ' · tow' : ''}</small>` : '';
        if (!lead) return;
    }

    // ---------- Finish ----------
    function finish() {
        if (bc.done) return;
        bc.done = true;
        const order = sessionPositions();
        const winner = order[0];
        if (!winner) return;                                       // (no cars: nothing to announce)
        say(`CHEQUERED FLAG! ${winner.name.toUpperCase()} WINS THE ${gp.raceName.toUpperCase()}!`, 'big');
        const leaderT = winner.finishTime;
        const rows = order.map((c, k) => ({
            position: k + 1, driver: c.name, team: teamOf(c), grid: c.gridPos,
            dnf: !!c.retired, lap: c.dnfLap || null, where: c.dnfWhere || null, cause: c.dnfCause || null,
            gap: c.retired ? 'DNF' : k === 0 ? 'RACE WINNER' : c.finished ? '+' + ((c.finishTime - leaderT) / 1000).toFixed(3)
                : `+${Math.max(1, Math.round((winner.progress - c.progress) / state.track.L))} Lap`,
            fastest: bc.fastest && bc.fastest.car === c,
            best: c.bestLap || null, stops: c.stops || 0,
        }));
        bc.savedResult = { seasonId: gp.seasonId, index: gp.index, round: gp.round, at: Date.now(), rows,
            safetyCar: bc.firstSC ? { lap: bc.firstSC.lap, reason: bc.firstSC.reason } : null,
            fastest: bc.fastest ? { driver: bc.fastest.car.name, time: bc.fastest.t } : null };
        const L = liveStandings();
        $('bcFinishTitle').textContent = `${winner.name} wins!`;
        $('bcFinishSub').textContent = `${gp.raceName} · Round ${gp.round}`;
        $('bcPodium').innerHTML = order.slice(0, 3).map((c, k) => `<div class="bcp p${k + 1}" style="--team:${c.colours[0]}"><span>${k + 1}</span><strong>${escapeHtml(c.name)}</strong><small>${escapeHtml(teamOf(c))}</small></div>`).join('');
        $('bcFinishTable').innerHTML = rows.map(r => `<tr><td>${r.position}</td><td>${escapeHtml(r.driver)}${r.fastest ? ' <small class="fl">FL</small>' : ''}</td><td class="muted">${escapeHtml(r.team)}</td>
            <td class="num">${r.gap}</td><td class="num muted">${r.dnf ? 0 : POINTS[r.position - 1] || 0} pts</td></tr>`).join('');
        $('bcFinishChamp').innerHTML = 'Championship leader after this race: <strong>' + escapeHtml(L.dNow[0] || '') + '</strong> on ' + (L.drivers[L.dNow[0]]?.now ?? 0) + ' pts';
        setTimeout(() => { $('bcFinish').hidden = false; }, 2500);
    }
    $('bcSave').addEventListener('click', () => {
        try { localStorage.setItem('f1hub_live_result', JSON.stringify(bc.savedResult)); } catch { }
        location.href = '/season?live=done';
    });
    $('bcWatchOn').addEventListener('click', () => { $('bcFinish').hidden = true; });

    // ---------- Per frame ----------
    let lastSlow = 0;
    const STAND_EVERY = 240000, STAND_FOR = 8000;          // the standings by themselves: every 4 minutes, up for 8 seconds
    return {
        tick(now) {
            if (state.phase === 'countdown') bc.startOver = false;      // the start (or a standing restart): the drone shot again
            if (bc.mode !== 'tv') state.camFixed = null;
            if (bc.mode !== 'tv') state.pip = null;
            state.camNorthUp = bc.mode === 'tv';
            watchRace(now);
            direct(now);
            if (state.watchCar && (state.watchCar.retired && state.watchCar.out) && bc.mode === 'onboard') { bc.mode = 'tv'; bc.shot = null; }
            if (!state.watchCar) { const o = sessionPositions()[0]; if (o) cut(o, 'lead', now); }
            framing();
            replay.tick(now);
            if (performance.now() - lastSlow > 500) {
                lastSlow = performance.now();
                header(); renderChips();
                // The standings come up by themselves now and then, like the TV graphics do: briefly, every few minutes
                // (the clock restarts whenever they're opened or closed by hand)
                if (!bc.standOpen && bc.started && performance.now() - bc.standAuto > STAND_EVERY) { bc.standOpen = true; bc.standAuto = performance.now(); bc.autoClose = performance.now() + STAND_FOR; }
                if (bc.autoClose && performance.now() > bc.autoClose) { bc.standOpen = false; bc.autoClose = 0; }
                drawStandings();
            }
            if (!bc.done && state.cars.every(c => c.spectator || c.finished || c.retired)) finish();
        },
        contact(a, b, rel, now) {
            if (rel > 7 && !a.spectator && !b.spectator && !a.isSC && !b.isSC && bc.started) {
                bc.incidents.push({ car: a, other: b, t: now, big: rel > 10 });
                if (rel > 10) replay.incident({ cars: [a, b], tag: 'Contact', title: `${driverCode(a.name)} and ${driverCode(b.name)} ${atPlace(a)}`, prio: 3 }, now);
                if (rel > 10) say(pick([`Contact! ${surname(a.name)} and ${surname(b.name)} touch ${atPlace(a)}!`, `Oh, they've banged wheels: ${surname(a.name)} and ${surname(b.name)}!`, `Big hit between ${surname(a.name)} and ${surname(b.name)}!`]), 'bad');
            }
        },
        /** race.js: the stewards have given someone a time penalty for causing a collision. */
        penalty(by, victim, secs) {
            if (!bc.started) return;
            say(pick([`The stewards have seen enough: ${secs} seconds for ${surname(by.name)} for the collision with ${surname(victim.name)}.`,
                `${secs} second penalty for ${surname(by.name)}! That one was on them.`, `Penalty: ${surname(by.name)}, ${secs} seconds for taking out ${surname(victim.name)}.`]), 'bad');
            if (performance.now() - bc.lastLower > 2000) lower('Stewards', `+${secs} s · ${surname(by.name)}`, `Causing a collision with ${surname(victim.name)}`, '#ffcc00', 'bad');
        },
        get mode() { return bc.mode; },
        replay,
    };
}
