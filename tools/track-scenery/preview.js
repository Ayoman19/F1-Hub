// Screenshots of the race page's scenery, for checking a regenerated circuit by eye without running the app.
// Serves the static site itself, drives a headless Chrome over the DevTools protocol (Node 22+: built-in
// WebSocket) and writes PNGs: an overview of the whole circuit and close-ups around the lap.
//   node preview.js OUTDIR [id,id] [--chrome PATH] [--zoom PX_PER_M] [--views overview,0,0.25,0.5,0.75,X:Y]
// (a view is 'overview', 'car' (the game's own camera on the grid), a fraction of the lap, or world coordinates X:Y in metres)
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const os = require('os');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args.splice(i, 2)[1] : def; };
const CHROME = opt('chrome', ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => fs.existsSync(p)));
const VIEWS = opt('views', 'overview,0,0.25,0.5,0.75').split(',');
const ZOOM = +opt('zoom', '3');
const OUT = args[0] || 'shots';
const STATIC = path.join(__dirname, '../../src/main/resources/static');
const ids = args[1] ? args[1].split(',') : JSON.parse(fs.readFileSync(path.join(STATIC, 'tracks/index.json'), 'utf8')).map(t => t.id);
fs.mkdirSync(OUT, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (u.startsWith('/api/')) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('[]'); return; }
    const file = path.join(STATIC, u === '/' ? 'index.html' : u);
    if (!file.startsWith(STATIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
});
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const site = `http://127.0.0.1:${server.address().port}`;
    const port = 9300 + Math.floor(Math.random() * 500);
    const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), 'scenery-'))}`,
        '--window-size=1400,900', '--hide-scrollbars', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
    let target;
    for (let k = 0; k < 50 && !target; k++) { await sleep(200); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch {} }
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise(r => ws.addEventListener('open', r, { once: true }));
    let seq = 0; const pending = new Map();
    const errors = [];
    ws.addEventListener('message', e => { const m = JSON.parse(e.data);
        if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
        if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
    const send = (method, params = {}) => new Promise(r => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
    const evaluate = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); return r.result && r.result.result && r.result.result.value; };
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    for (const id of ids) {
        await send('Page.navigate', { url: `${site}/race.html?track=${id}` });
        let ok = false;
        for (let k = 0; k < 100 && !ok; k++) { await sleep(150); ok = await evaluate(`!!(window.__race && __race.state.track && __race.state.track.id === '${id}')`); }
        if (!ok) { console.log(id, 'did not load'); continue; }
        const errs = await evaluate(`(() => { try { document.getElementById('driveBtn').click(); __race.state.driving = false;
            const st = document.createElement('style'); st.textContent = 'body > *:not(canvas):not(main) { display: none !important } main > *:not(canvas) { visibility: hidden !important } #track { visibility: visible !important }';
            document.head.append(st); return ''; } catch (e) { return String(e); } })()`);
        if (errs) console.log(id, errs);
        if (process.env.EVAL) console.log(id, JSON.stringify(await evaluate(process.env.EVAL)));
        for (const v of VIEWS) {
            const cam = await evaluate(`(() => { const t = __race.state.track, b = t.bounds;
                if ('${v}'.includes(':')) { const [px, py] = '${v}'.split(':').map(Number); return { x: px, y: py, zoom: ${ZOOM} }; }
                if ('${v}' === 'overview') { const z = Math.min(1400 / (b.maxX - b.minX + 500), 900 / (b.maxY - b.minY + 500)); return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2, zoom: z }; }
                const i = Math.floor(${+v || 0} * t.n) % t.n; return { x: t.x[i], y: t.y[i], zoom: ${ZOOM} }; })()`);
            await evaluate(`(__race.state.overview = ${v === 'car' ? 'null' : JSON.stringify(cam)}, 0)`);
            await sleep(1600);
            if (process.env.FPS) console.log(id, v, 'fps', await evaluate(`new Promise(r => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(Math.round(n / 2)); }; requestAnimationFrame(f); })`));
            const shot = await send('Page.captureScreenshot', { format: 'png' });
            const file = path.join(OUT, `${id}-${v}.png`);
            fs.writeFileSync(file, Buffer.from(shot.result.data, 'base64'));
        }
        console.log(id, errors.length ? 'ERRORS\n  ' + errors.join('\n  ') : 'ok');
        errors.length = 0;
    }
    ws.close(); chrome.kill(); server.close();
})().catch(e => { console.error(e); process.exit(1); });
