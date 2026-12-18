// The broadcast director: watch a live Grand Prix from the lights through a few laps and log what the main camera
// and the picture-in-picture are on, every quarter second, with the director's scores. Checks the main screen is on
// the juiciest story (a crash over a fight, a fight over a lonely leader), the mini player on a different bit of
// action, and that shots are held long enough to read. Screenshots of the moments go to OUTDIR.
//   node director.js OUTDIR [--base http://localhost:8080] [--secs 150] [--speed 2] [--desktop 1440x900] [--crash]
// --crash spins a midfield car about a minute in, so there's always an incident to see the director take.
const { launch, sleep } = require('./cdp');
const fs = require('fs');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args.splice(i, 2)[1] : def; };
const flag = name => { const i = args.indexOf('--' + name); return i >= 0 ? !!args.splice(i, 1) : false; };
const BASE = opt('base', 'http://localhost:8080');
const SECS = +opt('secs', '150'), SPEED = +opt('speed', '2');
const [W, H] = opt('desktop', '1440x900').split('x').map(Number);
const CRASH = flag('crash');
const OUT = args[0] || 'director-shots';

let failures = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? '  ✓' : '  ✗'} ${what}${detail ? '  ' + detail : ''}`); if (!ok) failures++; };

const SAMPLE = `(() => {
    const s = __race.state, d = s.director, code = c => c.name.trim().split(/\\s+/).pop().slice(0, 3).toUpperCase();
    const st = x => x && { kind: x.kind, label: x.label, score: Math.round(x.score), cars: x.cars.map(code) };
    const lead = s.cars.filter(c => !c.spectator && !c.retired).sort((a, b) => b.progress - a.progress)[0];
    return { t: Math.round(__race.now), phase: s.phase, lap: lead ? lead.laps + 1 : 0, cam: s.camFixed ? s.camFixed.label : 'car ' + (s.watchCar && code(s.watchCar)),
        main: d && st(d.main), pip: d && st(d.pip), pipLabel: s.pip && s.pip.label, top: d && d.list.slice(0, 4).map(st) };
})()`;

(async () => {
    const b = await launch();
    fs.mkdirSync(OUT, { recursive: true });
    await b.desktop(W, H);
    await b.go(BASE + '/season', `!!document.querySelector('#quickBtn, #liveRaceBtn')`);
    await b.eval(`localStorage.removeItem('f1hub_season_v1'); location.reload(); 1`);
    await b.until(`!!document.querySelector('#quickBtn')`);
    await b.eval(`document.getElementById('quickBtn').click()`);
    await b.until(`!!document.querySelector('#liveRaceBtn')`);
    await b.eval(`(() => { const s = document.getElementById('liveLaps'); s.value = '10'; s.dispatchEvent(new Event('change')); })()`);
    await b.eval(`document.getElementById('liveRaceBtn').click()`);
    await b.until(`!!(window.__race && __race.state.driving && document.body.classList.contains('broadcast'))`, 20000);
    await b.until(`__race.state.phase === 'running'`, 30000);
    console.log('lights out');
    const log = [];
    let shots = 0, lastShot = 0, crashed = false, lastLine = '';
    const t0 = Date.now();
    while (Date.now() - t0 < SECS * 1000) {
        const elapsed = (Date.now() - t0) / 1000;
        if (elapsed > 25) await b.eval(`__race.state.bcSpeed = ${SPEED}`);       // the start in real time, then quicker
        if (CRASH && !crashed && elapsed > 60) {
            crashed = true;
            console.log('  (spinning a midfield car)');
            await b.eval(`(() => { const o = __race.state.cars.filter(c => !c.spectator && !c.retired && !c.pit).sort((a, b) => b.progress - a.progress);
                const c = o[Math.min(o.length - 1, 11)]; c.w = 5; c.spinning = true; c.damage = Math.max(c.damage, 0.3); return c.name; })()`);
        }
        const s = await b.eval(SAMPLE);
        log.push(s);
        const line = `${s.main ? s.main.kind + ' ' + s.main.label + ' [' + s.main.cars.join(',') + '] ' + s.main.score : '-'}  ||  PiP ${s.pip ? s.pip.kind + ' ' + s.pip.label + ' [' + s.pip.cars.join(',') + '] ' + s.pip.score : '-'}`;
        if (line.replace(/ \d+(\s|$)/g, '$1') !== lastLine.replace(/ \d+(\s|$)/g, '$1')) console.log(`L${s.lap} t=${(s.t / 1000).toFixed(1)}  MAIN ${line}   (top: ${(s.top || []).map(x => x.kind[0] + x.score).join(' ')})`);
        lastLine = line;
        const incident = s.main && s.main.kind === 'incident';
        if ((incident && shots < 12 && Date.now() - lastShot > 3000) || Date.now() - lastShot > 20000) {
            await b.shot(`${OUT}/${String(++shots).padStart(2, '0')}-L${s.lap}-${s.main ? s.main.kind : 'none'}.png`);
            lastShot = Date.now();
        }
        await sleep(250);
    }
    fs.writeFileSync(`${OUT}/log.json`, JSON.stringify(log, null, 1));

    // ---- Checks ----
    const run = log.filter(s => s.main && s.phase === 'running');
    // 1. a crash takes the main screen: whenever a big incident is the top story, the main is on an incident within ~1.5 s
    let missed = 0, seen = 0;
    for (let k = 0; k < run.length; k++) {
        const top = run[k].top && run[k].top[0];
        if (!top || top.kind !== 'incident' || top.score < 100) continue;
        seen++;
        const later = run.slice(k, k + 7);
        if (!later.some(s => s.main.kind === 'incident')) missed++;
    }
    check(seen > 0 ? missed === 0 : true, 'a crash takes the main screen', `${seen} samples with a big incident on, ${missed} missed`);
    // 2. the mini player is never on the same cars as the main screen
    const shared = run.filter(s => s.pip && s.pip.cars.some(c => s.main.cars.includes(c)));
    check(!shared.length, 'mini player on different cars from the main screen', shared.slice(0, 3).map(s => s.main.label + ' / ' + s.pip.label).join('; '));
    // 3. the main screen has the better story (allowing for the hold before a cut)
    const after = run.filter(s => s.main.kind !== 'start');
    const backwards = after.filter(s => s.pip && s.pip.score > s.main.score + 20);
    check(backwards.length <= after.length * 0.1, 'main screen on the juicier story', `${backwards.length}/${after.length} samples with the PiP clearly juicier` + (backwards[0] ? `  e.g. L${backwards[0].lap} main ${backwards[0].main.label} ${backwards[0].main.score} vs PiP ${backwards[0].pip.label} ${backwards[0].pip.score}` : ''));
    const bigOnPip = run.filter(s => s.pip && s.pip.kind === 'incident' && s.pip.score >= 100 && s.main.kind !== 'incident');
    check(bigOnPip.length <= 4, 'a big crash is not left on the mini player', `${bigOnPip.length} samples`);
    // 4. not on a lonely leader while there's a fight on
    const lonely = after.filter(s => s.main.kind === 'lead' && s.top.some(x => x.kind !== 'lead' && x.score > 30));
    check(lonely.length <= after.length * 0.05, 'not sat on a lonely leader with a fight on', `${lonely.length}/${after.length}`);
    // 5. shots are held long enough to read (a crash may cut in sooner)
    const cuts = [];
    for (let k = 1; k < after.length; k++) {
        const a = after[k - 1].main, c = after[k].main;
        if (a.kind !== c.kind || (a.kind === 'battle' ? !a.cars.some(x => c.cars.includes(x)) : a.label !== c.label)) cuts.push({ t: after[k].t, to: c });
    }
    let short = 0;
    for (let k = 1; k < cuts.length; k++) if (cuts[k].t - cuts[k - 1].t < 2000 && cuts[k].to.kind !== 'incident') short++;
    const mins = (after.length ? (after[after.length - 1].t - after[0].t) / 60000 : 1) || 1;
    check(short <= 1, 'no flip-flopping', `${cuts.length} cuts in ${mins.toFixed(1)} race minutes, ${short} within 2 s of the last that weren't for a crash`);
    const kinds = {};
    for (const s of after) kinds[s.main.kind] = (kinds[s.main.kind] || 0) + 1;
    console.log('  main screen time by kind:', JSON.stringify(kinds));
    if (b.errors.length) check(false, 'no JS errors', b.errors.join(' | '));
    b.close();
    console.log(failures ? `\n${failures} check(s) failed` : '\nall director checks passed');
    process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
