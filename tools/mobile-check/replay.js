// The broadcast's replays, on an iPhone (no Fullscreen API) and on desktop: a broadcast runs (at 4x) until a real
// incident (contact, a crash, a spin, a good pass) brings up a replay under the PiP; then it plays by itself (again in
// slow motion), the buttons work (again, slow motion 1x/½x/¼x, close), it sits right under the PiP without covering
// the timing tower, the camera bar, the banner or the middle of the screen, and the clean feed hides its buttons.
//   node replay.js OUTDIR [--base http://localhost:8080] [--sizes 390x844,844x390] [--desktop 1440x900] [--skip 60]
const { launch, sleep } = require('./cdp');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args.splice(i, 2)[1] : def; };
const BASE = opt('base', 'http://localhost:8080');
const SIZES = opt('sizes', '390x844,844x390').split(',').filter(Boolean).map(s => s.split('x').map(Number));
const DESK = opt('desktop', '1440x900').split(',').filter(Boolean).map(s => s.split('x').map(Number));
const SKIP = +opt('skip', 0);           // seconds of race to run through first (past the start), e.g. --skip 60
const OUT = args[0] || 'replay-shots';

let failures = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? '  ✓' : '  ✗'} ${what}${detail ? '  ' + detail : ''}`); if (!ok) failures++; };
const ST = `__race.broadcast.replay.status`;
const rectOf = sel => `(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el || el.hidden) return null; const r = el.getBoundingClientRect(); return r.width && r.height && getComputedStyle(el).display !== 'none' ? [r.left, r.top, r.right, r.bottom] : null; })()`;
const overlap = (a, b) => a && b && a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1;

async function startRace(b) {
    await b.go(BASE + '/season', `!!document.querySelector('#quickBtn, #liveRaceBtn')`);
    await b.eval(`localStorage.removeItem('f1hub_season_v1'); location.reload(); 1`);
    await b.until(`!!document.querySelector('#quickBtn')`);
    await b.eval(`document.getElementById('quickBtn').click()`);
    await b.until(`!!document.querySelector('#liveRaceBtn')`);
    await b.eval(`(() => { const s = document.getElementById('liveLaps'); s.value = '10'; s.dispatchEvent(new Event('change')); })()`);
    await b.eval(`document.getElementById('liveRaceBtn').click()`);
    await b.until(`!!(window.__race && __race.state.driving && document.body.classList.contains('broadcast'))`, 20000);
}

(async () => {
    const b = await launch();
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false });` });
    require('fs').mkdirSync(OUT, { recursive: true });
    const runs = [...SIZES.map(s => ['phone', s]), ...DESK.map(s => ['desktop', s])];
    for (const [kind, [w, h]] of runs) {
        const tag = `${kind}-${w}x${h}`, phone = kind === 'phone';
        console.log(`\n=== ${tag}`);
        await (phone ? b.phone(w, h) : b.desktop(w, h));
        await startRace(b);
        const press = sel => phone ? b.tap(sel) : b.click(sel);
        // Frame rate before any replay
        const fps = `new Promise(r => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(Math.round(n / 2)); }; requestAnimationFrame(f); })`;
        // Race at 4x until a real incident brings a replay up
        if (SKIP) { await b.eval(`__race.fastForward(${SKIP})`); await b.until(`!${ST}`, 30000).catch(() => {}); }
        await b.eval(`__race.state.bcSpeed = 4; 1`);
        const t0 = Date.now();
        await b.until(`!!${ST}`, 240000).catch(() => {});
        let st = await b.eval(ST);
        check(!!st, 'an incident in the race brings up a replay by itself', st ? `${st.tag}: ${st.title} after ${Math.round((Date.now() - t0) / 1000)} s` : 'none in 4 min');
        if (!st) continue;
        await b.eval(`__race.state.bcSpeed = 1; 1`);
        check(st.len >= 2500 && st.len <= 12500, 'the clip is a few seconds of the race', (st.len / 1000).toFixed(1) + ' s');
        await sleep(300);
        // Placement: right under the PiP, same column, buttons under the window
        // (pipRect/replayRect are in the canvas's pixels: moved to the page's, the canvas being under the navbar on desktop)
        const g = await b.eval(`(() => { const c = document.querySelector('canvas#track').getBoundingClientRect(), o = ([x, y, ...r]) => [x + c.left, y + c.top, ...r];
            return { hasPip: !!__race.state.pip, pip: o(__race.pipRect()), rp: o(__race.replayRect()), panel: ${rectOf('#bcReplay')}, W: innerWidth, H: innerHeight,
            tower: ${rectOf('#tower')}, bar: ${rectOf('.bc-bar')}, head: ${rectOf('.bc-head')}, focus: ${rectOf('#bcFocus')}, lower: ${rectOf('#bcLower')}, map: ${rectOf('#minimap')}, stand: ${rectOf('#bcStand')} }; })()`);
        const [px, py, pw, ph] = g.pip, [rx, ry, rw, rh, bar] = g.rp;
        console.log('  pip', g.pip.map(Math.round).join(','), ' replay', g.rp.map(Math.round).join(','), ' buttons', g.panel && g.panel.map(Math.round).join(','));
        if (g.hasPip) check(Math.abs(rx - px) < 1 && Math.abs(rw - pw) < 1 && ry >= py + ph && ry - (py + ph) <= 12, 'replay window directly under the PiP, same width');
        else check(Math.abs(rx - px) < 1 && Math.abs(ry - py) < 2, 'no PiP on screen: the replay in its place');
        check(g.panel && Math.abs(g.panel[1] - (ry + rh)) < 2 && Math.abs(g.panel[0] - rx) < 1 && g.panel[3] <= g.H, 'buttons directly under the replay window');
        const box = [rx, ry, rx + rw, (g.panel ? g.panel[3] : ry + rh)];
        for (const k of ['tower', 'bar', 'head', 'focus', 'lower', 'map']) check(!overlap(box, g[k]), `doesn't cover the ${k}`);
        const mid = [g.W * 0.3, g.H * 0.3, g.W * 0.7, g.H * 0.7];
        const cover = Math.max(0, Math.min(box[2], mid[2]) - Math.max(box[0], mid[0])) * Math.max(0, Math.min(box[3], mid[3]) - Math.max(box[1], mid[1])) / ((mid[2] - mid[0]) * (mid[3] - mid[1]));
        check(cover < 0.2, 'keeps off the middle of the screen', Math.round(cover * 100) + '% of the middle');
        const sizes = await b.eval(`[...document.querySelectorAll('#bcReplay button')].map(x => { const r = x.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })`);
        console.log('  buttons', JSON.stringify(sizes));
        if (phone) check(sizes.every(([bw, bh]) => bw >= 36 && bh >= 32), 'buttons big enough for a thumb');
        // Drawn: the yellow frame round the window
        const yellow = await b.eval(`(() => { const [x, y, w] = __race.replayRect(), c = document.querySelector('canvas#track'), d = c.width / c.clientWidth;
            const p = c.getContext('2d').getImageData(Math.round((x + w / 2) * d), Math.round(y * d), 1, 1).data; return p[0] > 200 && p[1] > 160 && p[2] < 90; })()`);
        check(yellow, 'replay window drawn on the picture');
        await b.shot(`${OUT}/${tag}-1-replay.png`);
        // It plays: the clip time moves on
        const a1 = (await b.eval(ST)).t; await sleep(800); const a2 = (await b.eval(ST)).t;
        check(a2 > a1 + 400 || (await b.eval(ST)).play > 0, 'it plays', `${Math.round(a1)} → ${Math.round(a2)} ms`);
        // By itself: a second time, in slow motion
        // (a bigger incident can take over once the first play's done: then it's that one's turn)
        for (let k = 0; k < 4; k++) {
            const title = (await b.eval(ST)).title;
            await b.until(`(${ST} || {}).play >= 1 || (${ST} || {}).title !== ${JSON.stringify(title)}`, 15000).catch(() => {});
            st = await b.eval(ST);
            if (!st || st.play >= 1) break;
            console.log('  (taken over by: ' + st.tag + ': ' + st.title + ')');
        }
        check(st && st.play === 1 && st.speed === 0.5 && (await b.eval(`document.getElementById('bcrSlowSpeed').textContent`)) === '½×', 'plays again by itself, in slow motion (and the button says so)', JSON.stringify(st && { play: st.play, speed: st.speed }));
        await sleep(1200);
        await b.shot(`${OUT}/${tag}-2-slowmo.png`);
        // Slow motion button: ½× → ¼×, and it really plays at a quarter
        await press('#bcrSlow');
        st = await b.eval(ST);
        check(st.speed === 0.25 && (await b.eval(`document.getElementById('bcrSlowSpeed').textContent`)) === '¼×', 'slow-mo button: a quarter speed', st.speed);
        const q1 = (await b.eval(ST)); await sleep(1000); const q2 = (await b.eval(ST));
        if (!q2.ended && q2.t < q2.len) check(Math.abs((q2.t - q1.t) - 250) < 120, 'plays at a quarter speed', `${Math.round(q2.t - q1.t)} ms of race in 1 s`);
        await press('#bcrSlow');
        check((await b.eval(ST)).speed === 1, 'slow-mo button again: back to full speed');
        // Watch it again
        await sleep(600);
        await press('#bcrAgain');
        st = await b.eval(ST);
        check(st && st.t < 400 && !st.ended, 'again: from the top', Math.round(st.t) + ' ms in');
        // to the end: it holds, the again button asks for a tap
        await b.until(`(${ST} || {}).ended`, 20000).catch(() => {});
        check(!!(await b.eval(`(${ST} || {}).ended && document.getElementById('bcrAgain').classList.contains('pulse')`)), 'played out: waits, again button highlighted');
        await press('#bcrAgain');
        check(!(await b.eval(ST)).ended, 'again after the end plays it again');
        // The clean feed: the picture stays, the buttons go
        if (phone) {
            if (await b.eval(`document.body.classList.contains('bc-idle')`)) { await b.tap([w * 0.45, h * 0.5]); await sleep(300); }
            await b.tap([w * 0.45, h * 0.5]);
            await sleep(400);
            const clean = await b.eval(`({ off: document.body.classList.contains('gfx-off'), panel: ${rectOf('#bcReplay')}, open: !!${ST} })`);
            check(clean.off && !clean.panel && clean.open, 'clean feed: replay buttons hidden, replay still playing');
            await b.shot(`${OUT}/${tag}-3-clean.png`);
            await b.tap([w * 0.45, h * 0.5]);
            await sleep(400);
            check(!!(await b.eval(rectOf('#bcReplay'))), 'graphics back: the buttons are back');
        }
        // Frame rate with a replay up (a rough check that it doesn't tank it)
        const f1 = await b.eval(fps);
        // Close
        await press('#bcrClose');
        await sleep(200);
        const gone = await b.eval(`({ st: ${ST}, panel: ${rectOf('#bcReplay')}, cls: document.body.classList.contains('bc-replaying') })`);
        check(!gone.st && !gone.panel && !gone.cls, 'close: the replay goes');
        const f0 = await b.eval(fps);
        console.log(`  frame rate: ${f0} fps without, ${f1} fps with a replay up`);
        check(f1 >= f0 * 0.75, 'replay costs little frame rate');
        await b.shot(`${OUT}/${tag}-4-closed.png`);
        if (b.errors.length) { check(false, 'no JS errors', b.errors.join(' | ')); b.errors.length = 0; }
    }
    b.close();
    console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
    process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
