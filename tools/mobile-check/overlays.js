// How much of the race the overlays leave visible on a phone: opens a live Grand Prix broadcast and a race in the
// racer, mid-race, and measures how much of the screen's middle the HUD and TV graphics cover (the centre box is
// the middle 50% x 40%). Screenshots of each go to OUTDIR.
//   node overlays.js OUTDIR [--base http://localhost:8080] [--sizes 390x844,844x390,360x740,740x360]
const { launch, sleep } = require('./cdp');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args.splice(i, 2)[1] : def; };
const BASE = opt('base', 'http://localhost:8080');
const SIZES = opt('sizes', '390x844,844x390,360x740,740x360').split(',').map(s => s.split('x').map(Number));
const OUT = args[0] || 'overlay-shots';

let failures = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? '  ✓' : '  ✗'} ${what}${detail ? '  ' + detail : ''}`); if (!ok) failures++; };

// Visible overlays (DOM, plus the picture-in-picture race.js paints on the canvas), what share of the screen they
// take, and how much of the centre box they cover
const COVER = `(() => {
    const vw = innerWidth, vh = innerHeight, boxes = [];
    const sels = ['.hud-top-left', '.hud-top-centre', '.hud-top-right', '.hud-bottom-left', '#tower', '#minimap', '.bc-head', '.bc-focus',
        '#bcLower', '#bcFeed', '.bc-bar', '#callout', '.flag-banner', '.watch-bar', '.tc-zone', '.tc-actions', '#bcTip'];
    for (const sel of sels) for (const el of document.querySelectorAll(sel)) {
        const r = el.getBoundingClientRect(), s = getComputedStyle(el);
        if (!r.width || !r.height || s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05 || el.closest('[hidden]')) continue;
        boxes.push({ name: sel, l: Math.max(0, r.left), t: Math.max(0, r.top), r: Math.min(vw, r.right), b: Math.min(vh, r.bottom) });
    }
    const pip = window.__race && __race.state.pip && !document.body.classList.contains('gfx-off') && __race.pipRect();
    if (pip) boxes.push({ name: 'pip', l: pip[0], t: pip[1], r: pip[0] + pip[2], b: pip[1] + pip[3] });
    // pixel grid
    const step = 4, cx0 = vw * 0.25, cx1 = vw * 0.75, cy0 = vh * 0.3, cy1 = vh * 0.7;
    let all = 0, cov = 0, call = 0, ccov = 0;
    for (let y = 0; y < vh; y += step) for (let x = 0; x < vw; x += step) {
        const hit = boxes.some(q => x >= q.l && x < q.r && y >= q.t && y < q.b), mid = x >= cx0 && x < cx1 && y >= cy0 && y < cy1;
        all++; if (hit) cov++;
        if (mid) { call++; if (hit) ccov++; }
    }
    const inMid = boxes.filter(q => Math.min(q.r, cx1) - Math.max(q.l, cx0) > 2 && Math.min(q.b, cy1) - Math.max(q.t, cy0) > 2).map(q => q.name);
    return { screen: Math.round(cov / all * 100), centre: Math.round(ccov / call * 100), inMid, shown: boxes.map(q => q.name) };
})()`;

(async () => {
    const b = await launch();
    for (const [w, h] of SIZES) {
        const tag = `${w}x${h}`;
        console.log(`\n=== phone ${tag}`);
        await b.phone(w, h);
        // ---- The live broadcast
        await b.go(BASE + '/season', `!!document.querySelector('#quickBtn, #liveRaceBtn')`);
        await b.eval(`localStorage.removeItem('f1hub_season_v1'); location.reload(); 1`);
        await b.until(`!!document.querySelector('#quickBtn')`);
        await b.tap('#quickBtn');
        await b.until(`!!document.querySelector('#liveRaceBtn')`);
        await b.eval(`(() => { const s = document.getElementById('liveLaps'); s.value = '5'; s.dispatchEvent(new Event('change')); })()`);
        await b.eval(`document.getElementById('liveRaceBtn').scrollIntoView({ block: 'center' })`);
        await sleep(200);
        await b.tap(await b.centre('#liveRaceBtn'));
        await b.until(`!!(window.__race && __race.state.driving && document.body.classList.contains('broadcast'))`, 20000);
        await sleep(6000);
        let c = await b.eval(COVER);
        console.log(`  broadcast start: overlays cover ${c.screen}% of the screen, ${c.centre}% of the centre  [${c.inMid.join(' ')}]`);
        await b.shot(`${OUT}/${tag}-bc-1-start.png`);
        await b.eval(`__race.fastForward(40)`);
        await sleep(2500);
        c = await b.eval(COVER);
        console.log(`  broadcast mid-race: ${c.screen}% / centre ${c.centre}%  [${c.inMid.join(' ')}]`);
        check(c.centre <= 12, 'broadcast: the middle of the screen is clear', c.centre + '%');
        await b.shot(`${OUT}/${tag}-bc-2-mid.png`);
        // The tower lists the top three and the car on camera; a tap on it lists the whole field, another folds it
        const rows = () => b.eval(`[...document.querySelectorAll('#towerList li')].filter(li => li.offsetHeight).length`);
        const short = await rows();
        await b.tap('#tower .tower-head');
        const long = await rows();
        await b.shot(`${OUT}/${tag}-bc-3-tower.png`);
        await b.tap('#tower .tower-head');
        // (folded: the top three and the car on camera, so 3 or 4 rows depending on where the camera is just then)
        const folded = await rows();
        check(short <= 5 && long >= 20 && folded <= 5, 'tower: short, tap for the full field, tap to fold', `${short} → ${long} → ${folded} rows`);
        // A tap on the picture hides the graphics; another brings them back
        await b.tap([w / 2, h / 2]);
        await sleep(500);
        c = await b.eval(COVER);
        console.log(`  graphics hidden: ${c.screen}% / centre ${c.centre}%  [${c.shown.join(' ')}]`);
        check(await b.eval(`__race.state.pip && document.body.classList.contains('gfx-off')`) && c.screen <= 8, 'tap the track: clean feed', c.screen + '%');
        await b.shot(`${OUT}/${tag}-bc-4-clean.png`);
        await b.tap([w / 2, h / 2]);
        await sleep(500);
        c = await b.eval(COVER);
        check(!(await b.eval(`document.body.classList.contains('gfx-off')`)) && c.shown.includes('#tower'), 'tap again: graphics back');
        // ---- A race in the racer
        await b.go(BASE + '/race.html?track=monza', `!!(window.__race && __race.state.track && document.querySelector('.track-option'))`);
        await b.tap('[data-mode="race"]');
        await b.eval(`(() => { const s = document.getElementById('lapsSel'); s.value = '5'; s.dispatchEvent(new Event('change')); const o = document.getElementById('orderSel'); o.value = 'shuffle'; o.dispatchEvent(new Event('change')); })()`);
        await b.tap('#driveBtn');
        await b.until(`__race.state.phase === 'running'`, 20000);
        await sleep(2500);
        c = await b.eval(COVER);
        console.log(`  race: ${c.screen}% / centre ${c.centre}%  [${c.inMid.join(' ')}]`);
        check(c.centre <= 12, 'race: the middle of the screen is clear', c.centre + '%');
        await b.shot(`${OUT}/${tag}-race.png`);
        if (b.errors.length) { check(false, 'no JS errors', b.errors.join(' | ')); b.errors.length = 0; }
    }
    b.close();
    console.log(failures ? `\n${failures} check(s) failed` : '\nall overlay checks passed');
    process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
