// The broadcast's picture in picture and its standings graphic, on an iPhone (no Fullscreen API) and on desktop:
// how big the PiP is and how far it's zoomed in (screenshots of it alone, to judge whether the cars read), that a tap
// for the clean feed hides the graphics but keeps the PiP, and how often the standings come up by themselves (the
// page's clock is wound forward to see it without waiting minutes).
//   node pip.js OUTDIR [--base http://localhost:8080] [--sizes 844x390,932x430,390x844] [--desktop 1440x900]
const { launch, sleep } = require('./cdp');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args.splice(i, 2)[1] : def; };
const BASE = opt('base', 'http://localhost:8080');
const SIZES = opt('sizes', '844x390,932x430,390x844').split(',').filter(Boolean).map(s => s.split('x').map(Number));
const DESK = opt('desktop', '1440x900').split(',').filter(Boolean).map(s => s.split('x').map(Number));
const OUT = args[0] || 'pip-shots';

let failures = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? '  ✓' : '  ✗'} ${what}${detail ? '  ' + detail : ''}`); if (!ok) failures++; };

// The PiP's frame is a white rounded border: sample the canvas along its top edge
const BORDER = `(() => {
    const p = __race.state.pip; if (!p) return null;
    const [x, y, w] = __race.pipRect(), c = document.querySelector('canvas'), d = c.width / c.clientWidth;
    const px = c.getContext('2d').getImageData(Math.round((x + w / 2) * d), Math.floor(y * d), 1, 1).data;
    return px[0] > 200 && px[1] > 200 && px[2] > 200;
})()`;
const INFO = `({ rect: __race.pipRect().map(Math.round), z: __race.state.pip && +__race.state.pip.z.toFixed(2), label: __race.state.pip && __race.state.pip.label })`;
const STAND = `!document.getElementById('bcStand').hidden`;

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

async function pipShot(b, file) {
    const [x, y, w, h] = await b.eval(`(() => { const r = document.querySelector('canvas').getBoundingClientRect(), [x, y, w, h] = __race.pipRect(); return [x + r.left, y + r.top, w, h]; })()`);
    const fs = require('fs');
    const s = await b.send('Page.captureScreenshot', { format: 'png', clip: { x: x - 4, y: y - 4, width: w + 8, height: h + 8, scale: 1 } });
    fs.writeFileSync(file, Buffer.from(s.result.data, 'base64'));
}

(async () => {
    const b = await launch();
    // iPhone Safari: no Fullscreen API. And a clock the test can wind forward (window.__wind ms)
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false });
        { const pn = performance.now.bind(performance); window.__wind = 0; performance.now = () => pn() + window.__wind; }` });
    require('fs').mkdirSync(OUT, { recursive: true });
    const runs = [...SIZES.map(s => ['phone', s]), ...DESK.map(s => ['desktop', s])];
    for (const [kind, [w, h]] of runs) {
        const tag = `${kind}-${w}x${h}`;
        console.log(`\n=== ${tag}`);
        await (kind === 'phone' ? b.phone(w, h) : b.desktop(w, h));
        await startRace(b);
        await b.eval(`__race.fastForward(25)`);
        await b.until(`!!__race.state.pip`, 30000);
        await sleep(2500);
        const info = await b.eval(INFO);
        console.log('  pip', JSON.stringify(info));
        check(await b.eval(BORDER), 'PiP drawn');
        await b.shot(`${OUT}/${tag}-1-screen.png`);
        await pipShot(b, `${OUT}/${tag}-2-pip.png`);
        // The standings: not up in the race's first minute, then by themselves after a few minutes, briefly
        check(!(await b.eval(STAND)), 'standings not up by themselves early on');
        if (kind === 'phone') {
            // A tap on the track (after waking the camera bar if it slid away): the clean feed, PiP still there
            if (await b.eval(`document.body.classList.contains('bc-idle')`)) { await b.tap([w / 2, h / 2]); await sleep(400); }
            await b.tap([w / 2, h * 0.55]);
            await sleep(500);
            check(await b.eval(`document.body.classList.contains('gfx-off')`), 'tap: graphics hidden');
            await b.until(`!!__race.state.pip`, 20000).catch(() => {});
            await sleep(300);
            check(await b.eval(BORDER), 'graphics hidden: the PiP stays');
            await b.shot(`${OUT}/${tag}-3-clean.png`);
            await b.tap([w / 2, h * 0.55]);
            await sleep(400);
            check(!(await b.eval(`document.body.classList.contains('gfx-off')`)), 'tap again: graphics back');
        }
        let opens = [];
        for (let t = 0; t <= 600; t += 2) {               // ten minutes of the page's clock, two seconds at a time
            await b.eval(`window.__wind += 2000`);
            await sleep(560);                            // (the standings are looked at twice a second)
            const up = await b.eval(STAND);
            if (up && (!opens.length || opens[opens.length - 1].end != null)) opens.push({ at: t });
            if (!up && opens.length && opens[opens.length - 1].end == null) opens[opens.length - 1].end = t;
            if (await b.eval(`!__race.state.driving`)) break;
        }
        console.log('  standings by themselves (s of wound clock):', JSON.stringify(opens));
        check(opens.length >= 1 && opens.length <= 3, 'standings come up now and then, not often', opens.length + ' in 10 min');
        check(opens.every(o => o.end == null || o.end - o.at <= 12), 'each one briefly');
        if (b.errors.length) { check(false, 'no JS errors', b.errors.join(' | ')); b.errors.length = 0; }
    }
    b.close();
    console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
    process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
