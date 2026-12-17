// Live Grand Prix broadcast: a season race run in the game engine with nobody driving, shown like TV.
// A director picks the shot (battles, overtakes, crashes, pit stops, the lead), or you ride onboard
// with any driver; lower-thirds, a commentary feed and the championship as it would stand if the
// race finished now. At the flag the result goes back to the season page.
//
// race.js owns the simulation; this module only watches it and drives the camera and the graphics.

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
     * The fights on track: cars within about a second (or 60 m, before the gaps are timed) of the car in
     * front, in groups of up to four, front of the race first. A car on its own isn't a fight.
     */
    function battles() {
        const order = running().filter(c => !c.pit);
        const out = [];
        let cur = order.length ? [order[0]] : [];
        for (let k = 1; k < order.length; k++) {
            const a = order[k - 1], b = order[k], g = gapSec(b, a), d = ahead(b, a.p.s);
            if ((g < 1.0 || (g === Infinity && d < 60)) && d >= -5 && d < 120 && cur.length < 4) cur.push(b);
            else { out.push(cur); cur = [b]; }
        }
        if (cur.length) out.push(cur);
        return out.filter(t => t.length >= 2);
    }

    /** Where to point a camera at a group of cars: the road between the first and last, zoomed to fit. */
    function groupView(cars) {
        const t = T(), first = cars[0], last = cars[cars.length - 1];
        const span = Math.max(20, ahead(last, first.p.s));
        const mid = idxAt(last.p.s + span / 2);
        return { x: t.x[mid], y: t.y[mid], h: headingAt(mid), span };
    }

    /** Ease the main camera onto a group (a fresh group glides across; the same one is followed smoothly). */
    function frameGroup(cars, label, now, minZoom = 0.3) {
        const v = groupView(cars);
        const target = { x: v.x, y: v.y, h: v.h, zoomK: Math.min(0.9, Math.max(minZoom, 45 / (v.span / 2 + 18))) };
        const dt = Math.min(0.2, (now - (bc.groupAt || now)) / 1000);
        bc.groupAt = now;
        const f = state.camFixed && state.camFixed.kind === 'group' ? state.camFixed : null;
        if (!f) aim({ kind: 'group', label, ...target });
        else {
            const kp = 1 - Math.exp(-3 * dt), kh = 1 - Math.exp(-1.2 * dt), kz = 1 - Math.exp(-1.2 * dt);
            f.x += (target.x - f.x) * kp; f.y += (target.y - f.y) * kp;
            f.h += Math.atan2(Math.sin(target.h - f.h), Math.cos(target.h - f.h)) * kh;
            f.zoomK += (target.zoomK - f.zoomK) * kz;
            f.label = label;
        }
        state.watchCar = cars[0];
    }

    /** The mini player: another fight (or a car), eased along the same way. */
    function pipOn(cars, label, now, minZ = 3) {
        const v = cars.length > 1 ? groupView(cars) : { x: cars[0].x, y: cars[0].y, span: 20 };
        const z = Math.min(7, Math.max(minZ, 130 / (v.span / 2 + 18)));
        const p = state.pip && state.pip.key === cars[0] ? state.pip : null;
        if (!p) { state.pip = { key: cars[0], x: v.x, y: v.y, z, label }; return; }
        const kp = 1 - Math.exp(-3 * Math.min(0.2, (now - (p.at || now)) / 1000));
        p.at = now; p.x += (v.x - p.x) * kp; p.y += (v.y - p.y) * kp; p.z += (z - p.z) * 0.05; p.label = label;
    }

    /**
     * Something's happened (a crash, a spin, a big hit): the camera stays on that spot for a few seconds
     * to watch what happens next. Returns true while it's on.
     */
    function incidentCam(now) {
        const inc = bc.incidents.find(i => !i.seen && now - i.t < 1500 && i.big);
        if (inc) {
            inc.seen = true;
            if (!bc.incCam || now > bc.incCam.until - 4000) {
                const c = inc.car, i = c.p ? c.p.i : 0;
                bc.incCam = { until: now + 9000 };
                aim({ kind: 'incident' + Math.round(now), x: c.x, y: c.y, h: headingAt(i), zoomK: 0.5, label: `Incident · ${where(c).startsWith('on') ? 'on track' : where(c)}` });
                state.watchCar = c;
            } else bc.incCam.until = Math.max(bc.incCam.until, now + 5000);    // more going on: stay a bit longer
        }
        if (bc.incCam && now < bc.incCam.until) return true;
        if (bc.incCam) { bc.incCam = null; if (state.camFixed && state.camFixed.kind.startsWith('incident')) state.camFixed = null; }
        return false;
    }

    const battleName = t => `Battle for P${posOf(t[0])}`;          // the place they are fighting over
    const battleSub = t => t.map(c => surname(c.name)).join(' · ');

    /**
     * The director. Main screen: the fight for the highest position, framed tight on those cars, kept
     * until that fight breaks up. Mini player: the next fight down the order, or the leader when the
     * main shot isn't on them. A crash takes over the main screen for a few seconds.
     */
    /**
     * The start, from the lights until the midfield is through turn 2: one wide drone shot of the front
     * of the pack, nothing else (no cuts, no mini player). Returns true while it's on.
     */
    const frontPack = () => { const order = running().filter(c => !c.retired && !c.pit); return order.slice(0, 12).filter(c => { const d = ahead(c, order[0].p.s); return d > -5 && d < 400; }); };
    function startShot(now) {
        if (bc.startOver) return false;
        const t = T(), order = running(), c2 = t.corners[Math.min(1, t.corners.length - 1)];
        if (!order.length || !c2) { bc.startOver = true; return false; }
        const sinceGo = state.phase === 'countdown' ? -1 : (now - state.goAt) / 1000;
        const mid = order[Math.min(order.length - 1, 9)];
        if (sinceGo > 50 || (sinceGo > 5 && ahead(mid, t.s[c2.b] + 80) < 0)) { bc.startOver = true; return false; }
        const pack = frontPack();
        frameGroup(pack, 'The start', now, 0.2);
        state.pip = null;
        return true;
    }

    function direct(now) {
        if (bc.mode !== 'tv') return;
        const lead = running()[0];
        if (!lead) return;
        const ts = battles();
        // A crash takes the main screen, even at the start; the mini player keeps the leaders in view
        // (the drone shot of the front of the pack while the start's still on)
        if (incidentCam(now)) {
            const pack = !bc.startOver && frontPack();
            if (pack && pack.length) pipOn(pack, 'Drone · the leaders', now, 1.4);
            else if (ts[0]) pipOn(ts[0], battleName(ts[0]) + " · " + ts[0].map(c => driverCode(c.name)).join(" vs "), now); else pipOn([lead], `Leader · ${surname(lead.name)}`, now);
            return;
        }
        if (startShot(now)) return;
        // Stay with the fight we're on (matched by any of its cars) until it's properly over
        let main = bc.main && ts.find(t => t.some(c => bc.main.includes(c)));
        if (main) bc.mainLost = 0;
        else if (bc.main && now - (bc.mainLost ||= now) < 2500) main = bc.main;          // a gap can open for a moment
        else bc.mainLost = 0;
        const front = ts[0];
        const keep = main && (!front || front === main || now - bc.mainSince < 12000 || posOf(front[0]) >= posOf(main[0]));
        if (!keep) {
            main = front || null;
            bc.mainSince = now;
            if (main && performance.now() - bc.lastLower > 4000) {
                lower(battleName(main), battleSub(main), main.length > 2 ? `${main.length} cars nose to tail` : `Gap ${Math.max(0, gapSec(main[1], main[0])).toFixed(2)} s`, main[0].colours[0]);
                if (bc.started && Math.random() < 0.6) say(pick([`Let's join the fight for P${posOf(main[1])}: ${battleSub(main)}.`,
                    `${surname(main[1].name)} is right on the gearbox of ${surname(main[0].name)}!`, `Great scrap for P${posOf(main[1])} here.`]));
            }
        }
        bc.main = main ? main.slice() : null;
        if (main) frameGroup(main, battleName(main), now);
        else {
            // Nobody fighting: the leader
            if (state.camFixed && state.camFixed.kind === 'group') state.camFixed = null;
            if (state.watchCar !== lead) cut(lead, 'lead', now);
        }
        // Mini player
        const other = ts.find(t => t !== main);
        if (other) pipOn(other, battleName(other) + " · " + other.map(c => driverCode(c.name)).join(" vs "), now);
        else if (main && !main.includes(lead)) pipOn([lead], `Leader · ${surname(lead.name)}`, now);
        else state.pip = null;
        // A move starting in either fight gets a call
        for (const t of [main, other]) for (const c of t || []) {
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
        state.camZoomK = (state.camZoomK || 1) + (Math.max(0.3, k) - (state.camZoomK || 1)) * 0.05;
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
                if (c.dnfCause) say(pick([`${surname(c.name)} has stopped! ${c.dnfCause}.`, `Oh no, ${surname(c.name)} is slowing... ${c.dnfCause.toLowerCase()}, he's out.`, `Heartbreak for ${teamOf(c)}: ${c.dnfCause.toLowerCase()} for ${surname(c.name)}.`]), 'bad');
                else say(pick([`${surname(c.name)} is OUT! Heavy damage ${atPlace(c)}.`,
                    `Disaster for ${teamOf(c)}: ${surname(c.name)} retires.`, `That's the end of ${surname(c.name)}'s race.`]), 'bad');
                lower('Retirement', c.name, `${teamOf(c)} · lap ${c.dnfLap}`, c.colours[0], 'bad');
                bc.incidents.push({ car: c, t: now, big: true });
            }
            // Off at speed: on its own a mistake, but two or more off together nearby is a crash
            if (!c.onTrack && c.wasOn !== false && c.v > 18 && bc.started && !c.pit) {
                const buddies = bc.offs.filter(o => o.car !== c && now - o.t < 3000 && Math.hypot(o.car.x - c.x, o.car.y - c.y) < 70);
                bc.offs.push({ car: c, t: now });
                if (buddies.length) {
                    bc.incidents.push({ car: c, t: now, big: true });
                    if (!buddies.some(o => o.called)) { say(`${[c, ...buddies.map(o => o.car)].map(x => surname(x.name)).join(', ')} all off ${atPlace(c)}! Chaos!`, 'bad'); bc.offs[bc.offs.length - 1].called = true; }
                }
            }
            c.wasOn = c.onTrack;
            bc.offs = bc.offs.filter(o => now - o.t < 4000);
            // Spins
            if (c.spinning && !c.wasSpinning && !c.retired && bc.started) {
                bc.incidents.push({ car: c, t: now, big: true });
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
            if (sc === 'red') { say('RED FLAG! The session is suspended.', 'bad'); lower('Race control', 'Red flag', 'Back to the grid for a standing restart', '#e10600', 'bad'); }
            if (sc === null && bc.lastSC === 'restart') say('Green flag, we are racing again!', 'big');
            bc.lastSC = sc;
        }
        // Last lap
        if (lead && !bc.lastLapCalled && lead.laps === state.laps - 1) {
            bc.lastLapCalled = true;
            say('LAST LAP! Here we go!', 'big');
            lower('Final lap', `${surname(lead.name)} leads`, `${state.laps} of ${state.laps}`, lead.colours[0]);
        }
        bc.incidents = bc.incidents.filter(i => now - i.t < 6000);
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
                bc.incidents.push({ car: a, t: now, big: rel > 10 });
                if (rel > 10) say(pick([`Contact! ${surname(a.name)} and ${surname(b.name)} touch ${atPlace(a)}!`, `Oh, they've banged wheels: ${surname(a.name)} and ${surname(b.name)}!`, `Big hit between ${surname(a.name)} and ${surname(b.name)}!`]), 'bad');
            }
        },
        get mode() { return bc.mode; },
    };
}
