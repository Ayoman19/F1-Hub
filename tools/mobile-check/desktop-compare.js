// Desktop must not change: opens each page at desktop size (mouse and keyboard, no touch) on two servers, the
// reference (e.g. the last commit) and the working copy, and compares them: every visible element's box and key
// computed styles, and the screenshots pixel by pixel. Prints what differs; writes both shots and a diff image.
//   node desktop-compare.js OUTDIR --a http://localhost:8092 --b http://localhost:8091 [--pages /,/race] [--size 1440x900]
const fs = require('fs');
const path = require('path');
const { launch, sleep } = require('./cdp');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args.splice(i, 2)[1] : def; };
const A = opt('a', 'http://localhost:8092'), B = opt('b', 'http://localhost:8091');
const PAGES = opt('pages', '/,/standings,/constructors,/calendar,/news,/videos,/garage,/race,/season,/predict,/driver/1,/team/1,/race/1,/news/1,/nope').split(',');
const [W, H] = opt('size', '1440x900').split('x').map(Number);
const WAIT = +opt('wait', '4000');            // (long enough for the web font: before it lands, form controls measure differently)
const OUT = args[0] || 'desktop-compare';
fs.mkdirSync(OUT, { recursive: true });

// Visible elements: tag, box and the styles that decide how they look. (Text is left out: news, countdowns.)
const SIGNATURE = `(() => {
    const props = ['display', 'position', 'top', 'left', 'right', 'bottom', 'width', 'height', 'margin', 'padding', 'font-size', 'font-weight', 'line-height',
        'color', 'background-color', 'background-image', 'border', 'border-radius', 'box-shadow', 'opacity', 'transform', 'visibility', 'z-index',
        'flex-direction', 'flex-wrap', 'gap', 'grid-template-columns', 'overflow', 'text-transform', 'letter-spacing', 'cursor', 'touch-action', 'user-select'];
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
        const s = getComputedStyle(el);
        if (s.display === 'none' || el.closest('[hidden]')) continue;
        const r = el.getBoundingClientRect();
        out.push(el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\\s+/).join('.') : '')
            + ' @' + [r.left, r.top, r.width, r.height].map(v => Math.round(v)).join(',') + ' ' + props.map(p => s.getPropertyValue(p)).join('|'));
    }
    return { sig: out, scrollH: document.documentElement.scrollHeight, scrollW: document.documentElement.scrollWidth,
        coarse: matchMedia('(pointer: coarse)').matches, sheets: [...document.styleSheets].filter(x => x.href && x.media.length && matchMedia(x.media.mediaText).matches).map(x => x.href) };
})()`;

(async () => {
    const b = await launch();
    await b.desktop(W, H);
    let bad = 0;
    for (const page of PAGES) {
        const res = {};
        for (const [k, base] of [['a', A], ['b', B]]) {
            await b.go(base + page);
            await sleep(WAIT);
            await b.eval(`document.querySelectorAll('*').forEach(e => { e.style.animationPlayState = 'paused'; }); 1`);
            res[k] = await b.eval(SIGNATURE);
            res[k].shot = (await b.send('Page.captureScreenshot', { format: 'png' })).result.data;
        }
        const name = page.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'home';
        fs.writeFileSync(path.join(OUT, `${name}-a.png`), Buffer.from(res.a.shot, 'base64'));
        fs.writeFileSync(path.join(OUT, `${name}-b.png`), Buffer.from(res.b.shot, 'base64'));
        // Layout: same elements in the same places with the same styles
        const sa = res.a.sig, sb = res.b.sig, diffs = [];
        for (let i = 0; i < Math.max(sa.length, sb.length) && diffs.length < 6; i++) if (sa[i] !== sb[i]) diffs.push(`#${i}\n      A: ${(sa[i] || '—').slice(0, 260)}\n      B: ${(sb[i] || '—').slice(0, 260)}`);
        // Pixels: compared in the page on a canvas
        const px = await b.eval(`(async () => {
            const load = d => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + d; });
            const [x, y] = await Promise.all([load(${JSON.stringify(res.a.shot)}), load(${JSON.stringify(res.b.shot)})]);
            const c = document.createElement('canvas'); c.width = x.width; c.height = x.height;
            const g = c.getContext('2d', { willReadFrequently: true });
            g.drawImage(x, 0, 0); const da = g.getImageData(0, 0, c.width, c.height).data;
            g.clearRect(0, 0, c.width, c.height); g.drawImage(y, 0, 0); const db = g.getImageData(0, 0, c.width, c.height).data;
            let n = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
            const diff = g.createImageData(c.width, c.height);
            for (let p = 0; p < da.length; p += 4) {
                const d = Math.abs(da[p] - db[p]) + Math.abs(da[p + 1] - db[p + 1]) + Math.abs(da[p + 2] - db[p + 2]);
                const q = p / 4, px = q % c.width, py = (q / c.width) | 0;
                if (d > 24) { n++; x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py); diff.data[p] = 255; diff.data[p + 3] = 255; }
                else { diff.data[p] = diff.data[p + 1] = diff.data[p + 2] = da[p] / 4; diff.data[p + 3] = 255; }
            }
            g.putImageData(diff, 0, 0);
            return { n, box: n ? [x0, y0, x1, y1] : null, img: n ? c.toDataURL('image/png').split(',')[1] : null };
        })()`);
        if (px.img) fs.writeFileSync(path.join(OUT, `${name}-diff.png`), Buffer.from(px.img, 'base64'));
        const same = !diffs.length && sa.length === sb.length && res.a.scrollH === res.b.scrollH && res.a.scrollW === res.b.scrollW;
        if (!same) bad++;
        console.log(`${same ? '✓' : '✗'} ${page}  elements ${sa.length}/${sb.length}  height ${res.a.scrollH}/${res.b.scrollH}  pixels differing: ${px.n}${px.box ? ' in ' + px.box.join(',') : ''}`
            + `  coarse=${res.b.coarse} mobile sheets applied: ${res.b.sheets.filter(h => /mobile/.test(h)).length}`);
        for (const d of diffs) console.log('    ' + d);
        if (b.errors.length) { console.log('    JS errors: ' + b.errors.join(' | ')); b.errors.length = 0; }
    }
    b.close();
    process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
