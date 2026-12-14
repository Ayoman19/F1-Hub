// Top-down racing: real F1 circuits or your own drawn tracks, time trial or a race against AI
// drivers from the 2026 grid, in a car from the Garage. Physics is a simplified single-track
// model tuned to real F1 numbers (power, drag, downforce-dependent grip, brakes).

// ---------- Car performance ----------
// power in kW. The top speed sets each car's drag area so power and drag balance exactly there.
const CAR_SPECS = {
    mercedes:    { name: 'Mercedes W17',    power: 790, topSpeed: 352, grip: 1.00,  brake: 1.00, colours: ['#27F4D2', '#111'] },
    redbull:     { name: 'Red Bull RB22',   power: 788, topSpeed: 351, grip: 0.995, brake: 1.00, colours: ['#3671C6', '#FFD12E'] },
    ferrari:     { name: 'Ferrari SF-26',   power: 786, topSpeed: 349, grip: 0.99,  brake: 1.00, colours: ['#E8002D', '#fff'] },
    mclaren:     { name: 'McLaren MCL40',   power: 782, topSpeed: 348, grip: 0.99,  brake: 1.00, colours: ['#FF8000', '#111'] },
    racingbulls: { name: 'Racing Bulls VCARB 03', power: 775, topSpeed: 345, grip: 0.97, brake: 0.98, colours: ['#6692FF', '#FF1801'] },
    alpine:      { name: 'Alpine A526',     power: 772, topSpeed: 343, grip: 0.965, brake: 0.98, colours: ['#0093CC', '#FF87BC'] },
    haas:        { name: 'Haas VF-26',      power: 766, topSpeed: 340, grip: 0.96,  brake: 0.97, colours: ['#B6BABD', '#DC0000'] },
    williams:    { name: 'Williams FW48',   power: 764, topSpeed: 339, grip: 0.955, brake: 0.97, colours: ['#64C4FF', '#001489'] },
    audi:        { name: 'Audi R26',        power: 760, topSpeed: 338, grip: 0.96,  brake: 0.97, colours: ['#c8c8c8', '#e10600'] },
    astonmartin: { name: 'Aston Martin AMR26', power: 752, topSpeed: 334, grip: 0.945, brake: 0.96, colours: ['#229971', '#fff'] },
    cadillac:    { name: 'Cadillac MAC-26', power: 745, topSpeed: 331, grip: 0.94,  brake: 0.96, colours: ['#1F3A60', '#fff'] },
    concept:     { name: 'Blank 2026 car',  power: 780, topSpeed: 346, grip: 0.985, brake: 0.99, colours: ['#d9dbe0', '#e10600'] },
};
const TEAM_TO_SPEC = {
    'Mercedes': 'mercedes', 'Red Bull': 'redbull', 'Ferrari': 'ferrari', 'McLaren': 'mclaren', 'Racing Bulls': 'racingbulls',
    'Alpine': 'alpine', 'Haas': 'haas', 'Williams': 'williams', 'Audi': 'audi', 'Aston Martin': 'astonmartin', 'Cadillac': 'cadillac',
};
const PHYS = {
    mass: 798, rho: 1.225, rolling: 0.8, g: 9.81,
    tractionG: 1.35,
    brakeLow: 26, brakeHigh: 48,
    wheelbase: 3.6,
    latBase: 1.9, latAero: 0.00055,    // lateral g = latBase + latAero·v²
};
for (const spec of Object.values(CAR_SPECS)) {
    spec.powerW = spec.power * 1000;
    const vTop = spec.topSpeed / 3.6;
    spec.cdA = (2 * spec.powerW / vTop - 2 * PHYS.mass * PHYS.rolling) / (PHYS.rho * vTop * vTop);
}
const AI_LEVELS = { easy: 0.88, medium: 0.94, hard: 0.99 };
const CAR_HALF = { l: 2.7, w: 0.95 };      // collision rectangle, metres
const WIDTH_SCALE = 1.4;                   // real circuits are drawn a touch wider than life so there's room to race

const SAMPLE_MS = 50;
const STORAGE = { tracks: 'f1hub.tracks', best: 'f1hub.best.', sprites: 'f1hub.carSprites', liveries: 'f1hub.liveries' };

// ---------- DOM ----------
const $ = id => document.getElementById(id);
const canvas = $('track'), ctx = canvas.getContext('2d');
const minimap = $('minimap'), mctx = minimap.getContext('2d');
const hud = $('hud'), menu = $('menu'), builderPanel = $('builder');
const params = new URLSearchParams(location.search);

// ---------- Helpers ----------
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const wrapAngle = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
function fmtTime(ms) {
    if (ms == null || !isFinite(ms)) return '—';
    const m = Math.floor(ms / 60000), s = (ms % 60000) / 1000;
    return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}
