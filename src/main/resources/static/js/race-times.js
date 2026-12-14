// Approximate lights-out time in UTC per race — matches how each race actually airs.
// Name-based overrides handle the odd ones (night races, unusual slots).
const RACE_START_UTC_BY_NAME = {
    'Australian Grand Prix':        '04:00',
    'Chinese Grand Prix':           '07:00',
    'Japanese Grand Prix':          '05:00',
    'Bahrain Grand Prix':           '15:00',
    'Saudi Arabian Grand Prix':     '17:00',
    'Miami Grand Prix':             '19:30',
    'Emilia Romagna Grand Prix':    '13:00',
    'Monaco Grand Prix':            '13:00',
    'Spanish Grand Prix':           '13:00',
    'Barcelona Grand Prix':         '13:00',
    'Bahrain Grand Prix in Malaysia': '07:00',
    'Portuguese Grand Prix':        '14:00',
    'Turkish Grand Prix':           '12:00',
    'Madrid Grand Prix':            '13:00',
    'Canadian Grand Prix':          '18:00',
    'Austrian Grand Prix':          '13:00',
    'British Grand Prix':           '14:00',
    'Belgian Grand Prix':           '13:00',
    'Hungarian Grand Prix':         '13:00',
    'Dutch Grand Prix':             '13:00',
    'Italian Grand Prix':           '13:00',
    'Azerbaijan Grand Prix':        '11:00',
    'Singapore Grand Prix':         '12:00',
    'United States Grand Prix':     '19:00',
    'Mexico City Grand Prix':       '20:00',
    'São Paulo Grand Prix':         '17:00',
    'Sao Paulo Grand Prix':         '17:00',
    'Brazilian Grand Prix':         '17:00',
    'Las Vegas Grand Prix':         '06:00',
    'Qatar Grand Prix':             '16:00',
    'Abu Dhabi Grand Prix':         '13:00'
};

/** Lights-out instant (ms since epoch) for a race given its name and ISO date (yyyy-mm-dd). */
function raceStartMillis(name, isoDate) {
    const startUtc = RACE_START_UTC_BY_NAME[name] || '13:00';
    return new Date(isoDate + 'T' + startUtc + ':00Z').getTime();
}

/**
 * Ticks a days/hours/mins/secs countdown into the elements with the given ids.
 * Calls onDone once when the target is reached.
 */
function runCountdown(target, ids, onDone) {
    const pad = n => String(Math.max(0, n)).padStart(2, '0');
    let interval;
    function tick() {
        const now = Date.now();
        let diff = Math.max(0, target - now);
        const days = Math.floor(diff / 86400000); diff -= days * 86400000;
        const hrs  = Math.floor(diff / 3600000);  diff -= hrs  * 3600000;
        const mins = Math.floor(diff / 60000);    diff -= mins * 60000;
        const secs = Math.floor(diff / 1000);
        document.getElementById(ids.days).textContent = pad(days);
        document.getElementById(ids.hours).textContent = pad(hrs);
        document.getElementById(ids.mins).textContent = pad(mins);
        document.getElementById(ids.secs).textContent = pad(secs);
        if (target - now <= 0) {
            clearInterval(interval);
            if (onDone) onDone();
        }
    }
    tick();
    interval = setInterval(tick, 1000);
}
