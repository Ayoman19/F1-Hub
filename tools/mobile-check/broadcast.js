// The season flow on an emulated phone: start a season, launch a live Grand Prix, check the broadcast's graphics
// fit the screen without covering each other, work the camera bar by touch, pause, skip to the flag, save the
// result and see it land back in the season. Screenshots of each step go to OUTDIR.
//   node broadcast.js OUTDIR [--base http://localhost:8080] [--sizes 390x844,844x390]
const { launch, sleep } = require('./cdp');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args.splice(i, 2)[1] : def; };
const BASE = opt('base', 'http://localhost:8080');
const SIZES = opt('sizes', '390x844,844x390').split(',').map(s => s.split('x').map(Number));
const OUT = args[0] || 'broadcast-shots';

let failures = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? '  ✓' : '  ✗'} ${what}${detail ? '  ' + detail : ''}`); if (!ok) failures++; };

// In the page: the broadcast's overlays (and the picture-in-picture race.js draws on the canvas) as rectangles;
// anything off screen, and any two that overlap
const LAYOUT = `(() => {
    const vw = innerWidth, vh = innerHeight, boxes = [];
    for (const [name, sel] of [['banner', '.bc-head'], ['focus', '.bc-focus'], ['tower', '#tower'], ['bar', '.bc-bar'], ['map', '#minimap'],
                               ['feed', '#bcFeed'], ['lower', '#bcLower'], ['standings', '#bcStand']]) {
        const el = document.querySelector(sel), r = el && el.getBoundingClientRect(), s = el && getComputedStyle(el);
        if (!el || !r.width || !r.height || s.display === 'none' || s.visibility === 'hidden' || el.closest('[hidden]')) continue;
        boxes.push({ name, l: r.left, t: r.top, r: r.right, b: r.bottom });
    }
    if (__race.state.pip && !document.body.classList.contains('gfx-off')) {      // race.js drawPip
        const [x, y, w, h] = __race.pipRect();
        boxes.push({ name: 'pip', l: x, t: y, r: x + w, b: y + h });
    }
    const off = boxes.filter(q => q.l < -1 || q.t < -1 || q.r > vw + 1 || q.b > vh + 1).map(q => q.name + ' ' + [q.l, q.t, q.r, q.b].map(Math.round));
    const hits = [];
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], c = boxes[j], ox = Math.min(a.r, c.r) - Math.max(a.l, c.l), oy = Math.min(a.b, c.b) - Math.max(a.t, c.t);
        if (ox > 2 && oy > 2) hits.push(a.name + '×' + c.name);
    }
    return { off, hits, shown: boxes.map(q => q.name) };
})()`;

(async () => {
    const b = await launch();
    for (const [w, h] of SIZES) {
        const tag = `${w}x${h}`;
        console.log(`\n=== phone ${tag}`);
        await b.phone(w, h);
        await b.go(BASE + '/season', `!!document.querySelector('#quickBtn, #liveRaceBtn')`);
        await b.eval(`localStorage.removeItem('f1hub_season_v1'); location.reload(); 1`);
        await b.until(`!!document.querySelector('#quickBtn')`);
        await b.shot(`${OUT}/${tag}-1-season.png`);
        await b.tap('#quickBtn');
        await b.until(`!!document.querySelector('#liveRaceBtn')`);
        await b.eval(`scrollTo(0, 0)`);
        await sleep(400);
        const scroll = await b.eval(`document.documentElement.scrollWidth`);
        check(scroll <= w, 'season dashboard fits the width', `scrollWidth ${scroll}`);
        await b.shot(`${OUT}/${tag}-2-dashboard.png`);
        const live = await b.eval(`(() => { const r = document.getElementById('liveRaceBtn').getBoundingClientRect(); return [r.width, r.height]; })()`);
        check(live[0] >= 44 && live[1] >= 44, 'Watch live button is a good size', live.map(Math.round).join('x'));
        await b.eval(`(() => { const s = document.getElementById('liveLaps'); s.value = '5'; s.dispatchEvent(new Event('change')); })()`);
        await b.tap('#liveRaceBtn');
        await b.until(`!!(window.__race && __race.state.driving && document.body.classList.contains('broadcast'))`, 20000);
        check(await b.eval(`getComputedStyle(document.querySelector('.navbar')).display === 'none'`), 'full screen broadcast (site nav hidden)');
        // the camera bar slides away when left alone: a tap anywhere brings it back (and does nothing else)
        const wake = async () => { if (await b.eval(`document.body.classList.contains('bc-idle')`)) { await b.tap([w / 2, h / 2]); await sleep(400); } };
        await sleep(9000);
        check(await b.eval(`document.body.classList.contains('bc-idle')`), 'left alone, the camera bar slides away');
        await wake();
        check(!(await b.eval(`document.body.classList.contains('gfx-off')`)), 'the tap that brings it back keeps the graphics');
        let L = await b.eval(LAYOUT);
        check(!L.off.length, 'graphics on screen', L.off.join(', '));
        check(!L.hits.length, 'graphics not covering each other', L.hits.join(', ') + '  [' + L.shown.join(' ') + ']');
        await b.shot(`${OUT}/${tag}-3-start.png`);
        // Onboard with the third car on the chip bar, then back to the TV feed
        await b.tap('#bcChips [data-follow="2"]');
        await sleep(300);
        check(await b.eval(`document.querySelector('#bcChips [data-follow="2"]').classList.contains('on') && !document.getElementById('bcTv').classList.contains('on')`), 'tap a driver: onboard camera',
            await b.eval(`[...document.querySelectorAll('#bcChips [data-follow], #bcTv')].map(c => (c.dataset.follow || 'tv') + (c.classList.contains('on') ? '*' : '')).join(' ') + ' idle=' + document.body.classList.contains('bc-idle') + ' ' + (document.querySelector('.bc-focus')?.textContent || '')`));
        await sleep(1500);
        await b.shot(`${OUT}/${tag}-4-onboard.png`);
        await wake();
        await b.tap('#bcTv');
        check(await b.eval(`document.getElementById('bcTv').classList.contains('on')`), 'TV button: back to the director');
        // Championship standings panel
        await b.tap('#bcStandBtn');
        await sleep(300);
        check(await b.eval(`!document.getElementById('bcStand').hidden`), 'standings panel opens');
        L = await b.eval(LAYOUT);
        check(!L.off.length, 'standings panel on screen', L.off.join(', '));
        await b.shot(`${OUT}/${tag}-5-standings.png`);
        await b.tap('#bcStandBtn');
        // Speed, then mid-race layout
        await b.tap('[data-speed="2"]');
        check(await b.eval(`__race.state.bcSpeed === 2`), '2x speed');
        await b.tap('[data-speed="1"]');
        await b.eval(`__race.fastForward(45)`);
        await sleep(2500);
        await wake();
        L = await b.eval(LAYOUT);
        check(!L.off.length && !L.hits.length, 'mid-race graphics fit', [...L.off, ...L.hits].join(', ') + '  [' + L.shown.join(' ') + ']');
        await b.shot(`${OUT}/${tag}-6-midrace.png`);
        // Pause (no Esc key on a phone), resume, pause again and skip to the flag
        check(await b.eval(`!document.getElementById('bcPauseBtn').hidden`), 'pause button on the camera bar');
        await b.tap('#bcPauseBtn');
        check(await b.eval(`!document.getElementById('bcPause').hidden && !__race.state.driving`), 'pause');
        await b.shot(`${OUT}/${tag}-7-paused.png`);
        await b.tap('#bcResume');
        check(await b.eval(`document.getElementById('bcPause').hidden && __race.state.driving`), 'resume');
        await b.tap('#bcPauseBtn');
        await b.tap('#bcSkip');
        await b.until(`!document.getElementById('bcFinish').hidden`, 90000);
        await sleep(600);
        await b.shot(`${OUT}/${tag}-8-flag.png`);
        const fin = await b.eval(`(() => { const c = document.querySelector('#bcFinish .race-menu-card').getBoundingClientRect(), s = document.getElementById('bcSave').getBoundingClientRect();
            return { fits: c.top >= 0 && c.bottom <= innerHeight + 1 && c.right <= innerWidth + 1, save: s.height >= 44 && s.bottom <= innerHeight }; })()`);
        check(fin.fits && fin.save, 'podium card fits, Save button reachable');
        await b.tap('#bcSave');
        await b.until(`location.pathname === '/season' && !!document.querySelector('.race-row.done')`, 20000);
        await sleep(500);
        check(await b.eval(`document.querySelectorAll('.race-row.done').length === 1`), 'result saved to the season');
        await b.shot(`${OUT}/${tag}-9-saved.png`);
        if (b.errors.length) { check(false, 'no JS errors', b.errors.join(' | ')); b.errors.length = 0; }
    }
    b.close();
    console.log(failures ? `\n${failures} check(s) failed` : '\nall broadcast checks passed');
    process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