function fmtDelta(ms) { return (ms >= 0 ? '+' : '−') + (Math.abs(ms) / 1000).toFixed(2); }
function readJSON(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } }
function writeJSON(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { console.warn('storage', e); } }
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
function seededRandom(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const driverCode = name => (name === 'You' ? 'YOU' : name.trim().split(/\s+/).pop().replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase());

// ---------- Circuit decor ----------
// What each real circuit looks like from above. Positions are fractions of the lap from the
// start line in the driving direction; 'in' and 'out' are the inside/outside of the loop.
const THEMES = {
    default:     { ground: '#2f6b33', trees: 0.5,  tree: ['#1f4d26', '#25592c'], runoff: 'gravel', palms: false },
    monza:       { ground: '#2c6630', trees: 1.1,  tree: ['#1b4522', '#23552a'], runoff: 'gravel' },
    spa:         { ground: '#2a5f2f', trees: 1.2,  tree: ['#163d1c', '#1e4a24'], runoff: 'gravel' },
    suzuka:      { ground: '#2f6b33', trees: 0.85, tree: ['#1d4a24', '#27582d'], runoff: 'gravel' },
    sepang:      { ground: '#2f7a36', trees: 0.7,  tree: ['#2a6b2c', '#3b8a3a'], runoff: 'gravel', palms: true },
    interlagos:  { ground: '#357a3a', trees: 0.7,  tree: ['#1f5226', '#2a6630'], runoff: 'gravel' },
    melbourne:   { ground: '#2f6b33', trees: 0.6,  tree: ['#1f4d26', '#2e6a35'], runoff: 'gravel' },
    redbullring: { ground: '#3c7a3f', trees: 0.6,  tree: ['#1d4a24', '#2a5f2f'], runoff: 'gravel' },
    hungaroring: { ground: '#4c7f3c', trees: 0.5,  tree: ['#2a5a2a', '#356a30'], runoff: 'gravel' },
    silverstone: { ground: '#3d7a3a', trees: 0.15, tree: ['#2a5a2a', '#356a30'], runoff: 'asphalt' },
    montreal:    { ground: '#3b7a40', trees: 0.45, tree: ['#1f4d26', '#2e6a35'], runoff: 'asphalt' },
    zandvoort:   { ground: '#cdb97f', trees: 0.35, tree: ['#8a9a5b', '#7f8f50'], runoff: 'gravel' },
    bahrain:     { ground: '#c7ad73', trees: 0.12, tree: ['#5e8a3a', '#4f7a30'], runoff: 'asphalt', palms: true, night: true },
    yasmarina:   { ground: '#cbb27a', trees: 0.14, tree: ['#5e8a3a', '#4f7a30'], runoff: 'asphalt', palms: true, night: true },
    austin:      { ground: '#8f9450', trees: 0.25, tree: ['#5f7a35', '#6b8a3c'], runoff: 'asphalt' },
    mexico:      { ground: '#7f8c45', trees: 0.3,  tree: ['#4f6a30', '#5a7a35'], runoff: 'asphalt' },
    catalunya:   { ground: '#86904a', trees: 0.3,  tree: ['#4f6a30', '#5a7a35'], runoff: 'gravel' },
    shanghai:    { ground: '#637153', trees: 0.08, tree: ['#3d5a3a', '#486a44'], runoff: 'asphalt' },
    lusail:      { ground: '#c4aa70', trees: 0.1,  tree: ['#5e8a3a', '#4f7a30'], runoff: 'asphalt', palms: true, night: true },
    monaco:      { ground: '#a39f91', trees: 0.12, tree: ['#4e7a3c', '#5f8a45'], runoff: 'asphalt', city: true },
};
// features: water | stand | building | bridge | tower | wheel | stadium | diamond | banking | emoji | overpass | label
// paint: painted run-off colours for the corners inside the given lap ranges
// walls: tight concrete walls (street-style) over lap ranges, optional label
const DECOR = {
    yasmarina: {
        paint: { colour: '#7fc4da', hatch: '#e6f6fb', at: [[0.03, 0.11], [0.17, 0.33], [0.39, 0.47], [0.55, 0.71]] },
        features: [
            { type: 'water', from: 0.79, to: 0.98, side: 'in', d0: 16, d1: 130, label: 'YAS MARINA' },
            { type: 'bridge', at: 0.885, len: 64, colour: '#d9dcff', glow: '#b39cff', label: 'W HOTEL' },
            { type: 'stand', from: 0.94, to: 1.0, side: 'in', d0: 6, d1: 24 },
            { type: 'stand', from: 0.19, to: 0.27, side: 'out', d0: 14, d1: 30 },
        ],
    },
    mexico: {
        features: [
            { type: 'stadium', from: 0.80, to: 0.92, d0: 5, d1: 34, label: 'FORO SOL' },
            { type: 'diamond', at: 0.86, side: 'in', dist: 48, size: 20 },
            { type: 'stand', from: 0.0, to: 0.22, side: 'out', d0: 8, d1: 24 },
            { type: 'stand', from: 0.0, to: 0.22, side: 'in', d0: 30, d1: 44 },
            { type: 'label', at: 0.955, side: 'out', dist: 22, text: 'PERALTADA' },
        ],
    },
    monza: {
        features: [
            { type: 'banking', from: 0.16, to: 0.31, side: 'out', d0: 26, d1: 46, label: 'OLD BANKING' },
            { type: 'banking', from: 0.86, to: 0.995, side: 'out', d0: 26, d1: 46 },
            { type: 'stand', from: 0.0, to: 0.08, side: 'out', d0: 8, d1: 24 },
            { type: 'label', at: 0.92, side: 'in', dist: 24, text: 'PARABOLICA' },
            { type: 'label', at: 0.45, side: 'out', dist: 26, text: 'LESMO' },
        ],
    },
    spa: {
        features: [
            { type: 'label', at: 0.115, side: 'out', dist: 26, text: 'EAU ROUGE' },
            { type: 'label', at: 0.13, side: 'in', dist: 26, text: 'RAIDILLON' },
            { type: 'label', at: 0.22, side: 'in', dist: 24, text: 'KEMMEL' },
            { type: 'label', at: 0.52, side: 'out', dist: 26, text: 'POUHON' },
            { type: 'label', at: 0.86, side: 'out', dist: 26, text: 'BLANCHIMONT' },
            { type: 'stand', from: 0.0, to: 0.05, side: 'out', d0: 8, d1: 22 },
        ],
    },
    silverstone: {
        features: [
            { type: 'building', from: 0.93, to: 0.06, side: 'in', d0: 12, d1: 36, colour: '#9fa3b5', label: 'THE WING' },
            { type: 'stand', from: 0.41, to: 0.49, side: 'out', d0: 8, d1: 22 },
            { type: 'stand', from: 0.41, to: 0.49, side: 'in', d0: 8, d1: 22 },
            { type: 'label', at: 0.59, side: 'out', dist: 28, text: 'MAGGOTTS · BECKETTS' },
            { type: 'label', at: 0.50, side: 'out', dist: 26, text: 'COPSE' },
            { type: 'label', at: 0.78, side: 'out', dist: 26, text: 'STOWE' },
        ],
    },
    suzuka: {
        features: [
            { type: 'wheel', at: 0.03, side: 'out', dist: 70, r: 26 },
            { type: 'label', at: 0.93, side: 'out', dist: 24, text: '130R' },
            { type: 'label', at: 0.62, side: 'in', dist: 26, text: 'SPOON' },
            { type: 'stand', from: 0.0, to: 0.06, side: 'out', d0: 8, d1: 22 },
        ],
    },
    bahrain: {
        features: [
            { type: 'tower', at: 0.03, side: 'in', dist: 44, r: 9, colour: '#d8d2c0', label: 'SAKHIR TOWER' },
            { type: 'stand', from: 0.0, to: 0.08, side: 'out', d0: 8, d1: 24 },
        ],
    },
    austin: {
        paint: { stripes: ['#d61f26', '#ffffff', '#1f4fa3'], at: [[0.04, 0.10], [0.12, 0.26]] },
        features: [
            { type: 'tower', at: 0.88, side: 'in', dist: 62, r: 12, colour: '#e8e8ee', ring: ['#d61f26', '#1f4fa3'], label: 'TOWER' },
            { type: 'stand', from: 0.0, to: 0.06, side: 'out', d0: 8, d1: 26 },
            { type: 'stand', from: 0.05, to: 0.10, side: 'out', d0: 14, d1: 30 },
            { type: 'label', at: 0.07, side: 'in', dist: 22, text: 'T1 · BIG RED' },
            { type: 'label', at: 0.47, side: 'out', dist: 24, text: 'HAIRPIN' },
        ],
    },
    sepang: {
        features: [
            { type: 'building', from: 0.0, to: 0.12, side: 'in', d0: 8, d1: 38, colour: '#2f8f8a', scallops: '#e6f4f3', label: 'GRANDSTAND' },
            { type: 'label', at: 0.5, side: 'out', dist: 24, text: 'BERJAYA TIOMAN' },
        ],
    },
    interlagos: {
        features: [
            { type: 'water', from: 0.42, to: 0.6, side: 'in', d0: 50, d1: 130 },
            { type: 'stand', from: 0.9, to: 1.0, side: 'out', d0: 8, d1: 24 },
            { type: 'stand', from: 0.0, to: 0.08, side: 'out', d0: 8, d1: 24 },
            { type: 'label', at: 0.10, side: 'out', dist: 24, text: 'S DO SENNA' },
        ],
    },
    shanghai: {
        features: [
            { type: 'bridge', at: 0.975, len: 30, colour: '#b9bfd6', label: 'WING' },
            { type: 'bridge', at: 0.03, len: 30, colour: '#b9bfd6' },
            { type: 'stand', from: 0.94, to: 0.06, side: 'out', d0: 8, d1: 30 },
            { type: 'stand', from: 0.76, to: 0.88, side: 'out', d0: 10, d1: 30 },
            { type: 'water', from: 0.95, to: 0.07, side: 'in', d0: 40, d1: 130 },
            { type: 'label', at: 0.08, side: 'out', dist: 26, text: 'THE SNAIL' },
        ],
    },
    montreal: {
        walls: [[0.0, 0.52, 2.5], [0.56, 1.0, 2.5]],
        features: [
            { type: 'water', from: 0.57, to: 0.90, side: 'in', d0: 14, d1: 120, label: 'OLYMPIC BASIN' },
            { type: 'water', from: 0.95, to: 0.07, side: 'in', d0: 34, d1: 120 },
            { type: 'label', at: 0.975, side: 'out', dist: 6, text: 'WALL OF CHAMPIONS', wall: true },
            { type: 'label', at: 0.04, side: 'in', dist: 20, text: 'SENNA S' },
            { type: 'stand', from: 0.55, to: 0.60, side: 'out', d0: 8, d1: 22 },
        ],
    },
    hungaroring: { features: [{ type: 'stand', from: 0.0, to: 0.1, side: 'out', d0: 8, d1: 24 }] },
    redbullring: {
        features: [
            { type: 'emoji', at: 0.13, side: 'in', dist: 95, text: '🐂', size: 40, plinth: 24 },
            { type: 'stand', from: 0.0, to: 0.07, side: 'out', d0: 8, d1: 24 },
            { type: 'stand', from: 0.08, to: 0.13, side: 'out', d0: 14, d1: 28 },
            { type: 'label', at: 0.08, side: 'out', dist: 32, text: 'NIKI LAUDA KURVE' },
        ],
    },
    catalunya: { features: [{ type: 'stand', from: 0.0, to: 0.12, side: 'out', d0: 8, d1: 28 }, { type: 'stand', from: 0.22, to: 0.27, side: 'out', d0: 14, d1: 30 }] },
    zandvoort: {
        standColour: '#ff7a00',
        features: [
            { type: 'banking', from: 0.17, to: 0.23, side: 'out', inset: true, label: 'HUGENHOLTZ' },
            { type: 'banking', from: 0.93, to: 0.995, side: 'out', inset: true, label: 'LUYENDYK' },
            { type: 'stand', from: 0.0, to: 0.08, side: 'out', d0: 8, d1: 26 },
            { type: 'stand', from: 0.02, to: 0.07, side: 'in', d0: 14, d1: 28 },
            { type: 'label', at: 0.04, side: 'out', dist: 30, text: 'TARZAN' },
        ],
    },
    melbourne: {
        walls: [[0.44, 0.80, 2.5]],
        features: [
            { type: 'water', from: 0.44, to: 0.82, side: 'in', d0: 12, d1: 240, label: 'ALBERT PARK LAKE' },
            { type: 'stand', from: 0.0, to: 0.06, side: 'out', d0: 8, d1: 24 },
        ],
    },
    lusail: {
        features: [
            { type: 'stand', from: 0.0, to: 0.12, side: 'out', d0: 8, d1: 30 },
            { type: 'building', from: 0.93, to: 0.04, side: 'in', d0: 32, d1: 60, colour: '#6b6b7a', label: 'PADDOCK' },
        ],
    },
    monaco: {
        walls: [[0.0, 1.0, 1.2]],
        features: [
            { type: 'water', from: 0.60, to: 0.92, side: 'in', d0: 10, d1: 70, label: 'PORT HERCULE' },
            { type: 'bridge', at: 0.525, len: 280, colour: '#5c5c68', label: 'TUNNEL' },
            { type: 'label', at: 0.215, side: 'out', dist: 20, text: 'CASINO' },
            { type: 'label', at: 0.33, side: 'out', dist: 14, text: 'FAIRMONT HAIRPIN' },
            { type: 'label', at: 0.80, side: 'in', dist: 14, text: 'PISCINE' },
            { type: 'stand', from: 0.66, to: 0.72, side: 'in', d0: 4, d1: 16 },
        ],
    },
};
const themeFor = track => THEMES[track.id] || THEMES.default;
const decorFor = track => DECOR[track.id] || {};
DECOR.interlagos.pitSide = 'out';          // the one circuit here whose pits sit outside the loop
for (const id of ['silverstone', 'hungaroring', 'redbullring', 'catalunya', 'spa', 'zandvoort']) (DECOR[id] ||= {}).fields = true;

// Official corner names, used when the detector finds exactly the official number of corners.
// radius: corners are where the bend radius drops below this (tuned per circuit so counts line up).
const CORNERS = {
    monza:       { radius: 110, smooth: 4, names: ['Rettifilo', 'Rettifilo', 'Curva Grande', 'Roggia', 'Roggia', 'Lesmo 1', 'Lesmo 2', 'Ascari', 'Ascari', 'Ascari', 'Parabolica'] },
    silverstone: { radius: 120, smooth: 5, names: ['Abbey', 'Farm', 'Village', 'The Loop', 'Aintree', 'Brooklands', 'Luffield', 'Woodcote', 'Copse', 'Maggotts', 'Maggotts', 'Becketts', 'Becketts', 'Chapel', 'Stowe', 'Vale', 'Club', 'Club'] },
    suzuka:      { radius: 110, smooth: 5, names: ['First Curve', 'First Curve', 'S Curves', 'S Curves', 'S Curves', 'S Curves', 'Dunlop', 'Degner 1', 'Degner 2', '', 'Hairpin', '200R', 'Spoon', 'Spoon', '130R', 'Casio Triangle', 'Casio Triangle', 'Last Curve'] },
    austin:      { radius: 90, smooth: 7, names: ['Big Red', '', 'Esses', 'Esses', 'Esses', 'Esses', '', '', '', '', 'Hairpin', '', '', '', '', 'Triple Right', 'Triple Right', 'Triple Right', '', ''] },
    mexico:      { radius: 90, smooth: 6, names: ['', '', '', 'Ese Moises Solana', '', '', 'Esses', 'Esses', 'Esses', 'Esses', 'Esses', 'Stadium', 'Stadium', 'Stadium', 'Stadium', 'Foro Sol', 'Peraltada'] },
    melbourne:   { radius: 90, smooth: 5, names: ['Jones', 'Brabham', 'Whiteford', '', '', 'Lakeside', 'Lakeside', 'Lakeside', 'Lakeside', 'Lakeside', 'Lakeside', 'Stewart', 'Hill', 'Prost'] },
    hungaroring: { radius: 130, smooth: 5, names: ['Piquet', 'Hamilton', '', 'Mansell', '', '', '', '', '', '', 'Alesi', 'Schumacher', 'Senna', ''] },
    interlagos:  { radius: 110, smooth: 7, names: ['S do Senna', 'S do Senna', 'Curva do Sol', 'Descida do Lago', 'Descida do Lago', 'Ferradura', 'Laranja', 'Pinheirinho', 'Bico de Pato', 'Mergulho', 'Junção', 'Subida dos Boxes', '', '', 'Arquibancadas'] },
    shanghai:    { radius: 140, smooth: 5, names: ['Snail', 'Snail', 'Snail', 'Snail', '', '', '', '', '', '', '', '', '', 'Hairpin', '', ''] },
    spa:         { radius: 140, smooth: 5, names: ['La Source', 'Eau Rouge', 'Eau Rouge', 'Raidillon', 'Les Combes', 'Les Combes', 'Malmedy', 'Bruxelles', '', 'Pouhon', 'Pouhon', 'Fagnes', 'Fagnes', 'Stavelot', 'Paul Frère', 'Blanchimont', 'Blanchimont', 'Bus Stop', 'Bus Stop'] },
    redbullring: { radius: 140, smooth: 5, names: ['Niki Lauda', '', 'Remus', 'Schlossgold', '', 'Rauch', 'Würth', '', 'Jochen Rindt', 'Red Bull Mobile'] },
    catalunya:   { radius: 120, smooth: 8, names: ['Elf', 'Renault', '', 'Repsol', 'Seat', '', 'Würth', '', 'Campsa', 'La Caixa', '', 'Banc Sabadell', '', 'New Holland'] },
    zandvoort:   { radius: 130, smooth: 5, names: ['Tarzan', 'Gerlach', 'Hugenholtz', 'Hunserug', '', 'Slotemaker', 'Scheivlak', 'Masters', '', 'Hans Ernst', '', 'Kumho', '', 'Arie Luyendyk'] },
    montreal:    { radius: 120, smooth: 5, names: ['Senna S', 'Senna S', '', '', '', '', '', '', '', "L'Épingle", '', '', 'Wall of Champions', 'Wall of Champions'] },
    bahrain:     { radius: 100, smooth: 7, names: ['Schumacher', '', '', '', '', '', '', '', '', '', '', '', '', '', ''] },
    sepang:      { radius: 100, smooth: 6, names: ['', '', '', 'Langkawi', 'Genting', 'Genting', 'KLIA', 'KLIA', 'Berjaya Tioman', '', '', '', '', 'Sunway Lagoon', ''] },
    lusail:      { radius: 230, smooth: 8, names: ['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''] },
    monaco:      { radius: 80, smooth: 8, names: ['Sainte Dévote', 'Beau Rivage', 'Massenet', 'Casino', 'Mirabeau Haute', 'Fairmont Hairpin', 'Mirabeau Bas', 'Portier', 'Tunnel', 'Nouvelle Chicane', 'Nouvelle Chicane', 'Tabac', 'Louis Chiron', 'Piscine', 'Piscine', 'Piscine', 'Rascasse', 'Rascasse', 'Anthony Noghès'] },
    yasmarina:   { radius: 90, smooth: 7, names: ['', '', '', '', 'Hairpin', '', '', '', '', '', '', '', '', '', '', 'Marina'] },
};

// ---------- Track geometry ----------
function catmull(a, b, c, d, t) {
    return 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
}

/** Closed Catmull-Rom resample of [[x, y, wRight, wLeft], …] to roughly `spacing` metres between points. */
function resample(points, spacing) {
    const n = points.length, out = [];
    for (let i = 0; i < n; i++) {
        const p0 = points[(i - 1 + n) % n], p1 = points[i], p2 = points[(i + 1) % n], p3 = points[(i + 2) % n];
        const k = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / spacing));
        for (let j = 0; j < k; j++) {
            const t = j / k;
            out.push([catmull(p0[0], p1[0], p2[0], p3[0], t), catmull(p0[1], p1[1], p2[1], p3[1], t), lerp(p1[2], p2[2], t), lerp(p1[3], p2[3], t)]);
        }
    }
    return out;
}

/** Everything the game needs about a circuit, from a centreline definition. */
function buildTrack(def) {
    const pts = resample(def.points, 3);
    const n = pts.length, scale = def.custom ? 1 : WIDTH_SCALE;
    const x = new Float64Array(n), y = new Float64Array(n), wr = new Float64Array(n), wl = new Float64Array(n);
    const nx = new Float64Array(n), ny = new Float64Array(n), s = new Float64Array(n), seg = new Float64Array(n);
    const curv = new Float64Array(n), curvS = new Float64Array(n);
    pts.forEach((p, i) => { x[i] = p[0]; y[i] = p[1]; wr[i] = p[2] * scale; wl[i] = p[3] * scale; });
    let L = 0, area = 0;
    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        seg[i] = Math.hypot(x[j] - x[i], y[j] - y[i]);
        s[i] = L;
        L += seg[i];
        area += x[i] * y[j] - x[j] * y[i];
    }
    for (let i = 0; i < n; i++) {
        const h = (i - 1 + n) % n, j = (i + 1) % n;
        const tx = x[j] - x[h], ty = y[j] - y[h], len = Math.hypot(tx, ty) || 1;
        nx[i] = -ty / len; ny[i] = tx / len;                       // unit normal to the LEFT of travel
        const a1 = Math.atan2(y[i] - y[h], x[i] - x[h]), a2 = Math.atan2(y[j] - y[i], x[j] - x[i]);
        curv[i] = wrapAngle(a2 - a1) / ((seg[h] + seg[i]) / 2 || 1);
    }
    // Corners: runs of tight curvature, split where the bend changes direction (so a chicane is two corners)
    const cfg = CORNERS[def.id] || { radius: 110, smooth: 4, names: [] };
    const sm = cfg.smooth || 4;
    for (let i = 0; i < n; i++) {
        let sum = 0;
        for (let k = -sm; k <= sm; k++) sum += curv[(i + k + n) % n];
        curvS[i] = sum / (2 * sm + 1);
    }
    const th = 1 / cfg.radius, pieces = [];
    let start = -1, sign = 0;
    for (let i = 0; i <= n; i++) {
        const v = i < n ? curvS[i] : 0, on = Math.abs(v) > th, sg = Math.sign(v);
        if (on && start < 0) { start = i; sign = sg; }
        else if (start >= 0 && (!on || sg !== sign)) { pieces.push({ a: start, b: i, dir: sign }); start = on ? i : -1; sign = sg; }
    }
    const corners = [];
    for (const c of pieces) {
        const last = corners[corners.length - 1];
        if (last && last.dir === c.dir && c.a - last.b <= 2) last.b = c.b; else corners.push({ ...c });
    }
    for (let k = corners.length - 1; k >= 0; k--) if (corners[k].b - corners[k].a < 3) corners.splice(k, 1);
    const names = cfg.names.length === corners.length ? cfg.names : [];
    const cornerOf = new Int16Array(n).fill(-1);
    corners.forEach((c, k) => {
        c.peak = Math.max(...Array.from(curvS.subarray(c.a, c.b)).map(Math.abs));
        c.name = names[k] || '';
        c.label = 'T' + (k + 1) + (c.name ? ' · ' + c.name : '');
        for (let i = c.a - 8; i < c.b + 4; i++) cornerOf[(i + n) % n] = k;
    });
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, maxW = 0;
    for (let i = 0; i < n; i++) {
        minX = Math.min(minX, x[i]); maxX = Math.max(maxX, x[i]); minY = Math.min(minY, y[i]); maxY = Math.max(maxY, y[i]);
        maxW = Math.max(maxW, wl[i], wr[i]);
    }
    const track = { id: def.id, name: def.name, country: def.country, custom: !!def.custom, n, x, y, wr, wl, nx, ny, s, seg, curv, curvS, L,
        corners, cornerOf, kerbs: corners.map(c => [c.a, c.b]), interior: area > 0 ? 1 : -1, maxW,
        bounds: { minX, minY, maxX, maxY }, sectors: [L / 3, 2 * L / 3], profiles: new Map() };
    buildBarriers(track);
    track.scenery = buildScenery(track);
    return track;
}

const wrapS = (track, s) => ((s % track.L) + track.L) % track.L;
const fracIndex = (track, f) => indexAt(track, wrapS(track, f * track.L));

function indexAt(track, s) {
    const { s: S, n } = track;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (S[mid] <= s) lo = mid; else hi = mid; }
    return lo;
}

/** Closest point on the centreline; searches near `hint` when given, otherwise the whole lap. */
function project(track, px, py, hint) {
    const { n, x, y } = track;
    const range = hint == null ? Math.ceil(n / 2) : 60;
    const base = hint == null ? 0 : hint;
    let bi = 0, bt = 0, bd = Infinity, bqx = 0, bqy = 0;
    for (let k = -range; k <= range; k++) {
        const i = ((base + k) % n + n) % n, j = (i + 1) % n;
        const ax = x[i], ay = y[i], dx = x[j] - ax, dy = y[j] - ay;
        const len2 = dx * dx + dy * dy || 1;
        const t = clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1);
        const qx = ax + dx * t, qy = ay + dy * t;
        const d2 = (px - qx) ** 2 + (py - qy) ** 2;
        if (d2 < bd) { bd = d2; bi = i; bt = t; bqx = qx; bqy = qy; }
    }
    const j = (bi + 1) % n;
    const tx = x[j] - x[bi], ty = y[j] - y[bi], tl = Math.hypot(tx, ty) || 1;
    const lat = (tx * (py - bqy) - ty * (px - bqx)) / tl;          // + = left of the centreline
    return { i: bi, t: bt, lat, s: track.s[bi] + bt * track.seg[bi], qx: bqx, qy: bqy,
        wl: lerp(track.wl[bi], track.wl[j], bt), wr: lerp(track.wr[bi], track.wr[j], bt), heading: Math.atan2(ty, tx),
        nx: -ty / tl, ny: tx / tl };
}

