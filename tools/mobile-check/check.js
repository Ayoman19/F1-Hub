// Phone check: opens pages of the running app in headless Chrome emulating a phone (touch, coarse pointer,
// 390x844 portrait and 844x390 landscape by default), screenshots them and reports what doesn't fit:
// horizontal scrolling, elements sticking out past the right edge, and tap targets under 40 px.
//   node check.js OUTDIR [--base http://localhost:8080] [--pages /,/standings,/race] [--sizes 390x844,844x390]
//                        [--desktop] [--chrome PATH] [--eval JS] [--wait MS]
// --eval runs a script in each page once it has loaded (e.g. to press Drive on the race page) before the shot.
// Node 22+ (built-in WebSocket and fetch).
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args.splice(i, 2)[1] : def; };
const flag = name => { const i = args.indexOf('--' + name); return i >= 0 ? (args.splice(i, 1), true) : false; };
const CHROME = opt('chrome', ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => fs.existsSync(p)));
const BASE = opt('base', 'http://localhost:8080');
const PAGES = opt('pages', '/,/standings,/constructors,/calendar,/news,/videos,/garage,/race,/season,/predict').split(',');
const SIZES = opt('sizes', '390x844,844x390').split(',').map(s => s.split('x').map(Number));
const EVAL = opt('eval', '');
const WAIT = +opt('wait', '1500');
const DESKTOP = flag('desktop');
const OUT = args[0] || 'mobile-shots';
fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

// Runs in the page: what sticks out, what's too small to tap
const AUDIT = vw => `(() => {
    const vw = ${vw}, out = [], small = [];
    const name = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/).join('.') : '');
    const clipped = el => { for (let p = el.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(s.overflowX)) return p !== document.body && p !== document.documentElement; } return false; };
    for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect(), s = getComputedStyle(el);
        if (!r.width || s.visibility === 'hidden' || s.display === 'none') continue;
        if (r.right > vw + 1 && !clipped(el) && s.position !== 'fixed') out.push(name(el) + ' right=' + Math.round(r.right));
        if (el.matches('a[href], button, select, input:not([type=hidden]), [role=button]') && r.bottom > 0 && r.top < innerHeight * 3
            && (r.height < 40 && r.width < 40 || r.height < 32) && !el.closest('[hidden]')) small.push(name(el) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' "' + (el.textContent || '').trim().slice(0, 20) + '"');
    }
    return { scrollW: document.documentElement.scrollWidth, vw, coarse: matchMedia('(pointer: coarse)').matches,
        overflow: [...new Set(out)].slice(0, 15), small: [...new Set(small)].slice(0, 25) };
})()`;

(async () => {
    const port = 9300 + Math.floor(Math.random() * 500);
    const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), 'mobile-'))}`,
        '--hide-scrollbars', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
    let target;
    for (let k = 0; k < 50 && !target; k++) { await sleep(200); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch {} }
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise(r => ws.addEventListener('open', r, { once: true }));
    let seq = 0; const pending = new Map(), errors = [];
    ws.addEventListener('message', e => { const m = JSON.parse(e.data);
        if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
        if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
    const send = (method, params = {}) => new Promise(r => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
    const evaluate = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
        return r.result?.exceptionDetails ? 'EXCEPTION ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text) : r.result?.result?.value; };
    await send('Runtime.enable');
    await send('Page.enable');
    if (!DESKTOP) {
        await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
        await send('Emulation.setUserAgentOverride', { userAgent: UA, platform: 'iPhone' });
        await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }, { name: 'hover', value: 'none' }, { name: 'any-pointer', value: 'coarse' }, { name: 'any-hover', value: 'none' }] });
    }
    let bad = 0;
    for (const [w, h] of SIZES) {
        await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: DESKTOP ? 1 : 2, mobile: !DESKTOP,
            screenOrientation: w > h ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 } });
        for (const page of PAGES) {
            await send('Page.navigate', { url: BASE + page });
            await sleep(WAIT);
            if (EVAL) { const r = await evaluate(EVAL); if (r !== undefined) console.log('  eval:', JSON.stringify(r)); await sleep(800); }
            const a = await evaluate(AUDIT(w));
            const shot = await send('Page.captureScreenshot', { format: 'png' });
            const file = path.join(OUT, `${(page.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'home')}-${w}x${h}.png`);
            fs.writeFileSync(file, Buffer.from(shot.result.data, 'base64'));
            const problem = typeof a !== 'object' || a.scrollW > a.vw || a.overflow.length || errors.length;
            if (problem) bad++;
            console.log(`${problem ? '✗' : '✓'} ${page} @ ${w}x${h}` + (typeof a === 'object' ? `  scrollWidth ${a.scrollW}/${a.vw}${DESKTOP ? '' : ' coarse=' + a.coarse}` : ' ' + a));
            if (typeof a === 'object') {
                if (a.overflow.length) console.log('    sticks out: ' + a.overflow.join(' | '));
                if (a.small.length) console.log('    small taps: ' + a.small.join(' | '));
            }
            if (errors.length) { console.log('    JS errors: ' + errors.join(' | ')); errors.length = 0; }
        }
    }
    ws.close(); chrome.kill();
    process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
