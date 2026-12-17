// The owner's view: a live Grand Prix broadcast on an iPhone (Safari: no Fullscreen API), with a lower third and
// commentary on screen, the moment his screenshot (owner-shots/iphone-landscape-overlays.jpg) caught. Screenshots
// at each size go to OUTDIR, with how much of the screen, and of its middle, the graphics cover.
//   node iphone-shots.js OUTDIR [--base http://localhost:8080] [--sizes 844x390,932x430,680x320,390x844]
// (680x320 is about what an iPhone in landscape leaves the page with Safari's bars showing.)
const { launch, sleep } = require('./cdp');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args.splice(i, 2)[1] : def; };
const BASE = opt('base', 'http://localhost:8080');
const SIZES = opt('sizes', '844x390,932x430,680x320,390x844').split(',').map(s => s.split('x').map(Number));
const OUT = args[0] || 'iphone-shots';

let failures = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? '  ✓' : '  ✗'} ${what}${detail ? '  ' + detail : ''}`); if (!ok) failures++; };

const COVER = `(() => {
    const vw = innerWidth, vh = innerHeight, boxes = [];
    const sels = ['#tower', '#minimap', '.bc-head', '.bc-focus', '#bcLower', '#bcFeed', '.bc-bar', '.flag-banner', '#bcTip'];
    for (const sel of sels) for (const el of document.querySelectorAll(sel)) {
        const r = el.getBoundingClientRect(), s = getComputedStyle(el);
        if (!r.width || !r.height || s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05 || el.closest('[hidden]')) continue;
        boxes.push({ name: sel, l: Math.max(0, r.left), t: Math.max(0, r.top), r: Math.min(vw, r.right), b: Math.min(vh, r.bottom) });
    }
    const pip = window.__race && __race.state.pip && !document.body.classList.contains('gfx-off') && __race.pipRect();
    if (pip) boxes.push({ name: 'pip', l: pip[0], t: pip[1], r: pip[0] + pip[2], b: pip[1] + pip[3] });
    const step = 4, cx0 = vw * 0.25, cx1 = vw * 0.75, cy0 = vh * 0.25, cy1 = vh * 0.75;
    let all = 0, cov = 0, call = 0, ccov = 0;
    for (let y = 0; y < vh; y += step) for (let x = 0; x < vw; x += step) {
        const hit = boxes.some(q => x >= q.l && x < q.r && y >= q.t && y < q.b), mid = x >= cx0 && x < cx1 && y >= cy0 && y < cy1;
        all++; if (hit) cov++;
        if (mid) { call++; if (hit) ccov++; }
    }
    const box = sel => { const el = document.querySelector(sel); if (!el || el.closest('[hidden]') || getComputedStyle(el).display === 'none') return null;
        const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); };
    const feedText = document.querySelector('#bcFeed .bcf')?.textContent || '';
    const feed = [...document.querySelectorAll('#bcFeed .bcf')].filter(e => e.offsetHeight && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > 0.05).length;
    const g = document.querySelector('.game, #game, canvas')?.getBoundingClientRect();
    return { screen: Math.round(cov / all * 100), centre: Math.round(ccov / call * 100), feedText, lower: box('#bcLower'), feedBox: box('#bcFeed'), feed,
        tower: box('#tower'), rows: [...document.querySelectorAll('#towerList li')].filter(li => li.offsetHeight).length,
        fake: document.body.classList.contains('fake-full'), nav: getComputedStyle(document.querySelector('.navbar')).display,
        game: g && [g.width, g.height].map(Math.round), vw, vh, scrollY };
})()`;

(async () => {
    const b = await launch();
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false });` });
    for (const [w, h] of SIZES) {
        const tag = `${w}x${h}`;
        console.log(`\n=== iPhone ${tag}`);
        await b.phone(w, h);
        await b.go(BASE + '/season', `!!document.querySelector('#quickBtn, #liveRaceBtn')`);
        await b.eval(`localStorage.removeItem('f1hub_season_v1'); location.reload(); 1`);
        await b.until(`!!document.querySelector('#quickBtn')`);
        await b.tap('#quickBtn');
        await b.until(`!!document.querySelector('#liveRaceBtn')`);
        await b.eval(`(() => { const s = document.getElementById('liveLaps'); s.value = '10'; s.dispatchEvent(new Event('change')); })()`);
        await b.eval(`document.getElementById('liveRaceBtn').scrollIntoView({ block: 'center' })`);
        await sleep(200);
        await b.tap(await b.centre('#liveRaceBtn'));
        await b.until(`!!(window.__race && __race.state.driving && document.body.classList.contains('broadcast'))`, 20000);
        await sleep(2500);
        let c = await b.eval(COVER);
        console.log('  start', JSON.stringify(c));
        await b.shot(`${OUT}/${tag}-1-start.png`);
        // the moment in the owner's screenshot: a lower third up, commentary running
        await b.eval(`__race.fastForward(20)`);
        try { await b.until(`!document.getElementById('bcLower').hidden && document.querySelectorAll('#bcFeed .bcf').length >= 2`, 20000); } catch {}
        await sleep(500);
        c = await b.eval(COVER);
        console.log('  lower third', JSON.stringify(c));
        await b.shot(`${OUT}/${tag}-2-lower.png`);
        const land = w > h;
        if (c.lower) check(land ? c.lower[0] > w * 0.6 : c.lower[1] < h * 0.3 || c.lower[1] + c.lower[3] > h * 0.75, 'lower third: small, off to the edge', JSON.stringify(c.lower));
        check(c.feed <= 1, 'commentary: one line at most', c.feed);
        if (c.feedBox) check(land ? c.feedBox[0] + c.feedBox[2] < w * 0.4 && c.feedBox[1] > h * 0.6 : c.feedBox[1] > h * 0.7, 'commentary: docked to the side', JSON.stringify(c.feedBox));
        check(c.centre <= 5, 'the middle of the screen is clear', c.centre + '%');
        check(c.rows <= 4, 'tower: short', c.rows + ' rows');
        const before = c.feedText;
        await sleep(6000);
        c = await b.eval(COVER);
        console.log('  later', JSON.stringify(c));
        check(c.feed === 0 || c.feedText !== before, 'commentary: the line fades (or a newer one replaces it)');
        await b.shot(`${OUT}/${tag}-3-later.png`);
        check(await b.eval(`document.body.classList.contains('bc-idle')`), 'left alone: the camera bar slides away');
        if (land) check(c.fake && c.nav === 'none' && c.game && c.game[0] >= w - 1 && c.game[1] >= h - 1, 'sideways: fills the viewport', JSON.stringify(c.game));
        if (b.errors.length) { check(false, 'no JS errors', b.errors.join(' | ')); b.errors.length = 0; }
    }
    b.close();
    console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
    process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