/** How far from the centreline the barrier is on each side, per point, and what kind it is. */
function buildBarriers(track) {
    const { n, wl, wr, L, s, interior } = track;
    const decor = decorFor(track);
    const barL = new Float64Array(n), barR = new Float64Array(n), kind = new Uint8Array(n);   // 0 armco, 1 tecpro, 2 wall
    const inCorner = new Uint8Array(n);
    for (const c of track.corners) for (let i = c.a - 6; i < c.b + 6; i++) inCorner[(i + n) % n] = 1;
    for (let i = 0; i < n; i++) {
        const extra = inCorner[i] ? 17 : 9;
        barL[i] = wl[i] + extra; barR[i] = wr[i] + extra;
        kind[i] = inCorner[i] ? 1 : 0;
    }
    for (const [f0, f1, dist] of decor.walls || []) {
        const i0 = fracIndex(track, f0), i1 = fracIndex(track, f1);
        for (let i = i0; i !== i1; i = (i + 1) % n) { barL[i] = wl[i] + dist; barR[i] = wr[i] + dist; kind[i] = 2; }
    }
    track.barL = barL; track.barR = barR; track.barKind = kind;
}

// ---------- Scenery ----------
function buildScenery(track) {
    const { n, x, y, nx, ny, wl, wr, L, interior, bounds } = track;
    const theme = themeFor(track), decor = decorFor(track);
    const CELL = 40, hash = new Map();
    const key = (cx, cy) => cx + ',' + cy;
    for (let i = 0; i < n; i += 2) {
        const k = key(Math.floor(x[i] / CELL), Math.floor(y[i] / CELL));
        if (!hash.has(k)) hash.set(k, []);
        hash.get(k).push(i);
    }
    const distToTrack = (px, py) => {
        const cx = Math.floor(px / CELL), cy = Math.floor(py / CELL);
        let best = Infinity;
        for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
            const list = hash.get(key(cx + a, cy + b));
            if (list) for (const i of list) best = Math.min(best, Math.hypot(x[i] - px, y[i] - py) - Math.max(wl[i], wr[i]));
        }
        return best;
    };
    const sideSign = side => side === 'in' ? interior : side === 'out' ? -interior : side === 'left' ? 1 : -1;
    const band = (f0, f1, side, d0, d1) => {
        const sg = sideSign(side);
        const poly = [], i0 = fracIndex(track, f0);
        const len = wrapS(track, (f1 - f0) * L) || L;
        const steps = Math.ceil(len / 3);
        for (let k = 0; k <= steps; k++) { const i = (i0 + k) % n; const w = sg > 0 ? wl[i] : wr[i]; poly.push([x[i] + sg * nx[i] * (w + d0), y[i] + sg * ny[i] * (w + d0)]); }
        for (let k = steps; k >= 0; k--) { const i = (i0 + k) % n; const w = sg > 0 ? wl[i] : wr[i]; poly.push([x[i] + sg * nx[i] * (w + d1), y[i] + sg * ny[i] * (w + d1)]); }
        return poly;
    };
    const pointAt = (f, side, dist) => {
        const i = fracIndex(track, f), sg = sideSign(side), w = sg > 0 ? wl[i] : wr[i];
        return { x: x[i] + sg * nx[i] * (w + dist), y: y[i] + sg * ny[i] * (w + dist), i };
    };
    // Trees in a band around the circuit, culled per 100 m cell when drawing; none on water
    const waterPolys = (decor.features || []).filter(f => f.type === 'water').map(f => band(f.from, f.to, f.side, f.d0, f.d1));
    const rand = seededRandom(track.id.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
    const trees = new Map();
    const count = Math.round(theme.trees * 3200), pad = 200;
    for (let k = 0; k < count; k++) {
        const px = lerp(bounds.minX - pad, bounds.maxX + pad, rand()), py = lerp(bounds.minY - pad, bounds.maxY + pad, rand());
        const d = distToTrack(px, py);
        if (d < 20 || d > 240) continue;
        if (waterPolys.some(poly => pointInPoly(px, py, poly))) continue;
        const r = theme.palms ? 3 + rand() * 2.5 : 2.5 + rand() * 4;
        const ck = key(Math.floor(px / 100), Math.floor(py / 100));
        if (!trees.has(ck)) trees.set(ck, []);
        trees.get(ck).push([px, py, r, rand() < 0.5 ? 0 : 1]);
    }
    // Run-off outside each corner, with optional paint
    const paint = decor.paint;
    const runoffs = track.corners.map(c => {
        const side = -c.dir, frac = s2f(track, track.s[c.a]);
        const painted = paint && paint.at.some(([a, b]) => frac >= a && frac <= b);
        return { a: c.a, b: c.b, side, painted };
    });
    // Pit complex along the start straight with a grandstand opposite, the grid boxes, the paddock behind the pits
    const pitSide = decor.pitSide || 'in', standSide = pitSide === 'in' ? 'out' : 'in';
    const pits = { lane: band(-330 / L, 140 / L, pitSide, 2.5, 9), building: band(-300 / L, 110 / L, pitSide, 11, 30), stand: band(-260 / L, 60 / L, standSide, 6, 24),
        wall: band(-300 / L, 110 / L, pitSide, 1.6, 2.4), side: sideSign(pitSide) };
    const grid = [];
    for (let k = 0; k < 20; k++) {
        const i = indexAt(track, wrapS(track, -14 - 9 * k)), lat = (k % 2 ? -1 : 1) * 2.8;
        grid.push({ x: x[i] + nx[i] * lat, y: y[i] + ny[i] * lat, h: Math.atan2(y[(i + 1) % n] - y[i], x[(i + 1) % n] - x[i]) });
    }
    const paddock = [];
    const teamColours = Object.values(CAR_SPECS).map(s => s.colours[0]);
    for (let k = 0; k < 11; k++) {
        const i = indexAt(track, wrapS(track, -280 + k * 34)), sg = sideSign(pitSide), w = sg > 0 ? wl[i] : wr[i];
        const h = Math.atan2(y[(i + 1) % n] - y[i], x[(i + 1) % n] - x[i]);
        paddock.push({ x: x[i] + sg * nx[i] * (w + 40), y: y[i] + sg * ny[i] * (w + 40), h, colour: teamColours[k % teamColours.length] });
    }
    const gantryI = indexAt(track, 3);
    const gantry = { x: x[gantryI], y: y[gantryI], nx: nx[gantryI], ny: ny[gantryI], wl: wl[gantryI], wr: wr[gantryI] };
    const carPark = (() => {
        const i = indexAt(track, wrapS(track, -160)), sg = sideSign(standSide), w = sg > 0 ? wl[i] : wr[i];
        const h = Math.atan2(y[(i + 1) % n] - y[i], x[(i + 1) % n] - x[i]);
        return { x: x[i] + sg * nx[i] * (w + 52), y: y[i] + sg * ny[i] * (w + 52), h, cars: Array.from({ length: 60 }, (_, k) => [(k % 12) * 5 - 27, Math.floor(k / 12) * 7 - 14, teamColours[(k * 7) % teamColours.length]]) };
    })();
    // City blocks packed around a street circuit, in Riviera creams and terracottas
    const buildings = [];
    if (theme.city) for (let k = 0; k < 2600; k++) {
        const px = lerp(bounds.minX - 150, bounds.maxX + 150, rand()), py = lerp(bounds.minY - 150, bounds.maxY + 150, rand());
        const d = distToTrack(px, py);
        if (d < 7 || d > 190) continue;
        if (waterPolys.some(poly => pointInPoly(px, py, poly))) continue;
        buildings.push({ x: px, y: py, w: 10 + rand() * 22, h: 8 + rand() * 18, a: rand() * Math.PI,
            c: ['#e9dcc4', '#dcc9a8', '#c9a98a', '#d6b89a', '#e4d4bd', '#b8a58c'][Math.floor(rand() * 6)] });
    }
    // Farmland patchwork around rural circuits
    const fields = [];
    if (decor.fields) for (let k = 0; k < 90; k++) {
        const px = lerp(bounds.minX - pad, bounds.maxX + pad, rand()), py = lerp(bounds.minY - pad, bounds.maxY + pad, rand());
        if (distToTrack(px, py) < 45) continue;
        fields.push({ x: px, y: py, w: 60 + rand() * 160, h: 40 + rand() * 120, a: rand() * Math.PI, c: ['rgba(255,230,120,0.18)', 'rgba(90,160,60,0.18)', 'rgba(170,140,80,0.16)', 'rgba(60,120,50,0.2)'][Math.floor(rand() * 4)] });
    }
    const stands = track.corners.slice().sort((a, b) => b.peak - a.peak).slice(0, 3)
        .map(c => band(s2f(track, track.s[c.a] - 20), s2f(track, track.s[Math.min(c.b, n - 1)] + 20), c.dir > 0 ? 'right' : 'left', 16, 30));
    const labels = track.corners.map(c => {
        const i = Math.floor((c.a + c.b) / 2) % n, side = -c.dir, w = side > 0 ? wl[i] : wr[i];
        return { text: c.label, x: x[i] + side * nx[i] * (w + 8), y: y[i] + side * ny[i] * (w + 8) };
    });
    // Decor features resolved to world geometry
    const features = (decor.features || []).map(f => {
        const out = { ...f };
        if (f.type === 'water' || f.type === 'stand' || f.type === 'building') out.poly = band(f.from, f.to, f.side, f.d0, f.d1);
        if (f.type === 'stadium') { out.polyL = band(f.from, f.to, 'left', f.d0, f.d1); out.polyR = band(f.from, f.to, 'right', f.d0, f.d1); }
        if (f.type === 'banking') out.poly = f.inset ? band(f.from, f.to, f.side, -Math.max(...Array.from(wl)) * 0.55, -0.4) : band(f.from, f.to, f.side, f.d0, f.d1);
        if (f.type === 'bridge' || f.type === 'overpass') {
            const i0 = fracIndex(track, f.at - (f.len / 2) / L), steps = Math.ceil(f.len / 3);
            const d = f.type === 'bridge' ? 18 : 0.3;
            const poly = [];
            for (let k = 0; k <= steps; k++) { const i = (i0 + k) % n; poly.push([x[i] + nx[i] * (wl[i] + d), y[i] + ny[i] * (wl[i] + d)]); }
            for (let k = steps; k >= 0; k--) { const i = (i0 + k) % n; poly.push([x[i] - nx[i] * (wr[i] + d), y[i] - ny[i] * (wr[i] + d)]); }
            out.poly = poly;
            out.i0 = i0; out.steps = steps;
        }
        if (f.type === 'tower' || f.type === 'wheel' || f.type === 'emoji' || f.type === 'diamond' || f.type === 'label') {
            const p = pointAt(f.at, f.side, f.dist);
            out.x = p.x; out.y = p.y;
            if (f.type === 'diamond') { const i = p.i; out.angle = Math.atan2(ny[i], nx[i]); }
        }
        if (f.label && !out.x) {
            const mid = f.from != null ? pointAt((f.from + (wrapS(track, (f.to - f.from) * L) / L) / 2) % 1, f.side || 'in', (f.d0 + f.d1) / 2) : pointAt(f.at, 'in', 0);
            out.lx = mid.x; out.ly = mid.y;
        }
        return out;
    });
    // A figure-eight (Suzuka) crosses itself: the later section of track runs over a bridge
    const cross = findCrossover(track);
    if (cross) {
        const i0 = (cross.upper - 7 + n) % n, steps = 14, poly = [];
        for (let k = 0; k <= steps; k++) { const i = (i0 + k) % n; poly.push([x[i] + nx[i] * (wl[i] + 0.3), y[i] + ny[i] * (wl[i] + 0.3)]); }
        for (let k = steps; k >= 0; k--) { const i = (i0 + k) % n; poly.push([x[i] - nx[i] * (wr[i] + 0.3), y[i] - ny[i] * (wr[i] + 0.3)]); }
        features.push({ type: 'overpass', poly, i0, steps });
    }
    // Floodlights for night races: a pole every ~140 m on the outside
    const lights = [];
    if (theme.night) for (let sPos = 0; sPos < L; sPos += 140) {
        const i = indexAt(track, sPos), sg = -interior, w = sg > 0 ? wl[i] : wr[i];
        lights.push([x[i] + sg * nx[i] * (w + 6), y[i] + sg * ny[i] * (w + 6)]);
    }
    // Barrier polylines (every 2nd point), split by kind so each can be styled
    const barriers = [];
    for (const side of [1, -1]) {
        let run = null;
        for (let i = 0; i <= n; i += 2) {
            const k = i % n, kind = track.barKind[k];
            const d = side > 0 ? track.barL[k] : track.barR[k];
            const px = x[k] + side * nx[k] * d, py = y[k] + side * ny[k] * d;
            if (!run || run.kind !== kind) { run = { kind, pts: [] }; barriers.push(run); }
            run.pts.push(px, py);
        }
    }
    return { theme, decor, trees, runoffs, pits, grid, paddock, gantry, carPark, fields, buildings, stands, labels, features, lights, barriers, standColour: decor.standColour || '#4b4b60' };
}

const s2f = (track, s) => wrapS(track, s) / track.L;

/** First self-intersection of the centreline, as the two segment indices involved (lower = earlier in the lap). */
function findCrossover(track) {
    const { n, x, y } = track, step = 2;
    for (let i = 0; i < n; i += step) {
        const ax = x[i], ay = y[i], bx = x[(i + step) % n], by = y[(i + step) % n];
        for (let j = i + 24; j < n - 24 + (i > 24 ? 24 : 0); j += step) {
            const cx = x[j], cy = y[j], dx = x[(j + step) % n], dy = y[(j + step) % n];
            if (Math.max(ax, bx) < Math.min(cx, dx) || Math.max(cx, dx) < Math.min(ax, bx) || Math.max(ay, by) < Math.min(cy, dy) || Math.max(cy, dy) < Math.min(ay, by)) continue;
            const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
            const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx), d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
            if (d1 * d2 < 0 && d3 * d4 < 0) return { lower: i, upper: j };
        }
    }
    return null;
}

function pointInPoly(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j];
        if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
}

// ---------- Vehicle physics (shared by the player and the AI) ----------
function aLatMax(v, spec, onTrack, damage = 0) {
    const a = PHYS.g * (PHYS.latBase + PHYS.latAero * v * v) * spec.grip * (1 - 0.15 * damage);
    return onTrack ? a : Math.min(a, PHYS.g * 0.55);
}

/** Steering lock such that full input asks ~130% of the available grip — enough to provoke a slide, not a spin. */
function steerLock(v, latMax) {
    if (v < 4) return 0.6;
    return Math.min(0.6, Math.atan(1.3 * latMax * PHYS.wheelbase / (v * v)));
}

function makeVehicle(specKey) {
    return { spec: CAR_SPECS[specKey] || CAR_SPECS.concept, specKey, x: 0, y: 0, h: 0, v: 0, vLat: 0, hint: null, p: null,
        onTrack: true, slip: 0, laps: -1, prevS: 0, ctrl: { throttle: 0, brake: 0, steer: 0 }, finished: false, finishTime: null,
        lineOffset: 0, damage: 0, lapStart: null, lastLap: null, bestLap: null, cpLast: -1, cpTimes: new Map(), hitFlash: 0,
        w: 0, spinning: false, damageSide: Math.random() < 0.5 ? -1 : 1 };
}

