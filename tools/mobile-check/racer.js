// Plays the racer on an emulated phone with real touch events and checks the game reacts: gas, brake, steering
// (two thumbs at once, and sliding from one pad to the next), reset, camera, pause, box and tyres in a long race,
// ending qualifying, and tilt steering. Screenshots of each step go to OUTDIR.
//   node racer.js OUTDIR [--base http://localhost:8080] [--sizes 844x390,390x844]
const { launch, sleep } = require('./cdp');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args.splice(i, 2)[1] : def; };
const BASE = opt('base', 'http://localhost:8080');
const SIZES = opt('sizes', '844x390,390x844').split(',').map(s => s.split('x').map(Number));
const OUT = args[0] || 'racer-shots';

let failures = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? '  ✓' : '  ✗'} ${what}${detail ? '  ' + detail : ''}`); if (!ok) failures++; };

(async () => {
    const b = await launch();
    const ctrl = () => b.eval('({ ...__race.state.player.ctrl, v: __race.state.player.v })');
    const hold = async (sels, ms) => {                       // fingers down on these, wait, lift them all
        const pts = [];
        for (const [k, s] of sels.entries()) pts.push([...(await b.centre(s)), k]);
        await b.touch('touchStart', pts);
        await sleep(ms);
        const c = await ctrl();
        await b.touch('touchEnd', []);
        return c;
    };
    for (const [w, h] of SIZES) {
        const tag = `${w}x${h}`;
        console.log(`\n=== phone ${tag}`);
        await b.phone(w, h);
        await b.go(BASE + '/race.html?track=monza', `!!(window.__race && __race.state.track && document.querySelector('.track-option'))`);
        await b.until(`document.getElementById('loader').hidden`);   // (a person waits for the loading screen to clear before tapping)
        await b.eval(`localStorage.removeItem('f1hub.steer')`);
        await b.shot(`${OUT}/${tag}-1-menu.png`);
        check(await b.eval(`!document.getElementById('steerOpt').hidden`), 'steering choice offered in the menu');
        check(await b.eval(`getComputedStyle(document.querySelector('.hud-help')).display === 'none'`), 'keyboard help hidden');

        // Time trial
        await b.tap('#driveBtn');
        await b.until(`__race.state.driving && document.body.classList.contains('playing')`);
        check(await b.eval(`getComputedStyle(document.querySelector('.navbar')).display === 'none'`), 'site nav out of the way while driving');
        check(await b.eval(`!document.getElementById('touch').hidden`), 'touch controls showing');
        await sleep(2500);
        let c = await hold(['.tc-gas'], 2500);
        check(c.throttle === 1 && c.v > 15, 'GAS accelerates', `v=${c.v.toFixed(1)} m/s`);
        c = await hold(['[data-key="arrowleft"]', '.tc-gas'], 500);
        check(c.throttle === 1 && c.steer > 0.5, 'steer left + gas together (two thumbs)', `steer=${c.steer.toFixed(2)}`);
        c = await hold(['[data-key="arrowright"]'], 500);
        check(c.steer < -0.5, 'steer right', `steer=${c.steer.toFixed(2)}`);
        await sleep(400);
        await b.shot(`${OUT}/${tag}-2-driving.png`);
        // Slide a thumb from BRAKE onto GAS without lifting
        const [bx, by] = await b.centre('.tc-brake'), [gx, gy] = await b.centre('.tc-gas');
        await b.touch('touchStart', [[bx, by, 7]]); await sleep(200);
        const onBrake = await ctrl();
        for (let k = 1; k <= 6; k++) { await b.touch('touchMove', [[bx + (gx - bx) * k / 6, by + (gy - by) * k / 6, 7]]); await sleep(40); }
        await sleep(200);
        const onGas = await ctrl();
        await b.touch('touchEnd', []); await sleep(150);
        const lifted = await ctrl();
        check(onBrake.brake === 1 && onGas.throttle === 1 && onGas.brake === 0 && lifted.throttle === 0, 'slide brake → gas, then lift releases');
        // Reset, camera, pause
        await b.tap('[data-cmd="r"]');
        check((await b.eval(`document.getElementById('hudStatus').textContent`)).includes('Back to the line'), 'Reset puts the car back on the line');
        const cam0 = await b.eval(`document.getElementById('hudStatus').textContent`);
        await b.tap('[data-cmd="c"]');
        check((await b.eval(`document.getElementById('hudStatus').textContent`)) !== cam0, 'camera button switches the view');
        await b.tap('.tc-pause');
        check(await b.eval(`!document.getElementById('menu').hidden && !__race.state.driving`), 'pause opens the menu');
        check(await b.eval(`getComputedStyle(document.querySelector('.navbar')).display !== 'none'`), 'site nav back in the menu');
        await b.tap('#driveBtn');
        check(await b.eval(`__race.state.driving`), 'Drive resumes');

        // A long race: box and tyres
        await b.tap('.tc-pause');
        await b.tap('[data-mode="race"]');
        await b.eval(`(() => { const s = document.getElementById('lapsSel'); s.value = '8'; s.dispatchEvent(new Event('change')); const o = document.getElementById('orderSel'); o.value = 'shuffle'; o.dispatchEvent(new Event('change')); })()`);
        await b.shot(`${OUT}/${tag}-3-race-menu.png`);
        await b.tap('#driveBtn');
        await b.until(`__race.state.phase === 'running'`, 20000);
        await sleep(300);
        check(await b.eval(`!document.querySelector('[data-cmd="p"]').hidden`), 'BOX button shows in a long race');
        await b.tap('[data-cmd="p"]');
        check(await b.eval(`!!__race.state.player.boxPlan && !document.querySelector('.tc-tyres').hidden`), 'BOX calls the stop and offers tyres');
        await b.tap('.tc-tyres [data-cmd="3"]');
        check(await b.eval(`__race.state.player.boxFit === 'H'`), 'tyre choice: hards');
        await hold(['.tc-gas'], 1500);
        await sleep(300);
        await b.shot(`${OUT}/${tag}-4-race.png`);
        await b.tap('[data-cmd="p"]');
        check(await b.eval(`!__race.state.player.boxPlan`), 'BOX again calls it off');

        // Qualifying: END finishes the session
        await b.tap('.tc-pause');
        await b.eval(`(() => { const o = document.getElementById('orderSel'); o.value = 'quali'; o.dispatchEvent(new Event('change')); })()`);
        await b.tap('#driveBtn');
        await b.until(`__race.state.phase === 'quali'`, 15000);
        await sleep(300);
        check(await b.eval(`!document.querySelector('[data-cmd="q"]').hidden`), 'END button in qualifying');
        await b.shot(`${OUT}/${tag}-5-quali.png`);
        await b.tap('[data-cmd="q"]');
        check(await b.eval(`__race.state.phase === 'qualiDone' && !document.getElementById('results').hidden`), 'END finishes qualifying');
        await b.shot(`${OUT}/${tag}-6-quali-result.png`);

        // Tilt steering
        await b.tap('#resultsMenuBtn');
        await b.tap('[data-mode="timetrial"]');
        await b.send('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, beta: w > h ? 0 : 60, gamma: w > h ? -60 : 0 });
        await b.tap('[data-steer="tilt"]');
        await sleep(300);
        check(await b.eval(`document.getElementById('touch').classList.contains('tilt')`), 'tilt steering on');
        await b.tap('#driveBtn');
        await sleep(600);
        const level = await ctrl();
        // Turn the phone clockwise like a wheel: right. (Landscape, top of the phone to the left: turning it
        // clockwise lifts the top edge, beta > 0; portrait: the right edge drops, gamma > 0)
        await b.send('DeviceOrientation.setDeviceOrientationOverride', w > h ? { alpha: 0, beta: 25, gamma: -60 } : { alpha: 0, beta: 60, gamma: 30 });
        await sleep(600);
        const right = await ctrl();
        await b.send('DeviceOrientation.setDeviceOrientationOverride', w > h ? { alpha: 0, beta: -25, gamma: -60 } : { alpha: 0, beta: 60, gamma: -30 });
        await sleep(600);
        const left = await ctrl();
        check(Math.abs(level.steer) < 0.05 && right.steer < -0.6 && left.steer > 0.6, 'tilt: level straight, clockwise right, anticlockwise left',
            `${level.steer.toFixed(2)} / ${right.steer.toFixed(2)} / ${left.steer.toFixed(2)}`);
        await b.shot(`${OUT}/${tag}-7-tilt.png`);
        await b.tap('.tc-pause');
        await b.tap('[data-steer="buttons"]');
        check(await b.eval(`!document.getElementById('touch').classList.contains('tilt')`), 'back to buttons');
        await b.send('DeviceOrientation.clearDeviceOrientationOverride');

        // Pinch to zoom on the track
        await b.tap('#driveBtn');
        await sleep(400);
        const z0 = await b.eval('__race.zoom');
        const cx = w / 2, cy = h / 2;
        await b.touch('touchStart', [[cx - 30, cy, 1], [cx + 30, cy, 2]]);
        for (let k = 1; k <= 8; k++) { await b.touch('touchMove', [[cx - 30 - 10 * k, cy, 1], [cx + 30 + 10 * k, cy, 2]]); await sleep(30); }
        await b.touch('touchEnd', []);
        await sleep(900);
        const z1 = await b.eval('__race.zoom');
        check(z1 > z0 * 1.3, 'pinch out zooms in', `${z0.toFixed(1)} → ${z1.toFixed(1)}`);

        // Out of the race: DNF, watch the rest live, switch cars, then the results
        await b.tap('.tc-pause');
        await b.tap('[data-mode="race"]');
        await b.eval(`(() => { const s = document.getElementById('lapsSel'); s.value = '3'; s.dispatchEvent(new Event('change')); const o = document.getElementById('orderSel'); o.value = 'shuffle'; o.dispatchEvent(new Event('change')); })()`);
        await b.tap('#driveBtn');
        await b.until(`__race.state.phase === 'running'`, 20000);
        await b.eval(`__race.state.player.retired = true; 1`);
        await b.until(`document.getElementById('dnfPanel').classList.contains('ready')`, 8000);
        await sleep(500);
        await b.shot(`${OUT}/${tag}-8-dnf.png`);
        check(await b.eval(`document.getElementById('touch').classList.contains('off')`), 'driving controls put away after a DNF');
        await b.tap('#watchBtn');
        check(await b.eval(`!document.getElementById('watchBar').hidden`), 'Watch live');
        const w1 = await b.eval(`document.getElementById('watchName').textContent`);
        await b.tap('[data-watch="1"]');
        await sleep(300);
        check(await b.eval(`document.getElementById('watchName').textContent`) !== w1, 'next car button');
        await b.shot(`${OUT}/${tag}-9-watch.png`);
        await b.tap('#watchSkip');
        await sleep(600);
        const res = await b.eval(`(() => { const c = document.querySelector('#results .race-menu-card').getBoundingClientRect(); return !document.getElementById('results').hidden && c.right <= innerWidth + 1 && c.bottom <= innerHeight + 1; })()`);
        check(res, 'results card fits the screen');
        await b.shot(`${OUT}/${tag}-10-results.png`);

        // Draw a track with a finger
        await b.tap('#resultsMenuBtn');
        await b.tap('#drawBtn');
        await sleep(300);
        const free = await b.eval(`(() => { const p = document.getElementById('builder').getBoundingClientRect(); const portrait = innerWidth < innerHeight;
            return portrait ? [innerWidth / 2, p.top / 2, Math.min(innerWidth, p.top) * 0.35] : [p.left / 2, innerHeight / 2, Math.min(p.left, innerHeight) * 0.35]; })()`);
        const [fx, fy, fr] = free;
        await b.touch('touchStart', [[fx + fr, fy, 3]]);
        for (let k = 1; k <= 60; k++) { const a = k / 60 * 2 * Math.PI; await b.touch('touchMove', [[fx + fr * Math.cos(a), fy + fr * 0.8 * Math.sin(a), 3]]); await sleep(8); }
        await b.touch('touchEnd', []);
        await sleep(400);
        check(await b.eval(`!document.getElementById('saveTrackBtn').disabled`), 'draw a circuit with a finger', await b.eval(`document.getElementById('builderStats').textContent`));
        await b.shot(`${OUT}/${tag}-11-builder.png`);
        await b.tap('#cancelBuildBtn');
        if (b.errors.length) { check(false, 'no JS errors', b.errors.join(' | ')); b.errors.length = 0; }
    }
    b.close();
    console.log(failures ? `\n${failures} check(s) failed` : '\nall racer checks passed');
    process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
