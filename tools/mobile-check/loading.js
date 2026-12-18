// The race's loading screen, on a slow (throttled) connection: up from the first paint while the circuit loads and is
// built, the lights coming on step by step, then gone once the race is on screen (and never over the running race).
// A live broadcast and the plain race page, on phones (upright and sideways) and desktop; plus a failed load (the
// circuit's file blocked) showing a clear message, and a slow circuit change from the menu.
//   node loading.js OUTDIR [--base http://localhost:8080] [--sizes 390x844,844x390] [--desktop 1440x900]
const fs = require('fs');
const { launch, sleep } = require('./cdp');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args.splice(i, 2)[1] : def; };
const BASE = opt('base', 'http://localhost:8080');
const SIZES = opt('sizes', '390x844,844x390').split(',').filter(Boolean).map(s => s.split('x').map(Number));
const DESK = opt('desktop', '1440x900').split(',').filter(Boolean).map(s => s.split('x').map(Number));
const OUT = args[0] || 'loading-shots';

let failures = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? '  ✓' : '  ✗'} ${what}${detail ? '  ' + detail : ''}`); if (!ok) failures++; };

// What the loading screen is doing right now
const LOADER = `(() => { const el = document.getElementById('loader'); if (!el) return { gone: true };
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    return { shown: !el.hidden && cs.display !== 'none' && +cs.opacity > 0.05, hidden: el.hidden, failed: el.classList.contains('failed'),
        cover: r.left <= 0 && r.top <= 0 && r.right >= innerWidth && r.bottom >= innerHeight,
        lit: el.querySelectorAll('.ld-lights .on').length, msg: document.getElementById('ldMsg').textContent,
        name: document.getElementById('ldName').textContent, meta: document.getElementById('ldMeta').textContent,
        actions: !document.getElementById('ldActions').hidden,
        overflow: [...el.querySelectorAll('.ld-inner > *')].some(c => { const b = c.getBoundingClientRect(); return b.width && (b.left < 0 || b.right > innerWidth || b.top < 0 || b.bottom > innerHeight); }),
        driving: !!(window.__race && __race.state.driving), menu: !document.getElementById('menu').hidden }; })()`;

async function throttle(b, on) {
    await b.send('Network.enable');
    await b.send('Network.setCacheDisabled', { cacheDisabled: on });
    await b.send('Network.emulateNetworkConditions', on ? { offline: false, latency: 300, downloadThroughput: 180 * 1024, uploadThroughput: 60 * 1024 }
        : { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
}

/** Watch the loading screen from navigation until it's gone (screenshots along the way). */
async function watchLoad(b, tag, until) {
    const seen = [], t0 = Date.now();
    let shots = 0, lastLit = -1, gone = null;
    while (Date.now() - t0 < 60000) {
        let s;
        try { s = await b.eval(LOADER); } catch { await sleep(100); continue; }
        if (!s) { await sleep(100); continue; }
        seen.push({ t: Date.now() - t0, ...s });
        if (s.shown && s.lit !== lastLit && shots < 4) { lastLit = s.lit; await b.shot(`${OUT}/${tag}-load-${++shots}-lit${s.lit}.png`); }
        if (s.failed) break;
        if (!s.shown && await b.eval(until)) { gone = Date.now() - t0; break; }
        await sleep(120);
    }
    return { seen, gone };
}

async function season(b) {
    await b.go(BASE + '/season', `!!document.querySelector('#quickBtn, #liveRaceBtn')`);
    await b.eval(`localStorage.removeItem('f1hub_season_v1'); location.reload(); 1`);
    await b.until(`!!document.querySelector('#quickBtn')`);
    await b.eval(`document.getElementById('quickBtn').click()`);
    await b.until(`!!document.querySelector('#liveRaceBtn')`);
}

(async () => {
    const b = await launch();
    fs.mkdirSync(OUT, { recursive: true });
    const runs = [...SIZES.map(s => ['phone', s]), ...DESK.map(s => ['desktop', s])];
    for (const [kind, [w, h]] of runs) {
        const tag = `${kind}-${w}x${h}`;
        console.log(`\n=== ${tag}`);
        await (kind === 'phone' ? b.phone(w, h) : b.desktop(w, h));

        // 1. A live broadcast from the season page, on a slow connection
        await season(b);
        await throttle(b, true);
        await b.eval(`document.getElementById('liveRaceBtn').click()`);
        let r = await watchLoad(b, `${tag}-bc`, `!!(window.__race && __race.state.driving)`);
        const up = r.seen.filter(s => s.shown);
        console.log('  steps', [...new Set(up.map(s => `${s.lit}:${s.msg}`))].join(' | '), ` gone after ${r.gone}ms`);
        check(up.length > 0 && up.some(s => !s.driving), 'broadcast: loading screen up while it loads');
        check(up.every(s => s.cover), 'covers the whole screen');
        check(!up.some(s => s.overflow), 'nothing in it off screen');
        check(up.some(s => /Grand Prix/.test(s.name)), 'shows the Grand Prix', up.at(-1)?.name + ' / ' + up.at(-1)?.meta);
        check(r.gone != null, 'gone once the race is running');
        await throttle(b, false);
        await sleep(1500);
        const after = await b.eval(LOADER);
        check(after.hidden && after.driving, 'not lingering over the running race');
        await b.shot(`${OUT}/${tag}-bc-running.png`);

        // 2. The race page itself (the menu), slow
        await throttle(b, true);
        await b.send('Page.navigate', { url: BASE + '/race?track=monza' });
        r = await watchLoad(b, `${tag}-race`, `!!(window.__race && __race.state.track)`);
        console.log('  steps', [...new Set(r.seen.filter(s => s.shown).map(s => `${s.lit}:${s.msg}`))].join(' | '), ` gone after ${r.gone}ms`);
        check(r.seen.some(s => s.shown), 'race page: loading screen up while it loads');
        check(r.gone != null, 'gone once the circuit is ready');
        await sleep(800);
        const menu = await b.eval(LOADER);
        check(menu.hidden && menu.menu, 'the menu is there to use');
        await b.shot(`${OUT}/${tag}-race-menu.png`);

        // 3. A slow change of circuit from the menu: the loading screen comes up, then goes
        await b.eval(`document.querySelector('[data-track="spa"], [data-track]:not([aria-checked="true"])').click()`);
        let mid = null;
        for (let k = 0; k < 40 && !mid; k++) { await sleep(100); const s = await b.eval(LOADER); if (s.shown) mid = s; }
        check(!!mid, 'menu: a slow circuit change brings it up', mid ? mid.name : '');
        if (mid) await b.shot(`${OUT}/${tag}-switch.png`);
        await b.until(`document.getElementById('loader').hidden`, 30000).catch(() => {});
        check(await b.eval(`document.getElementById('loader').hidden`), 'and it goes again');
        await throttle(b, false);
        // ...and Drive: the race renders with nothing over it
        await b.eval(`document.getElementById('driveBtn').click()`);
        await sleep(1200);
        check((await b.eval(LOADER)).hidden, 'driving: no loading screen');

        // 4. The circuit's file can't be had: a clear message and a way out, not an endless spinner
        await b.send('Network.setBlockedURLs', { urls: ['*/tracks/monza.json*'] });
        await b.send('Page.navigate', { url: BASE + '/race?track=monza' });
        await b.until(`document.getElementById('loader').classList.contains('failed')`, 15000).catch(() => {});
        await sleep(600);
        const f = await b.eval(LOADER);
        check(f.failed && f.actions && f.shown, 'failed load: says so, with buttons', f.msg);
        await b.shot(`${OUT}/${tag}-failed.png`);
        await b.eval(`document.getElementById('ldBack').click()`);
        await sleep(300);
        const picked = await b.eval(LOADER);
        check(picked.hidden && picked.menu, '"Pick another circuit": back to the menu');
        // 5. The race's script itself doesn't arrive: still a message, not a frozen screen
        await b.send('Network.setBlockedURLs', { urls: ['*/js/race.js*'] });
        await b.send('Page.navigate', { url: BASE + '/race?track=monza' });
        await b.until(`document.getElementById('loader').classList.contains('failed')`, 15000).catch(() => {});
        const s = await b.eval(LOADER);
        check(s.failed && s.actions, 'race.js missing: says so', s.msg);
        await b.send('Network.setBlockedURLs', { urls: [] });
    }
    console.log(b.errors.length ? `\npage errors:\n  ${b.errors.join('\n  ')}` : '\nno page errors');
    console.log(failures ? `${failures} FAILED` : 'all good');
    b.close();
    process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