function placeVehicle(track, c, s, lat) {
    const i = indexAt(track, wrapS(track, s)), j = (i + 1) % track.n;
    c.x = track.x[i] + track.nx[i] * lat;
    c.y = track.y[i] + track.ny[i] * lat;
    c.h = Math.atan2(track.y[j] - track.y[i], track.x[j] - track.x[i]);
    c.v = c.vLat = c.slip = 0;
    c.hint = i;
    c.p = project(track, c.x, c.y, i);
    c.prevS = c.p.s;
    c.laps = -1;
    c.finished = false; c.finishTime = null;
}

const skids = [];
function stepVehicle(c, track, dt, now) {
    const { spec, ctrl } = c;
    const p = project(track, c.x, c.y, c.hint);
    c.hint = p.i;
    c.p = p;
    c.onTrack = p.lat >= 0 ? p.lat <= p.wl + 0.7 : -p.lat <= p.wr + 0.7;
    const v = c.v, av = Math.abs(v);
    const gripK = c.onTrack ? 1 : 0.35;
    const dmg = c.damage;

    // Barriers: hitting one scrubs speed, bounces the car back and costs damage
    const barrier = p.lat >= 0 ? track.barL[p.i] : track.barR[p.i];
    if (Math.abs(p.lat) > barrier - 1.0) {
        const sg = Math.sign(p.lat) || 1;
        const impact = Math.abs(c.vLat) + av * Math.abs(Math.sin(wrapAngle(c.h - p.heading)));
        c.x = p.qx + p.nx * sg * (barrier - 1.05);
        c.y = p.qy + p.ny * sg * (barrier - 1.05);
        c.vLat = 0;
        c.v = v * (impact > 15 ? 0.3 : 0.6);
        c.h += wrapAngle(p.heading - c.h) * 0.5;
        if (impact > 4) {
            c.damage = Math.min(1, c.damage + Math.min(0.5, impact / 60));
            c.hitFlash = 0.5;
            c.w += (Math.random() < 0.5 ? -1 : 1) * Math.min(3, impact / 8);
            // Peak deceleration if the car crushes ~60 cm into the barrier
            const gForce = Math.round(impact * impact / (2 * 0.6) / PHYS.g);
            if (c.isPlayer && impact > 8) setStatus(`💥 Crash! ${gForce} g`);
        }
    }

    let aEng = 0, aBrk = 0;
    if (ctrl.throttle > 0) {
        const aPower = spec.powerW * (1 - 0.3 * dmg) / (PHYS.mass * Math.max(6, av));
        aEng = ctrl.throttle * Math.min(PHYS.tractionG * PHYS.g * gripK, aPower);
    }
    if (ctrl.brake > 0) {
        if (v > 0.8) aBrk = -(PHYS.brakeLow + (PHYS.brakeHigh - PHYS.brakeLow) * Math.min(1, av / 75)) * spec.brake * ctrl.brake * gripK;
        else aEng = -3 * ctrl.brake;
    }
    const aDrag = -Math.sign(v) * (0.5 * PHYS.rho * spec.cdA * v * v / PHYS.mass + PHYS.rolling * (c.onTrack ? 1 : 3) + (c.onTrack ? 0 : 0.25 * av));
    let aLong = aEng + aBrk + aDrag;

    const latMax = aLatMax(av, spec, c.onTrack, dmg);
    const delta = ctrl.steer * steerLock(av, latMax);
    let yaw = v / PHYS.wheelbase * Math.tan(delta);
    const longDemand = Math.abs(aBrk) + Math.max(0, aEng);
    const latAvail = latMax * Math.sqrt(Math.max(0.2, 1 - Math.pow(longDemand / (PHYS.tractionG * PHYS.g * 1.6), 2)));
    // Slip angle: how far the car points away from where it's actually going. Past ~25° the tyres
    // are gone and the driver is a passenger — the car keeps rotating and sliding until it slows.
    const beta = av > 3 ? Math.atan2(c.vLat, av) : 0;
    c.spinning = (av > 12 && (Math.abs(beta) > 0.45 || Math.abs(c.w) > 1.3)) || (c.spinning && av > 6 && (Math.abs(beta) > 0.2 || Math.abs(c.w) > 0.5));
    c.slip = 0;
    if (c.spinning) {
        yaw = c.w + ctrl.steer * 0.25;
        aLong = aBrk * 0.5 + aDrag - 6 * Math.sign(v);
        c.vLat *= Math.exp(-1.1 * dt);
        c.w *= Math.exp(-0.7 * dt);
        c.slip = 1;
    } else {
        const aLat = v * yaw;
        if (Math.abs(aLat) > latAvail && av > 2) {
            c.slip = Math.abs(aLat) / latAvail - 1;
            yaw = Math.sign(aLat) * latAvail / av;
            aLong -= Math.min(10, 5 * c.slip) * Math.sign(v);
            c.vLat -= Math.sign(aLat) * Math.min(4, 3 * c.slip) * dt * 6;
        }
        yaw += c.w;                                       // rotation picked up from a contact
        c.w *= Math.exp(-4 * dt);
        c.vLat *= Math.exp(-(c.onTrack ? 7 : 2) * dt);
        if (dmg > 0.3) yaw += (dmg - 0.3) * 0.12 * c.damageSide * Math.min(1, av / 30);   // bent bodywork pulls
    }
    c.h += yaw * dt;
    c.v = clamp(v + aLong * dt, -8, 120);
    if (!ctrl.throttle && !ctrl.brake && Math.abs(c.v) < 0.25) c.v = 0;
    const cs = Math.cos(c.h), sn = Math.sin(c.h);
    const ox = c.x, oy = c.y;
    c.x += (c.v * cs - c.vLat * sn) * dt;
    c.y += (c.v * sn + c.vLat * cs) * dt;
    if ((c.slip > 0.35 || (ctrl.brake > 0 && av > 40 && c.onTrack)) && av > 8) {
        for (const side of [1, -1]) {
            const rx = -1.6 * cs - side * 0.85 * sn, ry = -1.6 * sn + side * 0.85 * cs;
            skids.push(ox + rx, oy + ry, c.x + rx, c.y + ry, 0.45);
        }
        if (skids.length > 5 * 1400) skids.splice(0, 5 * 200);
    }

    // Lap counting from start-line crossings
    const near = track.L * 0.08;
    if (c.prevS > track.L - near && p.s < near) {
        c.laps++;
        if (c.lapStart != null) { c.lastLap = now - c.lapStart; if (!c.bestLap || c.lastLap < c.bestLap) c.bestLap = c.lastLap; }
        c.lapStart = now;
    } else if (p.s > track.L - near && c.prevS < near) c.laps--;
    c.prevS = p.s;
    c.progress = c.laps * track.L + p.s;
    // Checkpoint times every 50 m, for the timing tower's gaps
    const cp = Math.floor(c.progress / 50);
    if (cp > c.cpLast) { for (let k = Math.max(c.cpLast + 1, cp - 5); k <= cp; k++) c.cpTimes.set(k, now); c.cpLast = cp; }
    if (c.hitFlash > 0) c.hitFlash -= dt;
    return p;
}

// Rectangle-vs-rectangle contact: cars only interact when their bodies actually overlap
function carCorners(c) {
    const cs = Math.cos(c.h), sn = Math.sin(c.h), { l, w } = CAR_HALF;
    return [[l, w], [l, -w], [-l, -w], [-l, w]].map(([a, b]) => [c.x + a * cs - b * sn, c.y + a * sn + b * cs]);
}
function obbOverlap(A, B) {
    if (Math.hypot(B.x - A.x, B.y - A.y) > 2 * Math.hypot(CAR_HALF.l, CAR_HALF.w)) return null;
    const axes = [[Math.cos(A.h), Math.sin(A.h)], [-Math.sin(A.h), Math.cos(A.h)], [Math.cos(B.h), Math.sin(B.h)], [-Math.sin(B.h), Math.cos(B.h)]];
    const ca = carCorners(A), cb = carCorners(B);
    let best = null;
    for (const [ax, ay] of axes) {
        let aMin = Infinity, aMax = -Infinity, bMin = Infinity, bMax = -Infinity;
        for (const [px, py] of ca) { const d = px * ax + py * ay; aMin = Math.min(aMin, d); aMax = Math.max(aMax, d); }
        for (const [px, py] of cb) { const d = px * ax + py * ay; bMin = Math.min(bMin, d); bMax = Math.max(bMax, d); }
        const overlap = Math.min(aMax, bMax) - Math.max(aMin, bMin);
        if (overlap <= 0) return null;
        if (!best || overlap < best.depth) {
            const dir = ((B.x - A.x) * ax + (B.y - A.y) * ay) >= 0 ? 1 : -1;
            best = { nx: ax * dir, ny: ay * dir, depth: overlap };
        }
    }
    return best;
}
const carVel = c => [c.v * Math.cos(c.h) - c.vLat * Math.sin(c.h), c.v * Math.sin(c.h) + c.vLat * Math.cos(c.h)];
function setVel(c, vx, vy) { c.v = vx * Math.cos(c.h) + vy * Math.sin(c.h); c.vLat = -vx * Math.sin(c.h) + vy * Math.cos(c.h); }

function resolveCollisions(cars) {
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
        const a = cars[i], b = cars[j];
        const hit = obbOverlap(a, b);
        if (!hit) continue;
        const { nx, ny, depth } = hit;
        a.x -= nx * depth / 2; a.y -= ny * depth / 2; b.x += nx * depth / 2; b.y += ny * depth / 2;
        const [avx, avy] = carVel(a), [bvx, bvy] = carVel(b);
        const rel = (bvx - avx) * nx + (bvy - avy) * ny;          // closing speed along the contact normal
        if (rel < 0) {
            const jImp = -(1 + 0.25) * rel / 2;                      // equal masses, a little restitution
            setVel(a, avx - nx * jImp, avy - ny * jImp);
            setVel(b, bvx + nx * jImp, bvy + ny * jImp);
            // Off-centre contact spins the car: torque = r × impulse about each car's centre
            const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, I = 2200, J = PHYS.mass * jImp;
            a.w += -((mx - a.x) * ny - (my - a.y) * nx) * J / I;
            b.w += ((mx - b.x) * ny - (my - b.y) * nx) * J / I;
            if (-rel > 2) {
                const d = Math.min(0.3, -rel / 90);
                a.damage = Math.min(1, a.damage + d); b.damage = Math.min(1, b.damage + d);
                a.hitFlash = b.hitFlash = 0.4;
            }
            // An AI that gets hit learns to leave more room, and settles down before trying anything
            for (const [me, other] of [[a, b], [b, a]]) if (me.brain) {
                me.brain.patience = Math.max(me.brain.patience, 2.5);
                if (other.isPlayer && -rel > 1.5) me.brain.wary = Math.min(3, me.brain.wary + 1);
            }
        }
    }
}

// ---------- AI driver ----------
function speedProfile(track, spec, skill) {
    const key = spec.name + ':' + skill.toFixed(3);
    if (track.profiles.has(key)) return track.profiles.get(key);
    const n = track.n, v = new Float64Array(n);
    const vTop = spec.topSpeed / 3.6 * 0.995;
    for (let i = 0; i < n; i++) {
        const R = 1 / Math.max(Math.abs(track.curvS[i]), 1e-4);
        let vi = 60;
        for (let k = 0; k < 5; k++) vi = Math.sqrt(aLatMax(vi, spec, true) * 0.82 * R);
        v[i] = Math.min(vi, vTop) * skill;
    }
    for (let pass = 0; pass < 2; pass++) for (let i = n - 1; i >= 0; i--) {
        const j = (i + 1) % n;
        v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * 30 * spec.brake * track.seg[i]));
    }
    track.profiles.set(key, v);
    return v;
}

function aiControl(c, track, cars, dt, now) {
    const p = c.p, av = Math.abs(c.v), ctrl = c.ctrl, brain = c.brain;
    if (c.spinning) { ctrl.throttle = 0; ctrl.brake = 0.6; ctrl.steer = 0; brain.trouble = true; return; }   // nothing to do but wait it out

    // Learning: every corner is graded as it's exited — trouble (off, big slide, spin) means take it
    // slower next lap; a clean pass lets the driver creep back up towards the car's limit.
    const ci = track.cornerOf[p.i];
    if (ci !== brain.corner) {
        if (brain.corner >= 0) {
            const f = brain.factor;
            if (brain.trouble) { f[brain.corner] = Math.max(0.78, f[brain.corner] - 0.05); brain.learned++; }
            else f[brain.corner] = Math.min(1.04, f[brain.corner] + 0.012);
        }
        brain.corner = ci;
        brain.trouble = false;
    }
    if (ci >= 0 && (!c.onTrack || c.slip > 0.6)) brain.trouble = true;
    brain.patience = Math.max(0, brain.patience - dt);

    const look = 8 + 0.4 * av;
    const iAhead = indexAt(track, wrapS(track, p.s + look));
    // Hug the inside of a real bend; anything straighter than a 350 m radius is a straight, hold the middle
    const kA = track.curvS[iAhead];
    const racingLine = Math.abs(kA) < 1 / 350 ? 0 : clamp(kA * 350, -1, 1) * Math.min(track.wl[iAhead], track.wr[iAhead]) * 0.55;
    let offset = racingLine, vCap = Infinity;

    // Traffic: find the car directly ahead
    let blocker = null;
    if (c.onTrack) for (const o of cars) {
        if (o === c || !o.p) continue;
        let ds = o.p.s - p.s;
        if (ds < -track.L / 2) ds += track.L; else if (ds > track.L / 2) ds -= track.L;
        if (ds <= 0 || ds > 40) continue;
        if (Math.abs(o.p.lat - p.lat) < 3.4 && (!blocker || ds < blocker.ds)) blocker = { o, ds, dLat: o.p.lat - p.lat };
    }
    // One move: commit to a side and hold it. No new moves on the opening lap's first sector, in corners,
    // or while still settling after the last move or a contact. That's what stops the weaving.
    const openingLap = c.laps < 0 || (c.laps === 0 && p.s < track.L * 0.35);
    const follow = brain.follow + (openingLap ? 5 : 0) + brain.wary * 3;
    if (blocker) {
        const { o, ds, dLat } = blocker;
        const moving = brain.moveSide !== 0 && now < brain.moveUntil;
        if (moving) offset = brain.moveSide * Math.min(p.wl, p.wr) * 0.6;
        else if (!openingLap && ci < 0 && brain.patience <= 0 && o.v < c.profile[iAhead] * 0.985 && ds < 25) {
            const roomL = p.wl - o.p.lat, roomR = p.wr + o.p.lat;
            brain.moveSide = roomL > roomR ? 1 : -1;
            brain.moveUntil = now + 3500;
            brain.patience = 4;
            offset = brain.moveSide * Math.min(p.wl, p.wr) * 0.6;
        } else brain.moveSide = 0;
        const alongside = Math.abs(dLat) > 2.3;
        if (!alongside && o.onTrack && o.v > 2 && ds < follow + 14) vCap = Math.min(vCap, Math.max(3, o.v + (ds - follow) * 1.5));
        if (brain.moveSide && !alongside && ds < 5) vCap = Math.min(vCap, o.v - 1);   // don't punt them before you're past
    } else brain.moveSide = 0;
    // Lateral target changes at a sane rate — no darting
    const maxStep = 2.5 * dt;
    c.lineOffset += clamp(offset - c.lineOffset, -maxStep, maxStep);
    const tx = track.x[iAhead] + track.nx[iAhead] * c.lineOffset, ty = track.y[iAhead] + track.ny[iAhead] * c.lineOffset;
    const alpha = wrapAngle(Math.atan2(ty - c.y, tx - c.x) - c.h);
    const delta = Math.atan2(2 * PHYS.wheelbase * Math.sin(alpha), look);
    ctrl.steer = clamp(delta / steerLock(av, aLatMax(av, c.spec, c.onTrack, c.damage)), -1, 1);
    const iSpeed = indexAt(track, wrapS(track, p.s + 4 + av * 0.15));
    const cs = track.cornerOf[iSpeed];
    const learned = cs >= 0 ? brain.factor[cs] : 1;
    const vT = Math.min(c.profile[iSpeed] * learned * (1 - 0.2 * c.damage), vCap);
    ctrl.throttle = c.v < vT - 0.3 ? 1 : 0;
    ctrl.brake = c.v > vT + 1.0 ? clamp((c.v - vT) / 4 + 0.3, 0, 1) : 0;
    if (!c.onTrack) { ctrl.throttle = Math.min(ctrl.throttle, 0.7); ctrl.brake = 0; }
    if (c.finished) ctrl.throttle = Math.min(ctrl.throttle, 0.4);
    c.stuck = !c.onTrack && av < 2 ? (c.stuck || 0) + dt : 0;
    if (c.stuck > 3) {
        const side = (cars.indexOf(c) % 2 ? -1 : 1) * Math.min(p.wl, p.wr) * 0.5;
        let s = p.s + 8;
        for (let tries = 0; tries < 6; tries++, s += 12) {
            if (cars.every(o => o === c || !o.p || Math.abs(wrapS(track, o.p.s - s + track.L / 2) - track.L / 2) > 10)) break;
        }
        const laps = c.laps, lapStart = c.lapStart;
        placeVehicle(track, c, s, side);
        c.laps = laps; c.lapStart = lapStart; c.stuck = 0;
    }
}

