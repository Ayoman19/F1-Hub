// The racer with a keyboard and mouse at desktop size, on the reference server and the working copy: the same
// key presses must do the same things (throttle, steering, brake, reset, menu, box and tyres, ending qualifying),
// no touch controls may appear, and the HUD and the broadcast graphics must sit in the same places.
//   node desktop-racer.js OUTDIR --a http://localhost:8092 --b http://localhost:8091 [--size 1440x900]
const { launch, sleep } = require('./cdp');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args.splice(i, 2)[1] : def; };
const A = opt('a', 'http://localhost:8092'), B = opt('b', 'http://localhost:8091');
const [W, H] = opt('size', '1440x900').split('x').map(Number);
const OUT = args[0] || 'desktop-racer';

const KEY = { w: ['w', 'KeyW', 87], a: ['a', 'KeyA', 65], d: ['d', 'KeyD', 68], s: ['s', 'KeyS', 83], r: ['r', 'KeyR', 82], p: ['p', 'KeyP', 80], q: ['q', 'KeyQ', 81],
    c: ['c', 'KeyC', 67], 3: ['3', 'Digit3', 51], Escape: ['Escape', 'Escape', 27] };
const RECTS = `(() => Object.fromEntries(['.navbar', '.hud-top-left', '.hud-top-centre', '.hud-top-right', '.hud-bottom-left', '.hud-help', '#tower', '#minimap',
    '.bc-head', '.bc-focus', '.bc-bar', '#bcFeed', '#touch', '.tc-actions', '#bcPauseBtn', '#bcFull', '#steerOpt'].map(s => {
    const el = document.querySelector(s); if (!el) return [s, 'hidden'];          // (new touch-only elements don't exist in the reference)
    const r = el.getBoundingClientRect(), st = getComputedStyle(el);
    return [s, st.display === 'none' || el.closest('[hidden]') ? 'hidden' : [r.left, r.top, r.right, r.bottom].map(Math.round).join(',')];
})))()`;

