// Minimal headless Chrome over the DevTools protocol (Node 22+: built-in WebSocket and fetch), shared by the
// phone scenarios. phone(w, h) emulates a touchscreen phone (coarse pointer, no hover, touch events);
// desktop(w, h) a plain mouse-and-keyboard window. tap/touch send real touch events, so the page's
// pointer handlers see exactly what a finger would produce.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => fs.existsSync(p));
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function launch(chromePath = process.env.CHROME || CHROME) {
    const port = 9300 + Math.floor(Math.random() * 500);
    const chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-'))}`,
        '--hide-scrollbars', '--no-first-run', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
    let target;
    for (let k = 0; k < 50 && !target; k++) { await sleep(200); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch {} }
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise(r => ws.addEventListener('open', r, { once: true }));
    let seq = 0;
    const pending = new Map(), errors = [], logs = [];
    ws.addEventListener('message', e => {
        const m = JSON.parse(e.data);
        if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
        if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') logs.push(m.params.args.map(a => a.value ?? a.description).join(' '));
        if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    });
    const send = (method, params = {}) => new Promise(r => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
    await send('Runtime.enable');
    await send('Page.enable');

    const b = {
        errors, logs, send, sleep,
        async eval(expr) {
            const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
            if (r.result?.exceptionDetails) throw new Error('page: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text));
            return r.result?.result?.value;
        },
        async phone(w, h) {
            await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
            await send('Emulation.setUserAgentOverride', { userAgent: UA, platform: 'iPhone' });
            await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }, { name: 'hover', value: 'none' },
                { name: 'any-pointer', value: 'coarse' }, { name: 'any-hover', value: 'none' }] });
            await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true,
                screenOrientation: w > h ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 } });
        },
        async desktop(w, h) {
            await send('Emulation.setTouchEmulationEnabled', { enabled: false });
            await send('Emulation.setUserAgentOverride', { userAgent: '' });
            await send('Emulation.setEmulatedMedia', { features: [] });
            await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
        },
        async go(url, waitFor, timeout = 15000) {
            await send('Page.navigate', { url });
            await sleep(300);
            if (waitFor) await b.until(waitFor, timeout);
            else await sleep(1500);
        },
        async until(expr, timeout = 15000) {
            const t0 = Date.now();
            for (;;) {
                let ok = false;
                try { ok = await b.eval(expr); } catch {}
                if (ok) return ok;
                if (Date.now() - t0 > timeout) throw new Error('timed out waiting for: ' + expr);
                await sleep(150);
            }
        },
        async shot(file) {
            fs.mkdirSync(path.dirname(file), { recursive: true });
            const s = await send('Page.captureScreenshot', { format: 'png' });
            fs.writeFileSync(file, Buffer.from(s.result.data, 'base64'));
            return file;
        },
        /** Centre of the first element matching a selector, in CSS pixels (null if not visible). */
        async centre(sel) {
            return b.eval(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null;
                const r = el.getBoundingClientRect(); if (!r.width || !r.height) return null; return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
        },
        /** Finger events: points is [[x, y, id], ...] for touchStart/touchMove; [] ends every touch. */
        async touch(type, points) {
            await send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y, id = 0]) => ({ x, y, id, radiusX: 6, radiusY: 6, force: 1 })) });
        },
        async tap(selOrXY) {
            if (typeof selOrXY === 'string') { await b.eval(`document.querySelector(${JSON.stringify(selOrXY)})?.scrollIntoView({ block: 'nearest' })`); await sleep(80); }
            const p = typeof selOrXY === 'string' ? await b.centre(selOrXY) : selOrXY;
            if (!p) throw new Error('nothing to tap: ' + selOrXY);
            await b.touch('touchStart', [p]);
            await sleep(60);
            await b.touch('touchEnd', []);
            await sleep(120);
        },
        async click(sel) {
            const p = await b.centre(sel);
            if (!p) throw new Error('nothing to click: ' + sel);
            for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: p[0], y: p[1], button: 'left', clickCount: 1 });
            await sleep(120);
        },
        async key(key, code, down = true) {
            await send('Input.dispatchKeyEvent', { type: down ? 'keyDown' : 'keyUp', key, code, windowsVirtualKeyCode: { ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Escape: 27 }[key] || key.toUpperCase().charCodeAt(0) });
        },
        close() { try { ws.close(); } catch {} chrome.kill(); },
    };
    return b;
}

module.exports = { launch, sleep };