// ---------- Player, cars & sprites ----------
const keys = new Set();
const input = { throttle: 0, brake: 0, steer: 0 };
let playerSpecKey = 'mercedes', playerLabel = 'Mercedes W17', playerImage = null, playerColours = CAR_SPECS.mercedes.colours;

function loadPlayerCar() {
    const liveryId = params.get('livery');
    let src = null;
    if (liveryId) {
        const record = readJSON(STORAGE.liveries, []).find(l => l.id === liveryId);
        playerSpecKey = 'concept';
        if (record) { src = record.sprite; playerLabel = `${record.name} #${record.number}`; playerColours = [record.zones.body, record.accent]; }
        else playerLabel = 'Blank 2026 car';
    } else {
        const id = params.get('car') || 'mercedes';
        playerSpecKey = CAR_SPECS[id] ? id : 'concept';
        src = readJSON(STORAGE.sprites, {})[id] || `/sprites/${id}.webp`;
        playerLabel = CAR_SPECS[playerSpecKey].name;
        playerColours = CAR_SPECS[playerSpecKey].colours;
    }
    const spec = CAR_SPECS[playerSpecKey];
    $('carName').textContent = playerLabel;
    $('carSpec').textContent = `${spec.power} kW · ${spec.topSpeed} km/h top speed`;
    if (src) {
        playerImage = new Image();
        playerImage.onload = () => { $('carPreview').src = src; $('carPreview').hidden = false; };
        playerImage.onerror = () => { playerImage = null; };
        playerImage.src = src;
    }
}

function drawVectorCar(ctx, [main, accent]) {
    ctx.fillStyle = '#141417';
    for (const [x, y] of [[-0.95, 1.5], [0.95, 1.5], [-0.95, -1.9], [0.95, -1.9]]) ctx.fillRect(x - 0.2, y - 0.36, 0.4, 0.72);
    ctx.fillStyle = main;
    ctx.beginPath();
    ctx.moveTo(0, 2.8); ctx.lineTo(0.28, 1.2); ctx.lineTo(0.45, -0.3); ctx.lineTo(0.5, -2.2); ctx.lineTo(-0.5, -2.2); ctx.lineTo(-0.45, -0.3); ctx.lineTo(-0.28, 1.2);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#111'; ctx.lineWidth = 0.1; ctx.stroke();
    ctx.fillRect(-0.95, 0.1, 1.9, 0.5);
    ctx.fillStyle = accent;
    ctx.fillRect(-1.0, 2.35, 2.0, 0.22);
    ctx.fillRect(-0.95, -2.75, 1.9, 0.3);
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.arc(0, 0.2, 0.22, 0, Math.PI * 2); ctx.fill();
}

const spriteCache = new Map();
/** A car's top-down sprite: one rendered in the Garage if there is one, else the shipped image, else nothing (vector car). */
function spriteFor(specKey) {
    if (spriteCache.has(specKey)) return spriteCache.get(specKey);
    const src = readJSON(STORAGE.sprites, {})[specKey] || `/sprites/${specKey}.webp`;
    const img = new Image();
    img.onerror = () => { spriteCache.set(specKey, null); };
    img.src = src;
    spriteCache.set(specKey, img);
    return img;
}

// ---------- Session: time trial or race ----------
const state = { track: null, trackDef: null, building: false, driving: false, index: [], drivers: [],
    mode: 'timetrial', laps: 3, opponents: 5, ai: 'medium', cars: [], player: null,
    phase: 'idle', countdownEnd: 0, raceStart: 0, introUntil: 0, lapLog: [] };

async function loadDrivers() {
    try { state.drivers = (await (await fetch('/api/drivers')).json()).filter(d => TEAM_TO_SPEC[d.team]); } catch { state.drivers = []; }
    pickDrivers('top');
}

const selected = new Set();
function pickDrivers(how) {
    selected.clear();
    const list = how === 'all' ? state.drivers : how === 'top' ? state.drivers.slice(0, 5) : [];
    for (const d of list) selected.add(d.name);
    renderDriverPick();
}

function renderDriverPick() {
    $('driverPick').innerHTML = state.drivers.map(d => `
        <button type="button" class="driver-chip" data-driver="${escapeHtml(d.name)}" aria-pressed="${selected.has(d.name)}"
                style="--team:${d.teamColor || CAR_SPECS[TEAM_TO_SPEC[d.team]].colours[0]}" title="${escapeHtml(d.name)}">
            ${driverCode(d.name)}<small>${escapeHtml(d.team)}${d.raceNumber ? ' · #' + d.raceNumber : ''}</small>
        </button>`).join('');
    $('oppCount').textContent = selected.size;
}

$('driverPick').addEventListener('click', e => {
    const chip = e.target.closest('[data-driver]');
    if (!chip) return;
    const name = chip.dataset.driver;
    if (selected.has(name)) selected.delete(name); else selected.add(name);
    chip.setAttribute('aria-pressed', selected.has(name));
    $('oppCount').textContent = selected.size;
});
document.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => pickDrivers(b.dataset.pick)));

function setupSession() {
    const track = state.track;
    const player = makeVehicle(playerSpecKey);
    player.name = 'You'; player.label = playerLabel; player.image = playerImage; player.colours = playerColours; player.isPlayer = true;
    state.player = player;
    state.cars = [player];
    state.lapLog = [];
    skids.length = 0;
    if (state.mode === 'race') {
        const skill = AI_LEVELS[state.ai] || AI_LEVELS.medium;
        state.drivers.filter(d => selected.has(d.name)).forEach((d, k) => {
            const key = TEAM_TO_SPEC[d.team];
            const c = makeVehicle(key);
            c.isAI = true;
            c.name = d.name; c.label = CAR_SPECS[key].name; c.number = d.raceNumber;
            c.colours = [d.teamColor || CAR_SPECS[key].colours[0], d.teamColorAccent || CAR_SPECS[key].colours[1]];
            c.image = spriteFor(key);
            c.skill = skill * (1 - k * 0.004) * (0.99 + Math.random() * 0.02);
            c.profile = speedProfile(track, c.spec, c.skill);
            c.brain = { factor: new Float32Array(track.corners.length).fill(1), corner: -1, trouble: false, offs: 0,
                moveSide: 0, moveUntil: 0, patience: 3, follow: 9, wary: 0, learned: 0 };
            state.cars.push(c);
        });
        const order = [...state.cars.slice(1), player];
        order.forEach((c, k) => placeVehicle(track, c, -14 - 9 * k, (k % 2 ? -1 : 1) * 2.8));
        state.phase = 'countdown';
        state.countdownEnd = performance.now() + 3600;
    } else {
        placeVehicle(track, player, -15, 0);
        state.phase = 'running';
    }
    Object.assign(lap, { running: false, valid: false, number: 0, last: null, prevS: player.p.s, sectors: [null, null, null], elapsed: 0 });
    state.introUntil = performance.now() + 3000;
    showIntro();
    $('results').hidden = true;
}

function sessionPositions() {
    return state.cars.slice().sort((a, b) => {
        if (a.finished && b.finished) return a.finishTime - b.finishTime;
        if (a.finished !== b.finished) return a.finished ? -1 : 1;
        return (b.progress || 0) - (a.progress || 0);
    });
}

function finishCheck(now) {
    if (state.mode !== 'race') return;
    for (const c of state.cars) if (!c.finished && c.laps >= state.laps) { c.finished = true; c.finishTime = now - state.raceStart; }
    if (state.player.finished && state.phase !== 'finished') { state.phase = 'finished'; setTimeout(showResults, 1200); }
}

function showResults() {
    const order = sessionPositions();
    const pos = order.indexOf(state.player) + 1;
    $('resultsTitle').textContent = pos === 1 ? 'P1 — You win!' : `P${pos} of ${order.length}`;
    const leader = order[0];
    $('resultsTable').innerHTML = order.map((c, k) => `
        <tr class="${c.isPlayer ? 'me' : ''}">
            <td>${k + 1}</td>
            <td><span class="swatch" style="background:${c.colours[0]}"></span>${escapeHtml(c.name)}${c.number ? ` <small>#${c.number}</small>` : ''}</td>
            <td class="muted">${escapeHtml(c.label)}</td>
            <td class="num muted">${c.bestLap ? fmtTime(c.bestLap) : '—'}${c.brain && c.brain.learned ? ` <small title="corners this driver learned to take more carefully">🧠${c.brain.learned}</small>` : ''}</td>
            <td class="num">${c.finished ? (k === 0 ? fmtTime(c.finishTime) : '+' + ((c.finishTime - leader.finishTime) / 1000).toFixed(3)) : `${Math.max(0, state.laps - 1 - c.laps)} laps down`}</td>
        </tr>`).join('');
    $('results').hidden = false;
}

// ---------- Lap timing (player) ----------
const lap = { running: false, start: 0, elapsed: 0, number: 0, valid: false, sector: 0, sectors: [null, null, null], sectorStart: 0,
    last: null, lastSectors: null, prevS: 0, samples: [], lastSample: 0 };
let best = null;

function loadBest(track) { best = readJSON(STORAGE.best + track.id, null); }

function timingStep(track, p, now) {
    const s = p.s, prev = lap.prevS, near = track.L * 0.08;
    const crossedStart = prev > track.L - near && s < near;
    const crossedBack = s > track.L - near && prev < near;
    if (crossedStart) {
        if (lap.running && lap.valid && lap.sector === 2) finishLap(now);
        else if (lap.running) { lap.last = null; setStatus('Lap not counted — missed a sector'); }
        lap.running = true; lap.start = now; lap.number++; lap.valid = true; lap.sector = 0;
        lap.sectors = [null, null, null]; lap.sectorStart = now; lap.samples = []; lap.lastSample = 0;
    } else if (crossedBack) {
        lap.valid = false; setStatus('Wrong way!');
    } else if (lap.running) {
        for (let k = 0; k < 2; k++) {
            const gate = track.sectors[k];
            if (prev < gate && s >= gate && lap.sector === k) { lap.sectors[k] = now - lap.sectorStart; lap.sectorStart = now; lap.sector = k + 1; }
        }
    }
    lap.prevS = s;
    if (lap.running) {
        lap.elapsed = now - lap.start;
        if (now - lap.lastSample >= SAMPLE_MS) { lap.samples.push([lap.elapsed, s, state.player.x, state.player.y, state.player.h]); lap.lastSample = now; }
    }
}

function finishLap(now) {
    const time = now - lap.start;
    lap.sectors[2] = now - lap.sectorStart;
    lap.last = time;
    lap.lastSectors = lap.sectors.slice();
    state.lapLog.push({ n: lap.number, time, sectors: lap.sectors.slice() });
    if (state.mode === 'timetrial' && (!best || time < best.time)) {
        const samples = { t: [], s: [], x: [], y: [], h: [] };
        for (const [t, s, x, y, h] of lap.samples) { samples.t.push(Math.round(t)); samples.s.push(+s.toFixed(1)); samples.x.push(+x.toFixed(2)); samples.y.push(+y.toFixed(2)); samples.h.push(+h.toFixed(3)); }
        best = { time, sectors: lap.sectors.slice(), samples, car: playerSpecKey, at: Date.now() };
        writeJSON(STORAGE.best + state.track.id, best);
        setStatus('★ New best lap!');
    } else setStatus(`Lap ${fmtTime(time)}`);
}

function bestTimeAt(s) {
    if (!best || !best.samples.s.length) return null;
    const S = best.samples.s, T = best.samples.t;
    let lo = 0, hi = S.length - 1;
    if (s <= S[0]) return T[0];
    if (s >= S[hi]) return T[hi];
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (S[mid] <= s) lo = mid; else hi = mid; }
    return lerp(T[lo], T[hi], (s - S[lo]) / ((S[hi] - S[lo]) || 1));
}

function ghostAt(elapsed) {
    if (!best || state.mode !== 'timetrial') return null;
    const { t, x, y, h } = best.samples;
    if (!t.length || elapsed >= t[t.length - 1]) return null;
    let lo = 0, hi = t.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (t[mid] <= elapsed) lo = mid; else hi = mid; }
    const f = (elapsed - t[lo]) / ((t[hi] - t[lo]) || 1);
    return { x: lerp(x[lo], x[hi], f), y: lerp(y[lo], y[hi], f), h: h[lo] + wrapAngle(h[hi] - h[lo]) * f };
}

let statusTimer = null;
function setStatus(text) {
    $('hudStatus').textContent = text;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { $('hudStatus').textContent = ''; }, 2500);
}

// ---------- Rendering ----------
let dpr = 1, W = 0, H = 0;
let baseZoom = 10, zoom = 10;
let rotateCam = true;
const groundPattern = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    for (let i = 0; i < 400; i++) {
        g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.05)';
        g.fillRect(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 4, 2 + Math.random() * 4);
    }
    return c;
})();
// Hand-drawn feel: stippled gravel, hatched asphalt, wave marks on water and paper grain over everything
function makePattern(size, draw) { const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size); return c; }
const gravelPattern = makePattern(128, (g, s) => {
    for (let i = 0; i < 260; i++) {
        g.fillStyle = Math.random() < 0.5 ? 'rgba(90,70,40,0.35)' : 'rgba(255,255,255,0.28)';
        g.beginPath(); g.arc(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 0, Math.PI * 2); g.fill();
    }
});
const hatchPattern = makePattern(64, (g, s) => {
    g.strokeStyle = 'rgba(255,255,255,0.09)'; g.lineWidth = 2;
    for (let k = -s; k < 2 * s; k += 12) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + s, s); g.stroke(); }
});
const wavePattern = makePattern(96, (g, s) => {
    g.strokeStyle = 'rgba(255,255,255,0.3)'; g.lineWidth = 2; g.lineCap = 'round';
    for (let k = 0; k < 7; k++) { const x = Math.random() * s, y = Math.random() * s; g.beginPath(); g.arc(x, y, 7, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }
});
const grainPattern = makePattern(256, (g, s) => {
    const img = g.createImageData(s, s);
    for (let i = 0; i < img.data.length; i += 4) { const v = 110 + Math.random() * 145; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
    g.putImageData(img, 0, 0);
});
let groundFill = null, gravelFill = null, hatchFill = null, waveFill = null, grainFill = null;

function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    groundFill = ctx.createPattern(groundPattern, 'repeat');
    gravelFill = ctx.createPattern(gravelPattern, 'repeat'); gravelFill.setTransform(new DOMMatrix().scale(0.2));
    hatchFill = ctx.createPattern(hatchPattern, 'repeat'); hatchFill.setTransform(new DOMMatrix().scale(0.25));
    waveFill = ctx.createPattern(wavePattern, 'repeat'); waveFill.setTransform(new DOMMatrix().scale(0.3));
    grainFill = ctx.createPattern(grainPattern, 'repeat');
}
new ResizeObserver(resize).observe(canvas);
resize();

function fillPoly(poly, colour, stroke) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    poly.forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py));
    ctx.closePath();
    ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 0.5; ctx.stroke(); }
}

/** Rows of seats: the stand polygon striped along its length. */
function drawStand(poly, colour) {
    fillPoly(poly, colour, '#1b1b24');
    const half = poly.length / 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 0.4;
    for (let r = 1; r < 5; r++) {
        const t = r / 5;
        ctx.beginPath();
        for (let k = 0; k < half; k++) {
            const [ax, ay] = poly[k], [bx, by] = poly[poly.length - 1 - k];
            const px = lerp(ax, bx, t), py = lerp(ay, by, t);
            k ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
        }
        ctx.stroke();
    }
}

function worldText(text, x, y, size, colour, camRot, weight = 700) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(-camRot); ctx.scale(1, -1);
    ctx.fillStyle = colour;
    ctx.font = `${weight} ${size}px "Titillium Web", sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 0);
    ctx.restore();
}

