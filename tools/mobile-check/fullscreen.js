// Turning a phone sideways makes the racer full screen; upright again puts it back. Checks, on an emulated phone:
// turning only arms it (a page may only go full screen from a tap), the next tap on the game does it, upright
// leaves it, leaving it by hand while sideways is respected (no loop) until the next turn; on a browser without
// the Fullscreen API (iPhone Safari) the page fills the viewport itself; a desktop window never does any of it.
// Screenshots of each step go to OUTDIR.
//   node fullscreen.js OUTDIR [--base http://localhost:8080]
const { launch, sleep } = require('./cdp');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args.splice(i, 2)[1] : def; };
const BASE = opt('base', 'http://localhost:8080');
const OUT = args[0] || 'fullscreen-shots';

let failures = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? '  ✓' : '  ✗'} ${what}${detail ? '  ' + detail : ''}`); if (!ok) failures++; };
const FS = `!!document.fullscreenElement`;
// The full screen hint ("tap for full screen", or on iPhone "Add to Home Screen"): its text if it shows, else ''
const HINT = `(() => { const h = document.getElementById('fsHint'); return h && !h.hidden && getComputedStyle(h).display !== 'none' ? h.textContent : ''; })()`;
// The game's canvas against the viewport: does it fill the screen?
const FILL = `(() => { const r = document.getElementById('track').getBoundingClientRect();
    return { fills: Math.abs(r.left) < 1 && Math.abs(r.top) < 1 && Math.abs(r.width - innerWidth) < 1 && Math.abs(r.height - innerHeight) < 1,
             nav: getComputedStyle(document.querySelector('.navbar')).display, fake: document.body.classList.contains('fake-full'), box: [r.width, r.height].map(Math.round) }; })()`;

(async () => {
    let b = await launch();
    const P = [390, 844], L = [844, 390];
    const turn = async ([w, h]) => { await b.phone(w, h); await b.send('Page.bringToFront'); await sleep(600); };   // (Chrome only lets a focused page go full screen)
    // Start a session without a tap (so the Drive button's own full screen doesn't kick in) and wait for the lights
    const drive = async () => {
        await b.go(BASE + '/race.html?track=monza', `!!(window.__race && __race.state.track && document.querySelector('.track-option'))`);
        await b.eval(`document.getElementById('driveBtn').click(); 1`);
        await b.until(`__race.state.driving && document.body.classList.contains('playing')`);
        await sleep(1200);
    };

    console.log('\n=== phone with the Fullscreen API (Android Chrome)');
    await turn(P);
    await drive();
    check(!(await b.eval(FS)), 'upright: not full screen');
    await b.shot(`${OUT}/1-portrait.png`);
    await turn(L);
    check(!(await b.eval(FS)), 'turned sideways: nothing yet (needs a tap)');
    check(/Tap for full screen/.test(await b.eval(HINT)), 'a hint says: tap for full screen');
    await b.shot(`${OUT}/2a-landscape-hint.png`);
    await b.tap([L[0] / 2, L[1] / 2]);
    await sleep(500);
    check(await b.eval(FS), 'next tap: full screen');
    check(!(await b.eval(HINT)), 'the hint goes');
    let f = await b.eval(FILL);
    check(f.fills && f.nav === 'none', 'the game fills the screen', JSON.stringify(f));
    await b.shot(`${OUT}/2-landscape-full.png`);
    await turn(P);
    await sleep(400);
    check(!(await b.eval(FS)), 'upright again: full screen ends');
    await b.shot(`${OUT}/3-portrait-again.png`);
    // Leave full screen by hand while sideways: taps don't force it back until the phone is turned again
    await turn(L);
    await b.tap([L[0] / 2, L[1] / 2]);
    await sleep(400);
    check(await b.eval(FS), 'sideways again + tap: full screen');
    await b.eval(`document.exitFullscreen().then(() => 1)`);
    await sleep(300);
    for (let k = 0; k < 3; k++) { await b.tap([L[0] / 2 + k * 20, L[1] / 2]); await sleep(200); }
    check(!(await b.eval(FS)), 'left by hand: stays out, no loop');
    await turn(P);
    await turn(L);
    await b.tap([L[0] / 2, L[1] / 2]);
    await sleep(400);
    check(await b.eval(FS), 'after a fresh turn: a tap goes full screen again');
    await turn(P);
    // In the broadcast: the tap that goes full screen doesn't also hide the graphics
    await b.go(BASE + '/season', `!!document.querySelector('#quickBtn, #liveRaceBtn')`);
    await b.eval(`localStorage.removeItem('f1hub_season_v1'); location.reload(); 1`);
    await b.until(`!!document.querySelector('#quickBtn')`);
    await b.tap('#quickBtn');
    await b.until(`!!document.querySelector('#liveRaceBtn')`);
    await b.eval(`document.getElementById('liveRaceBtn').scrollIntoView({ block: 'center' })`);
    await sleep(200);
    await b.tap(await b.centre('#liveRaceBtn'));
    await b.until(`!!(window.__race && __race.state.driving && document.body.classList.contains('broadcast'))`, 20000);
    await sleep(3000);
    await turn(L);
    await b.tap([L[0] / 2, L[1] / 2]);
    await sleep(600);
    check(await b.eval(FS) && !(await b.eval(`document.body.classList.contains('gfx-off')`)), 'broadcast: tap after turning goes full screen, graphics stay');
    await b.shot(`${OUT}/4-broadcast-landscape-full.png`);
    await turn(P);
    check(!(await b.eval(FS)), 'broadcast upright: full screen ends');
    await b.shot(`${OUT}/5-broadcast-portrait.png`);
    if (b.errors.length) { check(false, 'no JS errors', b.errors.join(' | ')); b.errors.length = 0; }
    b.close();

    console.log('\n=== phone without the Fullscreen API (iPhone Safari)');
    const s = b = await launch();
    await s.send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false });
        Element.prototype.requestFullscreen = function () { return Promise.reject(new TypeError('not supported')); };` });
    await turn(P);
    await drive();
    f = await s.eval(FILL);
    check(!f.fake, 'upright: page as normal');
    await turn(L);
    f = await s.eval(FILL);
    check(f.fake && f.fills && f.nav === 'none', 'sideways: the game fills the viewport (fake full screen)', JSON.stringify(f));
    check(await s.eval(`getComputedStyle(document.body).position === 'fixed' && scrollY === 0`), 'page pinned, no scrolling');
    check(/Add to Home Screen/.test(await s.eval(HINT)), 'iPhone: a hint says how to get real full screen (Home Screen)');
    check(await s.eval(`!!document.querySelector('link[rel=manifest]') && document.querySelector('meta[name=apple-mobile-web-app-capable]').content === 'yes' && /viewport-fit=cover/.test(document.querySelector('meta[name=viewport]').content)`), 'web app meta: Home Screen app, manifest, viewport-fit=cover');
    check(await s.eval(`fetch('/manifest.json').then(r => r.json()).then(m => m.display === 'fullscreen' && m.icons.length > 0)`), 'manifest: display fullscreen, icons');
    await s.shot(`${OUT}/6-iphone-landscape.png`);
    await turn(P);
    f = await s.eval(FILL);
    check(!f.fake && f.fills, 'upright again: back to normal', JSON.stringify(f));
    await s.shot(`${OUT}/7-iphone-portrait.png`);
    // In the menu nothing is pinned: the site's nav is there to leave by
    await s.eval(`document.querySelector('.tc-pause').click(); 1`);
    await turn(L);
    check(await s.eval(`getComputedStyle(document.querySelector('.navbar')).display !== 'none'`), 'sideways in the menu: site nav still there');
    if (s.errors.length) { check(false, 'no JS errors', s.errors.join(' | ')); s.errors.length = 0; }
    s.close();

    console.log('\n=== desktop');
    const d = await launch();
    await d.desktop(1440, 900);
    await d.go(BASE + '/race.html?track=monza', `!!(window.__race && __race.state.track && document.querySelector('.track-option'))`);
    check(!(await d.eval(`!!document.querySelector('link[rel=manifest]')`)), 'desktop: no web app manifest (nothing to install)');
    await d.click('#driveBtn');
    await d.until(`__race.state.driving`);
    await sleep(800);
    await d.click('#track');
    await sleep(400);
    check(!(await d.eval(FS)) && !(await d.eval(`document.body.classList.contains('fake-full') || document.body.classList.contains('has-touch')`)), 'desktop: never full screen, no touch layer');
    d.close();

    console.log(failures ? `\n${failures} check(s) failed` : '\nall full screen checks passed');
    process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