(async () => {
    const b = await launch();
    await b.desktop(W, H);
    const key = async (k, ms = 0) => {
        const [name, code, vk] = KEY[k];
        await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code, windowsVirtualKeyCode: vk, text: name.length === 1 ? name : undefined });
        if (ms) await sleep(ms);
        await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code, windowsVirtualKeyCode: vk });
        await sleep(120);
    };
    const holdRead = async (k, ms) => {
        const [name, code, vk] = KEY[k];
        await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code, windowsVirtualKeyCode: vk, text: name });
        await sleep(ms);
        const c = await b.eval('({ ...__race.state.player.ctrl, v: __race.state.player.v })');
        await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code, windowsVirtualKeyCode: vk });
        await sleep(120);
        return c;
    };
    const results = {};
    for (const [tag, base] of [['A', A], ['B', B]]) {
        const r = results[tag] = {};
        await b.go(base + '/race.html?track=monza', `!!(window.__race && __race.state.track && document.querySelector('.track-option'))`);
        r.menu = await b.eval(RECTS);
        await b.shot(`${OUT}/${tag}-menu.png`);
        await b.click('#driveBtn');
        await sleep(2500);
        r.hud = await b.eval(RECTS);
        r.touchClass = await b.eval(`document.body.className`);
        await b.shot(`${OUT}/${tag}-driving.png`);
        const gas = await holdRead('w', 2500);
        const left = await holdRead('a', 400);
        const right = await holdRead('d', 400);
        const brake = await holdRead('s', 300);
        r.drive = { gas: gas.throttle === 1 && gas.v > 15, left: left.steer > 0.5, right: right.steer < -0.5, brake: brake.brake === 1 };
        await key('r');
        r.reset = await b.eval(`document.getElementById('hudStatus').textContent`);
        await key('Escape');
        r.escMenu = await b.eval(`!document.getElementById('menu').hidden && !__race.state.driving`);
        await key('Escape');
        r.escBack = await b.eval(`document.getElementById('menu').hidden && __race.state.driving`);
        // Race, 8 laps: P to box, 3 for hards
        await key('Escape');
        await b.click('[data-mode="race"]');
        await b.eval(`(() => { const s = document.getElementById('lapsSel'); s.value = '8'; s.dispatchEvent(new Event('change')); const o = document.getElementById('orderSel'); o.value = 'shuffle'; o.dispatchEvent(new Event('change')); })()`);
        await b.click('#driveBtn');
        await b.until(`__race.state.phase === 'running'`, 20000);
        await key('p');
        await key('3');
        r.box = await b.eval(`[!!__race.state.player.boxPlan, __race.state.player.boxFit, document.getElementById('hudStatus').textContent]`);
        await sleep(500);
        r.raceHud = await b.eval(RECTS);
        await b.shot(`${OUT}/${tag}-race.png`);
        // Qualifying: Q ends it
        await key('Escape');
        await b.eval(`(() => { const o = document.getElementById('orderSel'); o.value = 'quali'; o.dispatchEvent(new Event('change')); })()`);
        await b.click('#driveBtn');
        await b.until(`__race.state.phase === 'quali'`, 15000);
        r.qualiStatus = await b.eval(`document.getElementById('hudStatus').textContent`);
        await key('q');
        r.quali = await b.eval(`__race.state.phase === 'qualiDone' && !document.getElementById('results').hidden`);
        // The broadcast, from a season
        await b.go(base + '/season', `!!document.querySelector('#quickBtn, #liveRaceBtn')`);
        await b.eval(`localStorage.removeItem('f1hub_season_v1'); location.reload(); 1`);
        await b.until(`!!document.querySelector('#quickBtn')`);
        await b.click('#quickBtn');
        await b.until(`!!document.querySelector('#liveRaceBtn')`);
        await b.click('#liveRaceBtn');
        await b.until(`!!(window.__race && __race.state.driving && document.body.classList.contains('broadcast'))`, 20000);
        await sleep(6000);
        r.broadcast = await b.eval(RECTS);
        // (the banner's width and the feed's height follow the live text; the rules that place them must match exactly)
        r.bcStyles = await b.eval(`(() => Object.fromEntries(['.bc-head', '.bc-focus', '.bc-bar', '#bcFeed', '#bcLower', '#bcStand', '#tower', '#minimap', '.bc-chips', '#bcTv'].map(s => {
            const st = getComputedStyle(document.querySelector(s));
            return [s, ['position', 'top', 'left', 'right', 'bottom', 'width', 'max-width', 'max-height', 'transform', 'padding', 'gap', 'font-size', 'z-index', 'background-color', 'flex-wrap', 'display'].map(p => st.getPropertyValue(p)).join('|')];
        })))()`);
        r.pipW = await b.eval(`innerWidth`);
        await b.shot(`${OUT}/${tag}-broadcast.png`);
        await key('Escape');
        r.bcPause = await b.eval(`!document.getElementById('bcPause').hidden`);
        r.errors = b.errors.splice(0);
    }
    let bad = 0;
    const same = (what, x, y) => { const ok = JSON.stringify(x) === JSON.stringify(y); if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${what}${ok ? '' : '\n    A: ' + JSON.stringify(x) + '\n    B: ' + JSON.stringify(y)}`); };
    const { A: ra, B: rb } = results;
    same('menu layout', ra.menu, rb.menu);
    same('driving HUD layout', ra.hud, rb.hud);
    same('body classes while driving', ra.touchClass, rb.touchClass);
    same('W / A / D / S drive the car', ra.drive, rb.drive);
    console.log('   ', JSON.stringify(rb.drive));
    same('R resets', ra.reset, rb.reset);
    same('Esc opens the menu, Esc again resumes', [ra.escMenu, ra.escBack], [rb.escMenu, rb.escBack]);
    same('P boxes, 3 picks hards', ra.box, rb.box);
    same('race HUD layout', ra.raceHud, rb.raceHud);
    same('qualifying hint', ra.qualiStatus, rb.qualiStatus);
    same('Q ends qualifying', ra.quali, rb.quali);
    const steady = o => Object.fromEntries(Object.entries(o).filter(([k]) => !['.bc-head', '#bcFeed'].includes(k)));
    same('broadcast graphics layout (content-independent boxes)', steady(ra.broadcast), steady(rb.broadcast));
    same('broadcast graphics CSS (banner, feed, bar, tower, map...)', ra.bcStyles, rb.bcStyles);
    same('Esc pauses the broadcast', ra.bcPause, rb.bcPause);
    same('JS errors', ra.errors, rb.errors);
    b.close();
    process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