function drawTrack(track, camX, camY, camRot, viewRadius) {
    const { n, x, y, nx, ny, wl, wr, scenery } = track;
    const { theme, decor } = scenery;
    const night = theme.night;
    const inView = (px, py, m = 0) => Math.hypot(px - camX, py - camY) < viewRadius + m;
    // Ground
    ctx.fillStyle = night ? shade(theme.ground, 0.45) : theme.ground;
    ctx.fillRect(camX - viewRadius * 1.2, camY - viewRadius * 1.2, viewRadius * 2.4, viewRadius * 2.4);
    ctx.save();
    ctx.translate(camX, camY); ctx.scale(0.5, 0.5);
    ctx.fillStyle = groundFill;
    ctx.fillRect(-viewRadius * 2.4, -viewRadius * 2.4, viewRadius * 4.8, viewRadius * 4.8);
    ctx.restore();
    if (!theme.palms && theme.trees > 0.2) {                           // mown stripes on grass circuits
        ctx.fillStyle = 'rgba(255,255,255,0.035)';
        for (let gx = Math.floor((camX - viewRadius) / 24) * 24; gx < camX + viewRadius; gx += 24) ctx.fillRect(gx, camY - viewRadius, 12, viewRadius * 2);
    }
    for (const f of scenery.fields) {                                   // farmland patchwork
        if (!inView(f.x, f.y, 200)) continue;
        ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.a);
        ctx.fillStyle = f.c; ctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h);
        ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 0.8; ctx.strokeRect(-f.w / 2, -f.h / 2, f.w, f.h);
        ctx.restore();
    }
    // Water, then buildings and stands
    for (const f of scenery.features) {
        if (f.type !== 'water') continue;
        fillPoly(f.poly, night ? '#16304a' : '#3f8fc9');
        ctx.fillStyle = waveFill; ctx.fill();
    }
    for (const b of scenery.buildings) {
        if (!inView(b.x, b.y, 40)) continue;
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a);
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-b.w / 2 + 1.2, -b.h / 2 - 1.2, b.w, b.h);
        ctx.fillStyle = b.c; ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
        ctx.strokeStyle = '#1b1b24'; ctx.lineWidth = 0.5; ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
        ctx.restore();
    }
    fillPoly(scenery.pits.lane, '#4a4a55');
    fillPoly(scenery.pits.wall, '#d8d8e0');
    fillPoly(scenery.pits.building, '#2b2b38', '#1b1b24');
    drawStand(scenery.pits.stand, scenery.standColour);
    for (const st of scenery.stands) drawStand(st, scenery.standColour);
    for (const m of scenery.paddock) {                                  // team motorhomes behind the pits
        if (!inView(m.x, m.y, 60)) continue;
        ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.h);
        ctx.fillStyle = m.colour; ctx.fillRect(-6, -2.5, 12, 5);
        ctx.strokeStyle = '#1b1b24'; ctx.lineWidth = 0.5; ctx.strokeRect(-6, -2.5, 12, 5);
        ctx.restore();
    }
    {                                                                   // car park behind the main grandstand
        const cp = scenery.carPark;
        if (inView(cp.x, cp.y, 80)) {
            ctx.save(); ctx.translate(cp.x, cp.y); ctx.rotate(cp.h);
            ctx.fillStyle = '#6a6a78'; ctx.fillRect(-32, -18, 64, 36);
            ctx.strokeStyle = '#1b1b24'; ctx.lineWidth = 0.5; ctx.strokeRect(-32, -18, 64, 36);
            for (const [cx, cy, col] of cp.cars) { ctx.fillStyle = col; ctx.fillRect(cx - 1.5, cy - 0.8, 3, 1.6); }
            ctx.restore();
        }
    }
    for (const f of scenery.features) {
        if (f.type === 'stand') drawStand(f.poly, scenery.standColour);
        else if (f.type === 'building') {
            fillPoly(f.poly, f.colour, '#ffffff55');
            if (f.scallops) { ctx.strokeStyle = f.scallops; ctx.lineWidth = 1.2; ctx.setLineDash([3, 2]); ctx.stroke(); ctx.setLineDash([]); }
        }
        else if (f.type === 'stadium') { drawStand(f.polyL, '#5a5a74'); drawStand(f.polyR, '#5a5a74'); }
        else if (f.type === 'banking' && !f.inset) {
            fillPoly(f.poly, '#55555f', '#8a8a9a');
            ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 0.4; ctx.setLineDash([2, 6]); ctx.stroke(); ctx.setLineDash([]);
        }
    }
    // Run-off areas outside corners: gravel, asphalt, or painted
    for (const r of scenery.runoffs) {
        if (!inView(x[r.a], y[r.a], 300) && !inView(x[r.b % n], y[r.b % n], 300)) continue;
        const { side } = r;
        const poly = [];
        for (let i = r.a - 4; i < r.b + 4; i++) { const k = (i + n) % n; const w = side > 0 ? wl[k] : wr[k]; poly.push([x[k] + side * nx[k] * (w - 0.5), y[k] + side * ny[k] * (w - 0.5)]); }
        for (let i = r.b + 3; i >= r.a - 4; i--) { const k = (i + n) % n; const w = side > 0 ? wl[k] : wr[k]; const taper = Math.min(1, Math.min(i - (r.a - 4), (r.b + 3) - i) / 4); poly.push([x[k] + side * nx[k] * (w + 12 * taper), y[k] + side * ny[k] * (w + 12 * taper)]); }
        const paint = r.painted && decor.paint;
        if (paint && paint.stripes) {
            // Stripes of colour along the run-off, 4 m each
            for (let i = r.a - 4, k = 0; i < r.b + 3; i++, k++) {
                const a = (i + n) % n, b = (i + 1 + n) % n;
                const w0 = side > 0 ? wl[a] : wr[a], w1 = side > 0 ? wl[b] : wr[b];
                const t0 = Math.min(1, Math.min(i - (r.a - 4), (r.b + 3) - i) / 4), t1 = Math.min(1, Math.min(i + 1 - (r.a - 4), (r.b + 3) - i - 1) / 4);
                ctx.fillStyle = paint.stripes[Math.floor(k / 1.4) % paint.stripes.length];
                ctx.beginPath();
                ctx.moveTo(x[a] + side * nx[a] * (w0 - 0.5), y[a] + side * ny[a] * (w0 - 0.5));
                ctx.lineTo(x[b] + side * nx[b] * (w1 - 0.5), y[b] + side * ny[b] * (w1 - 0.5));
                ctx.lineTo(x[b] + side * nx[b] * (w1 + 12 * t1), y[b] + side * ny[b] * (w1 + 12 * t1));
                ctx.lineTo(x[a] + side * nx[a] * (w0 + 12 * t0), y[a] + side * ny[a] * (w0 + 12 * t0));
                ctx.closePath(); ctx.fill();
            }
        } else {
            fillPoly(poly, paint ? paint.colour : theme.runoff === 'asphalt' ? '#50505c' : '#c9b27a');
            if (!paint) { ctx.fillStyle = theme.runoff === 'asphalt' ? hatchFill : gravelFill; ctx.fill(); }
            ctx.strokeStyle = 'rgba(27,27,36,0.6)'; ctx.lineWidth = 0.5; ctx.stroke();
            if (paint && paint.hatch) {
                ctx.strokeStyle = paint.hatch; ctx.lineWidth = 0.6;
                for (let i = r.a - 2; i < r.b + 2; i += 2) {
                    const k = (i + n) % n, w = side > 0 ? wl[k] : wr[k];
                    ctx.beginPath();
                    ctx.moveTo(x[k] + side * nx[k] * (w + 0.5), y[k] + side * ny[k] * (w + 0.5));
                    ctx.lineTo(x[k] + side * nx[k] * (w + 11), y[k] + side * ny[k] * (w + 11));
                    ctx.stroke();
                }
            }
        }
    }
    // Tarmac polygon: left edge forward, right edge back
    ctx.beginPath();
    for (let i = 0; i < n; i++) { const px = x[i] + nx[i] * wl[i], py = y[i] + ny[i] * wl[i]; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(x[i] - nx[i] * wr[i], y[i] - ny[i] * wr[i]);
    ctx.closePath();
    ctx.fillStyle = night ? '#46464f' : '#3b3b45';
    ctx.fill();
    ctx.lineWidth = 1.1; ctx.strokeStyle = '#1b1b24'; ctx.stroke();      // ink outline
    ctx.lineWidth = 0.35; ctx.strokeStyle = '#e8e8ee'; ctx.stroke();      // white line
    // Grid boxes and the start gantry
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 0.22;
    for (const g of scenery.grid) {
        if (!inView(g.x, g.y, 20)) continue;
        ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(g.h); ctx.strokeRect(-2.7, -1.3, 5.4, 2.6); ctx.restore();
    }
    {
        const g = scenery.gantry;
        if (inView(g.x, g.y, 40)) {
            ctx.strokeStyle = '#1b1b24'; ctx.lineWidth = 1.0;
            ctx.beginPath(); ctx.moveTo(g.x + g.nx * (g.wl + 3), g.y + g.ny * (g.wl + 3)); ctx.lineTo(g.x - g.nx * (g.wr + 3), g.y - g.ny * (g.wr + 3)); ctx.stroke();
            for (let k = -2; k <= 2; k++) { ctx.fillStyle = '#e10600'; ctx.beginPath(); ctx.arc(g.x + g.nx * k * 1.6, g.y + g.ny * k * 1.6, 0.45, 0, Math.PI * 2); ctx.fill(); }
        }
    }
    for (const f of scenery.features) if (f.type === 'banking' && f.inset) {    // banked corners: a lighter cambered band
        fillPoly(f.poly, 'rgba(255,255,255,0.07)');
        ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 0.3; ctx.setLineDash([1.5, 4]); ctx.stroke(); ctx.setLineDash([]);
    }
    // Skid marks
    if (skids.length) {
        ctx.strokeStyle = 'rgba(15,15,20,0.45)'; ctx.lineWidth = 0.35; ctx.lineCap = 'round';
        ctx.beginPath();
        for (let k = 0; k < skids.length; k += 5) { ctx.moveTo(skids[k], skids[k + 1]); ctx.lineTo(skids[k + 2], skids[k + 3]); }
        ctx.stroke();
    }
    // Kerbs near the camera
    for (const [a, b] of track.kerbs) {
        if (!inView(x[a], y[a], 400) && !inView(x[b % n], y[b % n], 400)) continue;
        for (const side of [1, -1]) for (let i = a; i < b; i++) {
            const j = (i + 1) % n;
            const w0 = side > 0 ? wl[i] : wr[i], w1 = side > 0 ? wl[j] : wr[j];
            ctx.fillStyle = i % 2 ? '#e8e8ee' : '#e10600';
            ctx.beginPath();
            ctx.moveTo(x[i] + side * nx[i] * w0, y[i] + side * ny[i] * w0);
            ctx.lineTo(x[j] + side * nx[j] * w1, y[j] + side * ny[j] * w1);
            ctx.lineTo(x[j] + side * nx[j] * (w1 - 1.1), y[j] + side * ny[j] * (w1 - 1.1));
            ctx.lineTo(x[i] + side * nx[i] * (w0 - 1.1), y[i] + side * ny[i] * (w0 - 1.1));
            ctx.closePath();
            ctx.fill();
        }
    }
    drawLine(track, 0, '#fff', 1.2, true);
    for (const sec of track.sectors) drawLine(track, indexAt(track, sec), 'rgba(255,255,255,0.35)', 0.4, false);
    // Barriers: concrete walls, Tecpro at corners, Armco elsewhere
    for (const run of scenery.barriers) {
        if (run.pts.length < 4) continue;
        ctx.beginPath();
        for (let k = 0; k < run.pts.length; k += 2) k ? ctx.lineTo(run.pts[k], run.pts[k + 1]) : ctx.moveTo(run.pts[k], run.pts[k + 1]);
        if (run.kind === 2) { ctx.strokeStyle = '#d8d8e0'; ctx.lineWidth = 1.2; ctx.stroke(); }
        else if (run.kind === 1) { ctx.strokeStyle = '#d11'; ctx.lineWidth = 1.0; ctx.setLineDash([6, 6]); ctx.stroke(); ctx.strokeStyle = '#eee'; ctx.lineDashOffset = 6; ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0; }
        else { ctx.strokeStyle = '#9a9aa8'; ctx.lineWidth = 0.5; ctx.stroke(); }
    }
    // Trees within view
    const c0x = Math.floor((camX - viewRadius) / 100), c1x = Math.floor((camX + viewRadius) / 100);
    const c0y = Math.floor((camY - viewRadius) / 100), c1y = Math.floor((camY + viewRadius) / 100);
    for (let cx = c0x; cx <= c1x; cx++) for (let cy = c0y; cy <= c1y; cy++) {
        const list = scenery.trees.get(cx + ',' + cy);
        if (!list) continue;
        for (const [tx, ty, r, ci] of list) {
            ctx.fillStyle = 'rgba(0,0,0,0.25)';
            ctx.beginPath(); ctx.arc(tx + r * 0.3, ty - r * 0.3, r, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = night ? shade(theme.tree[ci], 0.5) : theme.tree[ci];
            ctx.beginPath(); ctx.arc(tx, ty, r, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = 'rgba(15,35,20,0.7)'; ctx.lineWidth = 0.4; ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.beginPath(); ctx.arc(tx - r * 0.3, ty + r * 0.3, r * 0.4, 0, Math.PI * 2); ctx.fill();
            if (theme.palms) { ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.arc(tx, ty, r * 0.35, 0, Math.PI * 2); ctx.fill(); }
        }
    }
    // Landmarks drawn over everything but the cars
    for (const f of scenery.features) {
        if (f.type === 'bridge') {
            if (!inView(f.poly[0][0], f.poly[0][1], 200)) continue;
            ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 6;
            fillPoly(f.poly, f.colour, '#ffffff88'); ctx.restore();
            if (f.glow) { ctx.strokeStyle = f.glow; ctx.lineWidth = 1.5; ctx.stroke(); }
        } else if (f.type === 'overpass') {
            if (!inView(f.poly[0][0], f.poly[0][1], 200)) continue;
            ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 8;
            fillPoly(f.poly, night ? '#46464f' : '#3b3b45'); ctx.restore();
            ctx.strokeStyle = '#e8e8ee'; ctx.lineWidth = 0.35; ctx.stroke();
        } else if (f.type === 'tower') {
            if (!inView(f.x, f.y, 100)) continue;
            ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.arc(f.x + f.r * 0.5, f.y - f.r * 0.5, f.r, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = f.colour; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
            if (f.ring) f.ring.forEach((col, k) => { ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.85 - k * 0.25), 0, Math.PI * 2); ctx.stroke(); });
            ctx.strokeStyle = '#2a2a38'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 0.3, 0, Math.PI * 2); ctx.stroke();
        } else if (f.type === 'wheel') {
            if (!inView(f.x, f.y, 100)) continue;
            ctx.strokeStyle = '#e8e8ee'; ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.stroke();
            ctx.lineWidth = 0.5;
            for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x + Math.cos(a) * f.r, f.y + Math.sin(a) * f.r); ctx.stroke(); }
            for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; ctx.fillStyle = ['#e10600', '#ffd166', '#3f8fc9'][k % 3]; ctx.beginPath(); ctx.arc(f.x + Math.cos(a) * f.r, f.y + Math.sin(a) * f.r, 2.2, 0, Math.PI * 2); ctx.fill(); }
        } else if (f.type === 'diamond') {
            if (!inView(f.x, f.y, 100)) continue;
            ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.angle + Math.PI / 4);
            ctx.fillStyle = '#4f8a3a'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, f.size * 1.25, -0.1, Math.PI / 2 + 0.1); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#c9a56a'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, f.size * 0.75, 0, Math.PI / 2); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#4f8a3a'; ctx.fillRect(f.size * 0.25, f.size * 0.25, f.size * 0.6, f.size * 0.6);
            ctx.strokeStyle = '#efe6d2'; ctx.lineWidth = 0.6; ctx.strokeRect(0, 0, f.size, f.size);
            ctx.restore();
        } else if (f.type === 'emoji') {
            if (!inView(f.x, f.y, 100)) continue;
            ctx.fillStyle = '#8a8a9a'; ctx.beginPath(); ctx.arc(f.x, f.y, f.plinth, 0, Math.PI * 2); ctx.fill();
            worldText(f.text, f.x, f.y, f.size, '#fff', camRot);
        }
    }
    // Floodlights at night
    if (night) {
        for (const [lx, ly] of scenery.lights) {
            if (!inView(lx, ly, 80)) continue;
            const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, 70);
            g.addColorStop(0, 'rgba(255,244,214,0.22)'); g.addColorStop(1, 'rgba(255,244,214,0)');
            ctx.fillStyle = g; ctx.beginPath(); ctx.arc(lx, ly, 70, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#fff6dc'; ctx.beginPath(); ctx.arc(lx, ly, 1.2, 0, Math.PI * 2); ctx.fill();
        }
    }
    // Text: corner numbers and landmark names, kept upright on screen
    for (const lbl of scenery.labels) if (inView(lbl.x, lbl.y)) worldText(lbl.text, lbl.x, lbl.y, 5, 'rgba(255,255,255,0.75)', camRot);
    for (const f of scenery.features) {
        if (f.type === 'label') { if (inView(f.x, f.y)) worldText(f.text, f.x, f.y, f.wall ? 4 : 6, f.wall ? '#ffd166' : 'rgba(255,255,255,0.85)', camRot, 900); }
        else if (f.label && f.lx != null && inView(f.lx, f.ly)) worldText(f.label, f.lx, f.ly, 7, 'rgba(255,255,255,0.85)', camRot, 900);
        else if (f.label && f.x != null && inView(f.x, f.y)) worldText(f.label, f.x, f.y + (f.r || 20) + 8, 5, 'rgba(255,255,255,0.8)', camRot);
    }
}

function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.round(((n >> 16) & 255) * k), g = Math.round(((n >> 8) & 255) * k), b = Math.round((n & 255) * k);
    return `rgb(${r},${g},${b})`;
}

function drawLine(track, i, colour, width, chequered) {
    const { x, y, nx, ny, wl, wr } = track;
    const ax = x[i] + nx[i] * wl[i], ay = y[i] + ny[i] * wl[i], bx = x[i] - nx[i] * wr[i], by = y[i] - ny[i] * wr[i];
    if (!chequered) {
        ctx.strokeStyle = colour; ctx.lineWidth = width;
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
        return;
    }
    const steps = 10, tx = (bx - ax) / steps, ty = (by - ay) / steps;
    const ox = -ny[i] * width / 2, oy = nx[i] * width / 2;
    for (let k = 0; k < steps; k++) for (let r = 0; r < 2; r++) {
        ctx.fillStyle = (k + r) % 2 ? '#111' : '#fff';
        const sx = ax + tx * k + ox * (r - 0.5) * 2, sy = ay + ty * k + oy * (r - 0.5) * 2;
        ctx.beginPath();
        ctx.moveTo(sx, sy); ctx.lineTo(sx + tx, sy + ty); ctx.lineTo(sx + tx + ox, sy + ty + oy); ctx.lineTo(sx + ox, sy + oy);
        ctx.closePath(); ctx.fill();
    }
}

function drawCar(c, alpha) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.h - Math.PI / 2);
    ctx.scale(1, -1);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(0.5, 0.4, 1.15, 2.9, 0, 0, Math.PI * 2); ctx.fill();
    if (c.image && c.image.complete && c.image.naturalWidth) ctx.drawImage(c.image, -1.2, -3.0, 2.4, 6.0);
    else drawVectorCar(ctx, c.colours);
    if (c.hitFlash > 0) { ctx.fillStyle = `rgba(255,120,60,${c.hitFlash})`; ctx.fillRect(-1.1, -2.9, 2.2, 5.8); }
    ctx.restore();
}

function render(track, now) {
    const me = state.player;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const av = Math.abs(me.v);
    // Camera stays pinned on the car; only a slight zoom-out at speed so braking zones stay in view
    const zoomTarget = baseZoom * (1 - 0.15 * Math.min(1, av / 90));
    zoom += (zoomTarget - zoom) * 0.08;
    const camX = me.x, camY = me.y;
    const camRot = rotateCam ? Math.PI / 2 - me.h : 0;
    const viewRadius = Math.hypot(W, H) / 2 / zoom;
    ctx.save();
    ctx.translate(W / 2, rotateCam ? H * 0.62 : H / 2);
    ctx.scale(1, -1);
    ctx.rotate(camRot);
    ctx.scale(zoom, zoom);
    ctx.translate(-camX, -camY);
    drawTrack(track, camX, camY, camRot, viewRadius);
    const g = lap.running ? ghostAt(lap.elapsed) : null;
    if (g) drawCar({ ...g, image: me.image, colours: me.colours, hitFlash: 0 }, 0.38);
    for (const c of state.cars) if (!c.isPlayer) drawCar(c, 1);
    drawCar(me, 1);
    // Name tags over AI cars
    for (const c of state.cars) if (!c.isPlayer && Math.hypot(c.x - camX, c.y - camY) < viewRadius) worldText(driverCode(c.name), c.x, c.y, 2.2, '#fff', camRot, 900);
    ctx.restore();
    // Paper grain and a soft vignette over the whole drawing
    ctx.globalAlpha = 0.07; ctx.fillStyle = grainFill; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.hypot(W, H) * 0.6);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    drawMinimap(track);
}

let minimapBase = null;
function buildMinimap(track) {
    const c = document.createElement('canvas');
    c.width = 480; c.height = 340;
    const g = c.getContext('2d');
    const { bounds } = track;
    const pad = 20, sw = c.width - pad * 2, sh = c.height - pad * 2;
    const sc = Math.min(sw / (bounds.maxX - bounds.minX), sh / (bounds.maxY - bounds.minY));
    const ox = pad + (sw - (bounds.maxX - bounds.minX) * sc) / 2, oy = pad + (sh - (bounds.maxY - bounds.minY) * sc) / 2;
    const map = (x, y) => [ox + (x - bounds.minX) * sc, c.height - (oy + (y - bounds.minY) * sc)];
    g.lineWidth = 6; g.strokeStyle = '#b8b8c4'; g.lineJoin = 'round';
    g.beginPath();
    for (let i = 0; i < track.n; i += 2) { const [px, py] = map(track.x[i], track.y[i]); i ? g.lineTo(px, py) : g.moveTo(px, py); }
    g.closePath(); g.stroke();
    const [sx, sy] = map(track.x[0], track.y[0]);
    g.fillStyle = '#fff'; g.fillRect(sx - 4, sy - 4, 8, 8);
    minimapBase = { canvas: c, map };
}

function drawMinimap(track) {
    if (!minimapBase) return;
    mctx.setTransform(1, 0, 0, 1, 0, 0);
    mctx.clearRect(0, 0, minimap.width, minimap.height);
    mctx.drawImage(minimapBase.canvas, 0, 0, minimap.width, minimap.height);
    const dot = (x, y, colour, r) => { const [px, py] = minimapBase.map(x, y); mctx.fillStyle = colour; mctx.beginPath(); mctx.arc(px / 2, py / 2, r, 0, Math.PI * 2); mctx.fill(); };
    const g = lap.running ? ghostAt(lap.elapsed) : null;
    if (g) dot(g.x, g.y, 'rgba(199,125,255,0.9)', 3);
    for (const c of state.cars) if (!c.isPlayer) dot(c.x, c.y, c.colours[0], 3);
    dot(state.player.x, state.player.y, '#e10600', 4.5);
}

function showIntro() {
    const t = state.track;
    $('introName').textContent = t.name;
    $('introMeta').textContent = `${t.country} · ${(t.L / 1000).toFixed(2)} km · ${t.corners.length} corners` + (best && state.mode === 'timetrial' ? ` · your best ${fmtTime(best.time)}` : '');
    $('introMap').src = minimapBase.canvas.toDataURL();
    $('intro').hidden = false;
}

// ---------- HUD & timing tower ----------
let towerTimer = 0;
function updateHud(track, p, now) {
    const me = state.player;
    $('hudTime').textContent = lap.running ? fmtTime(lap.elapsed) : '0:00.000';
    $('hudSpeed').textContent = Math.round(Math.abs(me.v) * 3.6);
    $('hudLast').textContent = fmtTime(lap.last);
    $('hudBest').textContent = state.mode === 'timetrial' ? fmtTime(best && best.time) : fmtTime(me.bestLap);
    $('hudTarget').textContent = state.mode === 'timetrial' && best ? (best.car === playerSpecKey ? 'this car' : (CAR_SPECS[best.car]?.name || 'another car')) : '—';
    const dmg = $('hudDamage');
    dmg.textContent = me.damage > 0.005 ? `Damage ${Math.round(me.damage * 100)}%` : '';
    dmg.className = 'hud-damage' + (me.damage > 0.5 ? ' bad' : me.damage > 0.2 ? ' warn' : '');
    if (state.mode === 'race') {
        const order = sessionPositions();
        $('hudLap').textContent = `${clamp(me.laps + 1, 1, state.laps)}/${state.laps}`;
        $('hudPos').textContent = `P${order.indexOf(me) + 1}/${order.length}`;
        $('hudPos').hidden = false;
    } else {
        $('hudLap').textContent = lap.running ? lap.number : 'out';
        $('hudPos').hidden = true;
    }
    const delta = $('hudDelta');
    if (state.mode === 'timetrial' && lap.running && best && lap.valid) {
        const ref = bestTimeAt(p.s);
        const d = ref == null ? null : lap.elapsed - ref;
        delta.textContent = d == null ? '' : fmtDelta(d);
        delta.className = 'hud-delta ' + (d < 0 ? 'faster' : 'slower');
    } else { delta.textContent = ''; delta.className = 'hud-delta'; }
    for (let k = 0; k < 3; k++) {
        const el = $('hudS' + (k + 1));
        const t = lap.sectors[k] ?? (k === lap.sector && lap.running ? lap.elapsed - lap.sectors.slice(0, k).reduce((a, b) => a + (b || 0), 0) : null);
        const done = lap.sectors[k] != null;
        el.textContent = `S${k + 1} ${t == null ? '—' : (t / 1000).toFixed(2)}`;
        el.className = 'sector' + (done && best && state.mode === 'timetrial' ? (lap.sectors[k] <= best.sectors[k] ? ' best' : ' slow') : '');
    }
    const cd = $('countdown');
    if (state.phase === 'countdown') {
        const left = state.countdownEnd - now;
        cd.hidden = false;
        cd.textContent = left > 3000 ? 'READY' : left > 0 ? String(Math.ceil(left / 1000)) : 'GO!';
        cd.className = 'countdown' + (left <= 0 ? ' go' : '');
    } else if (state.phase === 'running' && now - state.raceStart < 900 && state.mode === 'race') {
        cd.hidden = false; cd.textContent = 'GO!'; cd.className = 'countdown go';
    } else cd.hidden = true;
    if (now > state.introUntil) $('intro').hidden = true;
    if (now - towerTimer > 250) { towerTimer = now; updateTower(now); }
}

/** Time gap from `behind` to `ahead`, from when each passed the checkpoint `behind` reached last. */
function gapBetween(behind, ahead, track) {
    const cp = behind.cpLast;
    const tB = behind.cpTimes.get(cp), tA = ahead.cpTimes.get(cp);
    if (tB == null || tA == null) {
        const laps = Math.floor((ahead.progress - behind.progress) / track.L);
        return laps >= 1 ? `+${laps} LAP${laps > 1 ? 'S' : ''}` : '—';
    }
    return '+' + ((tB - tA) / 1000).toFixed(3);
}

function updateTower(now) {
    const tower = $('tower');
    if (state.mode === 'race') {
        const order = sessionPositions();
        const fastest = order.reduce((b, c) => (c.bestLap && (!b || c.bestLap < b.bestLap)) ? c : b, null);
        $('towerTitle').textContent = 'Race';
        $('towerSub').textContent = `Lap ${clamp(state.player.laps + 1, 1, state.laps)} of ${state.laps}`;
        $('towerList').innerHTML = order.map((c, k) => {
            const gap = k === 0 ? (c.finished ? 'WINNER' : 'LEADER') : c.finished ? '+' + ((c.finishTime - order[0].finishTime) / 1000).toFixed(3) : gapBetween(c, order[k - 1], state.track);
            return `<li class="${c.isPlayer ? 'me' : ''}${c === fastest ? ' fastest' : ''}">
                <span class="t-pos">${k + 1}</span><span class="t-bar" style="background:${c.colours[0]}"></span>
                <span class="t-code">${driverCode(c.name)}</span>
                <span class="t-gap">${gap}</span>
                <span class="t-lap">${c.lastLap ? fmtTime(c.lastLap).slice(0, -1) : ''}</span>
            </li>`;
        }).join('');
    } else {
        $('towerTitle').textContent = 'Laps';
        $('towerSub').textContent = best ? `Best ${fmtTime(best.time)}` : 'No best yet';
        const logs = state.lapLog.slice(-12).reverse();
        const bestT = Math.min(...state.lapLog.map(l => l.time), Infinity);
        $('towerList').innerHTML = (lap.running ? `<li class="live"><span class="t-pos">L${lap.number}</span><span class="t-code">live</span><span class="t-gap">${fmtTime(lap.elapsed)}</span><span class="t-lap"></span></li>` : '')
            + logs.map(l => `<li class="${l.time === bestT ? 'fastest' : ''}">
                <span class="t-pos">L${l.n}</span><span class="t-code"></span>
                <span class="t-gap">${fmtTime(l.time)}</span>
                <span class="t-lap">${l.sectors.map(s => (s / 1000).toFixed(1)).join(' · ')}</span>
            </li>`).join('') || '<li class="empty">Complete a lap to see it here</li>';
    }
    tower.hidden = false;
}

// ---------- Input ----------
window.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    keys.add(e.key.toLowerCase());
    if (e.key === 'Escape') toggleMenu();
    if (e.key.toLowerCase() === 'r' && state.track && state.driving && state.mode === 'timetrial') {
        placeVehicle(state.track, state.player, -15, 0);
        state.player.damage = 0;
        Object.assign(lap, { running: false, valid: false, prevS: state.player.p.s });
        setStatus('Back to the line');
    }
    if (e.key.toLowerCase() === 'c') rotateCam = !rotateCam;
    if (e.key === '+' || e.key === '=') baseZoom = clamp(baseZoom * 1.15, 4, 18);
    if (e.key === '-') baseZoom = clamp(baseZoom / 1.15, 4, 18);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());
canvas.addEventListener('wheel', e => { if (!state.building) { baseZoom = clamp(baseZoom * (e.deltaY < 0 ? 1.1 : 0.9), 4, 18); e.preventDefault(); } }, { passive: false });

function readInput() {
    const locked = state.phase === 'countdown';
    input.throttle = !locked && (keys.has('w') || keys.has('arrowup')) ? 1 : 0;
    input.brake = !locked && (keys.has('s') || keys.has('arrowdown')) ? 1 : 0;
    const left = keys.has('a') || keys.has('arrowleft'), right = keys.has('d') || keys.has('arrowright');
    const target = left && !right ? 1 : right && !left ? -1 : 0;
    input.steer += clamp(target - input.steer, -0.12, 0.12);
    Object.assign(state.player.ctrl, input);
}

// ---------- Track builder ----------
const builder = { stroke: [], preview: null, width: 15, smooth: 4, drawing: false, reversed: false };
const METRES_PER_PX = 1.0;

function boardToWorld(px, py) { return [(px - W / 2) * METRES_PER_PX, -(py - H / 2) * METRES_PER_PX]; }
function builderPointer(e) { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

canvas.addEventListener('pointerdown', e => {
    if (!state.building) return;
    builder.stroke = []; builder.preview = null; builder.drawing = true;
    canvas.setPointerCapture(e.pointerId);
    builder.stroke.push(builderPointer(e));
});
canvas.addEventListener('pointermove', e => {
    if (!state.building || !builder.drawing) return;
    const p = builderPointer(e), last = builder.stroke[builder.stroke.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 6) builder.stroke.push(p);
});
canvas.addEventListener('pointerup', () => {
    if (!state.building || !builder.drawing) return;
    builder.drawing = false;
    rebuildPreview();
});

function rebuildPreview() {
    const stroke = builder.stroke;
    $('saveTrackBtn').disabled = true;
    if (stroke.length < 25) { builder.preview = null; $('builderStats').textContent = stroke.length ? 'Draw a bigger loop.' : 'Nothing drawn yet.'; return; }
    let pts = evenSpacing(stroke.map(([px, py]) => boardToWorld(px, py)), 20);
    for (let k = 0; k < builder.smooth; k++) pts = pts.map((p, i, a) => {
        const q = a[(i - 1 + a.length) % a.length], r = a[(i + 1) % a.length];
        return [(q[0] + p[0] * 2 + r[0]) / 4, (q[1] + p[1] * 2 + r[1]) / 4];
    });
    pts = evenSpacing(pts, 20);
    if (pts.length < 12) { builder.preview = null; $('builderStats').textContent = 'Draw a bigger loop.'; return; }
    if (builder.reversed) pts.reverse();
    const half = builder.width / 2;
    const def = { id: 'my_' + Date.now().toString(36), name: $('trackName').value.trim() || 'My circuit', country: 'Custom', custom: true,
        points: pts.map(p => [p[0], p[1], half, half]) };
    builder.preview = buildTrack(def);
    builder.def = def;
    $('builderStats').textContent = `${(builder.preview.L / 1000).toFixed(2)} km · ${builder.preview.corners.length} corners`;
    $('saveTrackBtn').disabled = false;
}

function evenSpacing(pts, step) {
    const out = [];
    let carry = 0;
    for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        let d = carry;
        while (d < len) { const t = d / len; out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]); d += step; }
        carry = d - len;
    }
    return out;
}

function renderBuilder() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#1b2a1c';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 1;
    const g = 100 / METRES_PER_PX;
    for (let x = (W / 2) % g; x < W; x += g) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = (H / 2) % g; y < H; y += g) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    if (builder.preview) {
        const t = builder.preview;
        ctx.save();
        ctx.translate(W / 2, H / 2);
        ctx.scale(1 / METRES_PER_PX, -1 / METRES_PER_PX);
        ctx.beginPath();
        for (let i = 0; i < t.n; i++) { const px = t.x[i] + t.nx[i] * t.wl[i], py = t.y[i] + t.ny[i] * t.wl[i]; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
        for (let i = t.n - 1; i >= 0; i--) ctx.lineTo(t.x[i] - t.nx[i] * t.wr[i], t.y[i] - t.ny[i] * t.wr[i]);
        ctx.closePath(); ctx.fillStyle = '#3b3b45'; ctx.fill();
        ctx.lineWidth = 1.2; ctx.strokeStyle = '#e8e8ee'; ctx.stroke();
        for (const [a, b] of t.kerbs) for (const side of [1, -1]) for (let i = a; i < b; i++) {
            const j = (i + 1) % t.n, w0 = side > 0 ? t.wl[i] : t.wr[i], w1 = side > 0 ? t.wl[j] : t.wr[j];
            ctx.fillStyle = i % 2 ? '#e8e8ee' : '#e10600';
            ctx.beginPath();
            ctx.moveTo(t.x[i] + side * t.nx[i] * w0, t.y[i] + side * t.ny[i] * w0);
            ctx.lineTo(t.x[j] + side * t.nx[j] * w1, t.y[j] + side * t.ny[j] * w1);
            ctx.lineTo(t.x[j] + side * t.nx[j] * (w1 - 2), t.y[j] + side * t.ny[j] * (w1 - 2));
            ctx.lineTo(t.x[i] + side * t.nx[i] * (w0 - 2), t.y[i] + side * t.ny[i] * (w0 - 2));
            ctx.closePath(); ctx.fill();
        }
        drawLine(t, 0, '#fff', 4, true);
        const k = Math.min(t.n - 1, 12);
        ctx.fillStyle = '#ffd166';
        ctx.save(); ctx.translate(t.x[k], t.y[k]); ctx.rotate(Math.atan2(t.y[k + 1] - t.y[k], t.x[k + 1] - t.x[k]));
        ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-4, 5); ctx.lineTo(-4, -5); ctx.closePath(); ctx.fill();
        ctx.restore();
        ctx.restore();
    } else if (builder.stroke.length) {
        ctx.strokeStyle = '#e10600'; ctx.lineWidth = 6; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        ctx.beginPath();
        builder.stroke.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        ctx.stroke();
    }
    if (!builder.stroke.length) {
        ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.font = '700 22px "Titillium Web", sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('Draw a loop here', W / 2, H / 2);
    }
}

$('trackWidth').addEventListener('input', e => { builder.width = +e.target.value; $('widthOut').textContent = `${builder.width} m`; if (!builder.drawing) rebuildPreview(); });
$('smoothness').addEventListener('input', e => { builder.smooth = +e.target.value; $('smoothOut').textContent = builder.smooth; if (!builder.drawing) rebuildPreview(); });
$('clearBtn').addEventListener('click', () => { builder.stroke = []; builder.preview = null; rebuildPreview(); });
$('reverseBtn').addEventListener('click', () => { builder.reversed = !builder.reversed; rebuildPreview(); });
$('cancelBuildBtn').addEventListener('click', () => { state.building = false; builderPanel.hidden = true; menu.hidden = false; });
$('saveTrackBtn').addEventListener('click', () => {
    if (!builder.def) return;
    const tracks = readJSON(STORAGE.tracks, []);
    tracks.unshift({ ...builder.def, length: Math.round(builder.preview.L), saved: Date.now() });
    writeJSON(STORAGE.tracks, tracks.slice(0, 20));
    state.building = false;
    builderPanel.hidden = true;
    selectTrack(builder.def);
    startDriving();
});

// ---------- Menu ----------
async function loadIndex() {
    try { state.index = await (await fetch('/tracks/index.json')).json(); } catch { state.index = []; }
    renderTrackLists();
}

function renderTrackLists() {
    const sel = state.trackDef && state.trackDef.id;
    const bestFor = id => readJSON(STORAGE.best + id, null);
    const row = (t, extra = '') => {
        const b = bestFor(t.id);
        return `<button type="button" class="track-option" role="radio" data-track="${t.id}" aria-checked="${t.id === sel}">
            <span>${escapeHtml(t.name)}<br><small style="color:var(--text-muted)">${escapeHtml(t.country)}${THEMES[t.id]?.night ? ' · night' : ''}</small></span>
            <span class="meta">${(t.length / 1000).toFixed(2)} km${b ? ` · <span class="best">${fmtTime(b.time)}</span>` : ''}</span>${extra}</button>`;
    };
    $('trackList').innerHTML = state.index.map(t => row(t)).join('');
    const mine = readJSON(STORAGE.tracks, []);
    $('myTrackList').innerHTML = mine.length ? mine.map(t => row(t, `<span class="track-delete" data-delete="${t.id}" title="Delete">✕</span>`)).join('')
        : '<p class="track-empty">Nothing drawn yet — make one below.</p>';
}

async function selectTrackById(id) {
    const mine = readJSON(STORAGE.tracks, []).find(t => t.id === id);
    if (mine) return selectTrack({ ...mine, custom: true });
    try { selectTrack(await (await fetch(`/tracks/${id}.json`)).json()); }
    catch { $('menuHint').textContent = 'Could not load that circuit.'; }
}

function selectTrack(def) {
    state.trackDef = def;
    state.track = buildTrack(def);
    loadBest(state.track);
    buildMinimap(state.track);
    state.cars = [];
    $('hudTrack').textContent = def.name;
    $('menuHint').textContent = `${def.name} · ${(state.track.L / 1000).toFixed(2)} km` + (best ? ` · best ${fmtTime(best.time)}` : '');
    renderTrackLists();
    history.replaceState(null, '', `?${new URLSearchParams({ ...Object.fromEntries(params), track: def.id })}`);
}

$('trackList').addEventListener('click', e => { const b = e.target.closest('[data-track]'); if (b) selectTrackById(b.dataset.track); });
$('myTrackList').addEventListener('click', e => {
    const del = e.target.closest('[data-delete]');
    if (del) { e.stopPropagation(); writeJSON(STORAGE.tracks, readJSON(STORAGE.tracks, []).filter(t => t.id !== del.dataset.delete)); renderTrackLists(); return; }
    const b = e.target.closest('[data-track]');
    if (b) selectTrackById(b.dataset.track);
});
$('modeSeg').addEventListener('click', e => {
    const b = e.target.closest('[data-mode]');
    if (!b) return;
    state.mode = b.dataset.mode;
    $('modeSeg').querySelectorAll('[data-mode]').forEach(x => x.setAttribute('aria-selected', x === b));
    $('raceOptions').hidden = state.mode !== 'race';
    $('driveBtn').textContent = state.mode === 'race' ? '🏁 Start race' : '🏁 Drive';
});
$('lapsSel').addEventListener('change', e => { state.laps = +e.target.value; });
$('aiSel').addEventListener('change', e => { state.ai = e.target.value; });
$('driveBtn').addEventListener('click', () => { if (state.track) { setupSession(); startDriving(); } });
$('drawBtn').addEventListener('click', () => {
    state.building = true; state.driving = false;
    menu.hidden = true; hud.hidden = true; builderPanel.hidden = false; $('tower').hidden = true;
    builder.stroke = []; builder.preview = null; builder.def = null; builder.reversed = false;
    rebuildPreview();
});
$('againBtn').addEventListener('click', () => { $('results').hidden = true; setupSession(); startDriving(); });
$('resultsMenuBtn').addEventListener('click', () => { $('results').hidden = true; menu.hidden = false; state.driving = false; renderTrackLists(); });

function startDriving() {
    if (!state.track) return;
    if (!state.cars.length) setupSession();
    state.driving = true;
    menu.hidden = true;
    hud.hidden = false;
    keys.clear();
    lastFrame = performance.now();
    updateTower(performance.now());
}

function toggleMenu() {
    if (state.building) return;
    if (menu.hidden) { menu.hidden = false; state.driving = false; renderTrackLists(); }
    else if (state.track) startDriving();
}

// ---------- Main loop ----------
let lastFrame = performance.now();
function frame(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    if (state.building) renderBuilder();
    else if (state.track && state.cars.length) {
        if (state.driving) {
            if (state.phase === 'countdown' && now >= state.countdownEnd) { state.phase = 'running'; state.raceStart = now; }
            readInput();
            const steps = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / steps;
            let p = null;
            for (let k = 0; k < steps; k++) {
                for (const c of state.cars) {
                    if (c.isAI) { if (state.phase === 'running') aiControl(c, state.track, state.cars, h, now); else c.ctrl.throttle = c.ctrl.brake = 0; }
                    const q = stepVehicle(c, state.track, h, now);
                    if (c.isPlayer) p = q;
                }
                resolveCollisions(state.cars);
            }
            if (state.phase !== 'countdown') timingStep(state.track, p, now);
            finishCheck(now);
            updateHud(state.track, p, now);
        }
        render(state.track, now);
    }
    requestAnimationFrame(frame);
}

loadPlayerCar();
Promise.all([loadIndex(), loadDrivers()]).then(() => selectTrackById(params.get('track') || 'silverstone'));
requestAnimationFrame(frame);

// Debug handle for poking at the game from the console
window.__race = { state, lap, builder, CAR_SPECS, PHYS, showResults, placeVehicle, get best() { return best; }, get zoom() { return zoom; } };
