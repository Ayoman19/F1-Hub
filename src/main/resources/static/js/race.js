// Top-down racing: real F1 circuits or your own drawn tracks, time trial or a race against AI
// drivers from the 2026 grid, in a car from the Garage. Physics is a simplified single-track
// model tuned to real F1 numbers (power, drag, downforce-dependent grip, brakes).
import { REAL, rounded, longAxis, polyHash, crowdTile, carParkTile, rowsTile, orchardTile, mowTile, rippleTile, TEAM, INK,
    drawBoat, drawUmbrella, drawWheel, drawCoaster, drawDome, drawBlimp, drawPool, LANDMARKS } from './race-scenery.js?v=2';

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
// Difficulty: share of the grip/braking an AI uses. Hard is about a tidy human lap, Medium a few % off, Easy well off.
const AI_LEVELS = { easy: 0.84, medium: 0.93, hard: 1.0 };
const AI_GRIP = 0.92;
const AI_BRAKE = 20;                       // m/s², how far ahead the AI looks for traffic: the distance to stop at this rate
const SAFE = { mine: 34, theirs: 60 };     // m/s²: braking an AI plans on using vs what the car ahead could do (F1 pulls 5-6 g at speed)
const CAR_HALF = { l: 2.7, w: 0.95 };      // collision rectangle, metres
// Impacts. Speeds are the closing speed along the contact normal, in m/s. Damage only counts once
// per impact (not once per physics sub-step), and a car that reaches 100% in a race retires.
// Off the track: the paved verge is nearly as good as the track; grass is slippery and draggy but
// you can still drive back at a decent lick (tops out around 120 km/h, not 30).
const SURFACE = {
    track: { grip: 1, latCap: 99, rolling: 1, drag: 0, settle: 7 },
    verge: { grip: 0.8, latCap: 1.6, rolling: 1.5, drag: 0.001, settle: 6 },
    grass: { grip: 0.5, latCap: 0.6, rolling: 2, drag: 0.0035, settle: 3 },
};
const WALL = { bounce: 0.2, friction: 0.45, dmgFrom: 4, dmgScale: 40 };
const CONTACT = { bounce: 0.25, friction: 0.35, inertia: 2200, dmgFrom: 4, dmgScale: 65 };   // inertia: yaw, kg·m², a 798 kg 5.4 × 1.9 m box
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
// What each real circuit looks like from above, in the same flat cartoon colours as the cars.
// ground: the base colour; tree: canopy tones; pines/palms: share of conifers or palms; accent: an
// occasional standout tree (cherry blossom, maple...); stand: grandstand seats; roofs: building palette;
// desert: sand ripples on the ground. Positions in DECOR are fractions of the lap from the start line in
// the driving direction; 'in' and 'out' are the inside/outside of the loop.
const ROOF_SETS = {
    temperate: { res: ['#e2725b', '#ef8b68', '#f4d6a0', '#f7e7c6', '#d55f4a', '#f2b880'], ind: ['#c9d3e0', '#b4c3d6', '#d8dee8', '#a9b8cc'], other: ['#f3e3c3', '#bfe3e0', '#f6c9a8', '#d9d2f0', '#c8e6b8', '#eef0f4'] },
    riviera:   { res: ['#f7b6a3', '#f9d78a', '#f3e1c6', '#ef9a7a', '#fbe8d0', '#e98a6a'], ind: ['#d8dee8', '#c9d3e0'], other: ['#fbe3c8', '#f7c6c0', '#fff1d6', '#d8ecf0', '#f9d78a', '#f4b8a0'] },
    desert:    { res: ['#f6ecd8', '#efe0c0', '#ffffff', '#e6d3a8', '#f9f3e6'], ind: ['#dfe4ec', '#cfd6e2', '#e9ecf2'], other: ['#ffffff', '#f6ecd8', '#d6ecf2', '#efe0c0', '#e9e4f6'] },
    latin:     { res: ['#f28fad', '#7fd1c7', '#f9d56e', '#a0c4ff', '#f4a259', '#e9edf2', '#c3e88d'], ind: ['#c9d3e0', '#b4c3d6', '#d8dee8'], other: ['#f9d56e', '#7fd1c7', '#f28fad', '#ffffff', '#a0c4ff'] },
};
const GREEN = ['#3e9a45', '#4fae4e', '#338c3f'];
const THEMES = {
    default:     { ground: '#5aa84a', trees: 0.5,  tree: GREEN, runoff: 'gravel', palms: 0 },
    monza:       { ground: '#58a548', trees: 1.1,  tree: ['#3a9443', '#4aa94c', '#2f863b'], pines: 0.08, runoff: 'gravel', stand: '#E8002D' },
    spa:         { ground: '#55a24a', trees: 1.2,  tree: ['#2f8a42', '#3d9a48', '#277a3a'], pines: 0.55, runoff: 'gravel', stand: '#f2b705' },
    suzuka:      { ground: '#5aa84a', trees: 0.85, tree: GREEN, pines: 0.3, accent: '#ff9ec7', accentShare: 0.1, runoff: 'gravel', stand: '#3671C6' },
    sepang:      { ground: '#54b04a', trees: 1.2,  tree: ['#3fa648', '#55c050', '#2f9440'], runoff: 'gravel', palms: 0.6, stand: '#f2b705' },
    interlagos:  { ground: '#e6d6b2', trees: 0.7,  tree: GREEN, runoff: 'gravel', palms: 0.15, stand: '#2fb34a', roofs: 'latin' },   // São Paulo all around: city-coloured ground, grass infield from the scenery file
    melbourne:   { ground: '#5aa84a', trees: 0.6,  tree: ['#5b9a5a', '#6aab62', '#4d8a52'], runoff: 'gravel', palms: 0.05, stand: '#1f6fd1' },
    redbullring: { ground: '#62b04e', trees: 0.6,  tree: ['#2f8a42', '#3d9a48', '#2a7a3e'], pines: 0.65, runoff: 'gravel', stand: '#3671C6' },
    hungaroring: { ground: '#6aae4c', trees: 0.5,  tree: ['#3e9a45', '#4fae4e', '#5aa83f'], runoff: 'gravel', stand: '#d9343a' },
    silverstone: { ground: '#5aa84a', trees: 0.55, tree: GREEN, runoff: 'asphalt', stand: '#1f4fa3' },
    montreal:    { ground: '#58a84c', trees: 0.45, tree: GREEN, pines: 0.2, accent: '#ef7d3c', accentShare: 0.04, runoff: 'asphalt', stand: '#E8002D' },
    zandvoort:   { ground: '#ead292', trees: 0.35, tree: ['#8fae5a', '#7f9f4f', '#6e9448'], pines: 0.35, runoff: 'gravel', desert: true },
    bahrain:     { ground: '#e8c789', trees: 0.12, tree: ['#4fa046', '#63b552', '#3f8f40'], runoff: 'asphalt', palms: 1, night: true, desert: true, stand: '#ce1126', roofs: 'desert' },
    yasmarina:   { ground: '#ebd197', trees: 0.14, superyachts: true, tree: ['#4fa046', '#63b552', '#3f8f40'], runoff: 'asphalt', palms: 1, night: true, desert: true, stand: '#2e6bd6', roofs: 'desert' },
    austin:      { ground: '#a9b660', trees: 0.45, tree: ['#5f9a3f', '#6fab47', '#4e8a38'], runoff: 'asphalt', stand: '#d61f26' },
    mexico:      { ground: '#e8d4ac', trees: 0.3,  tree: GREEN, runoff: 'asphalt', palms: 0.1, stand: '#0f9d58', roofs: 'latin' },  // Mexico City all around
    catalunya:   { ground: '#b8b66a', trees: 0.3,  tree: ['#6a9a48', '#7aab52', '#5b8a3f'], pines: 0.25, runoff: 'gravel', stand: '#f2b705' },
    shanghai:    { ground: '#7cb45e', trees: 0.4,  tree: GREEN, runoff: 'asphalt', stand: '#E8002D' },
    lusail:      { ground: '#ebcf94', trees: 0.1,  tree: ['#4fa046', '#63b552', '#3f8f40'], runoff: 'asphalt', palms: 1, night: true, desert: true, stand: '#8a1538', roofs: 'desert' },
    monaco:      { ground: '#eedfc4', trees: 0.12, superyachts: true, tree: ['#4f9a4a', '#5fae55', '#3f8a40'], runoff: 'asphalt', city: true, palms: 0.5, stand: '#E8002D', roofs: 'riviera' },
};
// features: water | stand | building | bridge | tower | wheel | stadium | diamond | banking | emoji | overpass | label | pool
// paint: painted run-off colours for the corners inside the given lap ranges
// walls: tight concrete walls (street-style) over lap ranges, optional label
const DECOR = {
    yasmarina: {
        paint: { colour: '#7fc4da', hatch: '#e6f6fb', at: [[0.03, 0.14], [0.24, 0.31], [0.48, 0.54], [0.66, 0.99]] },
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
    monza: {   // pits, stands, the old oval and the park are traced in race-scenery.js
        features: [
            { type: 'label', at: 0.92, side: 'in', dist: 24, text: 'PARABOLICA' },
            { type: 'label', at: 0.45, side: 'out', dist: 26, text: 'LESMO' },
            { type: 'label', at: 0.26, side: 'out', dist: 28, text: 'T3 · CURVA GRANDE' },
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
            { type: 'label', at: 0.17, side: 'in', dist: 24, text: 'T3 · CURVA DO SOL' },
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
            { type: 'label', at: 0.08, side: 'in', dist: 18, text: 'T2 · BRABHAM' },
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
            { type: 'label', at: 0.135, side: 'out', dist: 16, text: 'T2 · BEAU RIVAGE' },
            { type: 'label', at: 0.33, side: 'out', dist: 14, text: 'FAIRMONT HAIRPIN' },
            { type: 'pool', at: 0.80, side: 'in', dist: 16, len: 50, width: 21 },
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
    // Monza: the detector doesn't count Curva Grande (T3, too fast) and splits Ascari's middle right in two
    monza:       { radius: 110, smooth: 4, names: ['1|Rettifilo', '2|Rettifilo', '4|Roggia', '5|Roggia', '6|Lesmo 1', '7|Lesmo 2', '8|Ascari', '9|Ascari', '9|Ascari', '10|Ascari', '11|Parabolica'] },
    // Silverstone: Copse comes out as two pieces and the first Maggotts flick (T10) isn't detected
    silverstone: { radius: 120, smooth: 5, names: ['1|Abbey', '2|Farm', '3|Village', '4|The Loop', '5|Aintree', '6|Brooklands', '7|Luffield', '8|Woodcote', '9|Copse', '9|Copse', '11|Maggotts', '12|Becketts', '13|Becketts', '14|Chapel', '15|Stowe', '16|Vale', '17|Club', '18|Club'] },
    suzuka:      { radius: 110, smooth: 5, names: ['First Curve', 'First Curve', 'S Curves', 'S Curves', 'S Curves', 'S Curves', 'Dunlop', 'Degner 1', 'Degner 2', '', 'Hairpin', '200R', 'Spoon', 'Spoon', '130R', 'Casio Triangle', 'Casio Triangle', 'Last Curve'] },
    // COTA: only the turns that can be matched with confidence are named; the esses and stadium section stay plain
    austin:      { radius: 90, smooth: 7, names: ['1|Big Red', '|', '|Esses', '|Esses', '|Esses', '|Esses', '|', '|', '|', '11|Hairpin', '12|', '|', '|', '|', '|', '16|Triple Right', '17|Triple Right', '18|Triple Right', '19|', '20|'] },
    mexico:      { radius: 90, smooth: 6, names: ['', '', '', 'Ese Moises Solana', '', '', 'Esses', 'Esses', 'Esses', 'Esses', 'Esses', 'Stadium', 'Stadium', 'Stadium', 'Stadium', 'Foro Sol', 'Peraltada'] },
    // Albert Park (2022+): the T1-T2 flick reads as one corner, so numbering is set explicitly
    melbourne:   { radius: 90, smooth: 5, names: ['1|Jones', '3|', '4|', '5|', '6|', '7|', '9|', '10|', '11|', '12|', '13|', '14|'] },
    hungaroring: { radius: 130, smooth: 5, names: ['Piquet', 'Hamilton', '', 'Mansell', '', '', '', '', '', '', 'Alesi', 'Schumacher', 'Senna', ''] },
    // Interlagos: Curva do Sol is too fast to count as a corner, so every later name was one off
    interlagos:  { radius: 110, smooth: 7, names: ['1|S do Senna', '2|S do Senna', '4|Descida do Lago', '5|Descida do Lago', '6|Ferradura', '7|Ferradura', '7|Ferradura', '8|Laranjinha', '9|Pinheirinho', '10|Bico de Pato', '10|Bico de Pato', '11|Mergulho', '12|Junção', '12|Junção', '|Subida dos Boxes'] },
    shanghai:    { radius: 140, smooth: 5, names: ['Snail', 'Snail', 'Snail', 'Snail', '', '', '', '', '', '', '', '', '', 'Hairpin', '', ''] },
    // Spa: Fagnes splits into three, so the names after it were shifted
    spa:         { radius: 140, smooth: 5, names: ['1|La Source', '2|Eau Rouge', '3|Raidillon', '4|Raidillon', '5|Les Combes', '6|Les Combes', '7|Malmedy', '8|Bruxelles', '9|', '10|Pouhon', '11|Pouhon', '12|Fagnes', '12|Fagnes', '13|Fagnes', '|Stavelot', '|Paul Frère', '|Blanchimont', '18|Bus Stop', '19|Bus Stop'] },
    redbullring: { radius: 140, smooth: 5, names: ['Niki Lauda', '', 'Remus', 'Schlossgold', '', 'Rauch', 'Würth', '', 'Jochen Rindt', 'Red Bull Mobile'] },
    // Catalunya (2023 layout, no final chicane): T6 and T11 are flat kinks the detector skips
    catalunya:   { radius: 120, smooth: 8, names: ['1|Elf', '2|', '3|Renault', '4|Repsol', '5|Seat', '7|Würth', '8|', '9|Campsa', '10|La Caixa', '12|Banc Sabadell', '13|', '14|New Holland'] },
    zandvoort:   { radius: 130, smooth: 5, names: ['Tarzan', 'Gerlach', 'Hugenholtz', 'Hunserug', '', 'Slotemaker', 'Scheivlak', 'Masters', '', 'Hans Ernst', '', 'Kumho', '', 'Arie Luyendyk'] },
    montreal:    { radius: 120, smooth: 5, names: ['Senna S', 'Senna S', '', '', '', '', '', '', '', "L'Épingle", '', '', 'Wall of Champions', 'Wall of Champions'] },
    bahrain:     { radius: 100, smooth: 7, names: ['Schumacher', '', '', '', '', '', '', '', '', '', '', '', '', '', ''] },
    sepang:      { radius: 100, smooth: 6, names: ['', '', '', 'Langkawi', 'Genting', 'Genting', 'KLIA', 'KLIA', 'Berjaya Tioman', '', '', '', '', 'Sunway Lagoon', ''] },
    lusail:      { radius: 230, smooth: 8, names: ['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''] },
    // Monaco: Beau Rivage is a kink the detector skips, and Massenet and the hairpin come out in two pieces
    monaco:      { radius: 80, smooth: 8, names: ['1|Sainte Dévote', '3|Massenet', '3|Massenet', '4|Casino', '5|Mirabeau Haute', '6|Fairmont Hairpin', '6|Fairmont Hairpin', '7|Mirabeau Bas', '8|Portier', '10|Nouvelle Chicane', '11|Nouvelle Chicane', '|', '12|Tabac', '|Piscine', '|Piscine', '|Piscine', '|Piscine', '|La Rascasse', '19|Anthony Noghès'] },
    // Yas Marina (2021 layout): T3, T4 and T8 are flat kinks the detector skips
    yasmarina:   { radius: 90, smooth: 7, names: ['1|', '2|', '5|Hairpin', '6|', '7|', '9|', '10|', '11|', '12|', '13|', '14|', '15|', '16|'] },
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
        // A name can carry the official turn number ("4|Roggia") when the detector's count differs from the real one
        const m = /^(\d*)\|(.*)$/.exec(names[k] || '');
        c.name = m ? m[2] : names[k] || '';
        c.num = m ? (m[1] ? +m[1] : null) : k + 1;
        c.label = c.num == null ? c.name : 'T' + c.num + (c.name ? ' · ' + c.name : '');
        for (let i = c.a - 8; i < c.b + 4; i++) cornerOf[(i + n) % n] = k;
    });
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, maxW = 0;
    for (let i = 0; i < n; i++) {
        minX = Math.min(minX, x[i]); maxX = Math.max(maxX, x[i]); minY = Math.min(minY, y[i]); maxY = Math.max(maxY, y[i]);
        maxW = Math.max(maxW, wl[i], wr[i]);
    }
    const track = { id: def.id, name: def.name, country: def.country, custom: !!def.custom, n, x, y, wr, wl, nx, ny, s, seg, curv, curvS, L,
        corners, cornerOf, kerbs: buildKerbs(corners), interior: area > 0 ? 1 : -1, maxW,
        bounds: { minX, minY, maxX, maxY }, sectors: [L / 3, 2 * L / 3], profiles: new Map() };
    narrowWhereClose(track);
    track.realScenery = def.scenery || null;
    buildBarriers(track);
    track.scenery = buildScenery(track);
    return track;
}

/**
 * Kerbs the way a real circuit has them: on the inside through the apex, and on the outside where
 * you turn in and where you run out to on the exit (longer, since that's where cars use it all).
 * Each is [from, to, side] in track points (3 m apart), side +1 = left. Indices may wrap past the lap.
 */
function buildKerbs(corners) {
    const out = [];
    for (const c of corners) {
        const len = c.b - c.a, inside = c.dir, outside = -c.dir;
        out.push([c.a, c.b, inside]);                                                    // apex
        out.push([c.a - clamp(Math.round(len * 0.6) + 5, 5, 12), c.a + 2, outside]);      // turn-in
        out.push([c.b - 3, c.b + clamp(Math.round(len * 0.8) + 6, 6, 16), outside]);      // track-out
    }
    return out;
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

/**
 * Circuits are drawn wider than life, which on a tight street track can make two parts of the lap
 * overlap (Monaco's hairpin). Where another stretch's centreline is close, trim the width on that
 * side so there's always at least 2 m between the two roads for a wall.
 */
function narrowWhereClose(track) {
    const { n, x, y, nx, ny, wl, wr, s, L } = track;
    const cross = findCrossover(track);
    const cyc = (a, b) => { const d = Math.abs(a - b); return Math.min(d, n - d); };
    const nearBridge = i => cross && (cyc(i, cross.lower) < 25 || cyc(i, cross.upper) < 25);
    const cell = 30, grid = new Map(), key = (a, b) => a * 73856093 ^ b * 19349663;
    for (let i = 0; i < n; i++) {
        const k = key(Math.floor(x[i] / cell), Math.floor(y[i] / cell));
        (grid.get(k) || grid.set(k, []).get(k)).push(i);
    }
    const newL = Float64Array.from(wl), newR = Float64Array.from(wr);
    for (let i = 0; i < n; i++) {
        if (nearBridge(i)) continue;
        const cx = Math.floor(x[i] / cell), cy = Math.floor(y[i] / cell);
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of grid.get(key(cx + a, cy + b)) || []) {
            let ds = Math.abs(s[i] - s[j]); ds = Math.min(ds, L - ds);
            const dx = x[j] - x[i], dy = y[j] - y[i], dc = Math.hypot(dx, dy);
            // A separate stretch, not just the far side of the same tight bend
            if (ds < Math.max(40, 4 * dc) || nearBridge(j)) continue;
            const left = dx * nx[i] + dy * ny[i] > 0;
            if (dc >= (left ? wl[i] : wr[i]) + Math.max(wl[j], wr[j]) + 2) continue;
            const cap = Math.max(3, (dc - 2) / 2);
            if (left) newL[i] = Math.min(newL[i], cap); else newR[i] = Math.min(newR[i], cap);
        }
    }
    wl.set(newL); wr.set(newR);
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
        // (a stretch of the whole lap, 0 to 1, starts and ends on the same point: walk all the way round)
        const i0 = fracIndex(track, f0), i1 = fracIndex(track, f1), steps = f1 - f0 >= 1 ? n : ((i1 - i0) % n + n) % n;
        for (let k = 0, i = i0; k < steps; k++, i = (i + 1) % n) { barL[i] = wl[i] + dist; barR[i] = wr[i] + dist; kind[i] = 2; }
    }
    clipBarriers(track, barL, barR);
    track.barL = barL; track.barR = barR; track.barKind = kind;
}

/**
 * Where another part of the lap runs close by (hairpin legs, a straight beside an infield loop),
 * the default run-off would put the wall on the other road, or past it, and let cars cut across.
 * Pull the wall in to halfway between the two road edges, then ease it in and out along the lap
 * so it never steps. The bridge on a figure-of-eight (Suzuka) is left alone.
 */
function clipBarriers(track, barL, barR) {
    const { n, x, y, nx, ny, wl, wr, s, seg, L } = track;
    const cell = 30, grid = new Map(), key = (a, b) => a * 73856093 ^ b * 19349663;
    for (let i = 0; i < n; i++) {
        const k = key(Math.floor(x[i] / cell), Math.floor(y[i] / cell));
        (grid.get(k) || grid.set(k, []).get(k)).push(i);
    }
    const cross = findCrossover(track);
    const cyc = (a, b) => { const d = Math.abs(a - b); return Math.min(d, n - d); };
    const nearBridge = i => cross && (cyc(i, cross.lower) < 25 || cyc(i, cross.upper) < 25);
    const onOtherRoad = (px, py, i) => {
        const cx = Math.floor(px / cell), cy = Math.floor(py / cell);
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of grid.get(key(cx + a, cy + b)) || []) {
            let ds = Math.abs(s[i] - s[j]); ds = Math.min(ds, L - ds);
            if (ds < 40 || nearBridge(j)) continue;
            if (Math.hypot(px - x[j], py - y[j]) < Math.max(wl[j], wr[j]) + 0.5) return j;
        }
        return -1;
    };
    for (const [bar, side, w] of [[barL, 1, wl], [barR, -1, wr]]) {
        // Normally a wall is at least 1.2 m off the white line; where two roads are drawn touching
        // (Monaco's Fairmont hairpin) it sits on the line halfway between their centrelines instead.
        const floor = new Float64Array(n);
        for (let i = 0; i < n; i++) {
            floor[i] = w[i] + 1.2;
            if (nearBridge(i)) continue;
            for (let r = w[i] + 1; r <= bar[i] + 1; r += 1) {
                const j = onOtherRoad(x[i] + side * nx[i] * r, y[i] + side * ny[i] * r, i);
                if (j >= 0) {
                    floor[i] = Math.min(floor[i], Math.hypot(x[i] - x[j], y[i] - y[j]) / 2);
                    bar[i] = Math.min(bar[i], Math.max(floor[i], (w[i] + r) / 2));
                    break;
                }
            }
        }
        // Taper: the wall can move out by at most 1 m per 2 m of track, both ways round the lap
        for (let pass = 0; pass < 2; pass++) {
            for (let i = 1; i < 2 * n; i++) { const a = i % n, b = (i - 1) % n; bar[a] = Math.max(floor[a], Math.min(bar[a], bar[b] + 0.5 * seg[b])); }
            for (let i = 2 * n - 2; i >= 0; i--) { const a = i % n, b = (i + 1) % n; bar[a] = Math.max(floor[a], Math.min(bar[a], bar[b] + 0.5 * seg[a])); }
        }
    }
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
    const rand = seededRandom(track.id.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
    const pick = list => list[Math.floor(rand() * list.length)];
    const real = track.realScenery ? fromOSM(track.realScenery, rand, theme) : (REAL[track.id] || {});
    // Water (for keeping trees off it and putting boats on it); islands in the sea are dry
    const waterPolys = (decor.features || []).filter(f => f.type === 'water' && !(track.realScenery)).map(f => band(f.from, f.to, f.side, f.d0, f.d1))
        .concat((real.shapes || []).filter(sh => (sh.k === 'water' || sh.k === 'sea') && !sh.l).map(sh => sh.p));
    const landPolys = (real.shapes || []).filter(sh => sh.k === 'land').map(sh => sh.p);
    const boxOf = p => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [px, py] of p) { a = Math.min(a, px); b = Math.min(b, py); c = Math.max(c, px); d = Math.max(d, py); } return [a, b, c, d]; };
    const waterBoxes = waterPolys.map(boxOf), landBoxes = landPolys.map(boxOf);
    const inAny = (px, py, polys, boxes) => polys.some((poly, k) => { const b = boxes[k]; return px >= b[0] && px <= b[2] && py >= b[1] && py <= b[3] && pointInPoly(px, py, poly); });
    const wet = (px, py) => inAny(px, py, waterPolys, waterBoxes) && !inAny(px, py, landPolys, landBoxes);
    // Trees are [x, y, radius, tone, kind], culled per 100 m cell when drawing. kind: 0 round, 1 pine, 2 palm, 3 bush;
    // tone indexes theme.tree, one past the end is the accent colour
    const trees = new Map(), pad = 200, tones = theme.tree.length;
    const addTree = (px, py, r, kind) => {
        if (kind == null) { const u = rand(), palms = theme.palms || 0; kind = u < palms ? 2 : u < palms + (theme.pines || 0) ? 1 : 0; }
        const tone = kind === 0 && theme.accent && rand() < theme.accentShare ? tones : Math.floor(rand() * tones);
        const ck = key(Math.floor(px / 100), Math.floor(py / 100));
        if (!trees.has(ck)) trees.set(ck, []);
        trees.get(ck).push([px, py, kind === 2 ? r * 0.9 : kind === 3 ? r * 0.55 : r, tone, kind]);
    };
    // Run-off outside each corner, with optional paint
    const paint = decor.paint;
    const runoffs = track.corners.map(c => {
        const side = -c.dir, frac = s2f(track, track.s[c.a]);
        const painted = paint && paint.at.some(([a, b]) => frac >= a && frac <= b);
        return { a: c.a, b: c.b, side, painted };
    });
    // Pit complex along the start straight with a grandstand opposite, the grid boxes, the paddock behind the pits
    // Pit side: from the real pit lane in the map data when there is one, else the circuit's decor setting
    const pitSide = real.pitSide ? (real.pitSide > 0 ? 'left' : 'right') : decor.pitSide || 'in';
    const standSide = { in: 'out', out: 'in', left: 'right', right: 'left' }[pitSide];
    const pits = { lane: band(-330 / L, 140 / L, pitSide, 2.5, 9), building: band(-300 / L, 110 / L, pitSide, 11, 30), stand: band(-260 / L, 60 / L, standSide, 6, 24),
        wall: band(-300 / L, 110 / L, pitSide, 1.6, 2.4), side: sideSign(pitSide) };
    const grid = [];
    for (let k = 0; k < 26; k++) {                                     // a box for every car in a full field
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
    if (theme.city && !real.noCity) for (let k = 0; k < 2600; k++) {
        const px = lerp(bounds.minX - 150, bounds.maxX + 150, rand()), py = lerp(bounds.minY - 150, bounds.maxY + 150, rand());
        const d = distToTrack(px, py);
        if (d < 7 || d > 190) continue;
        if (waterPolys.some(poly => pointInPoly(px, py, poly))) continue;
        buildings.push({ x: px, y: py, w: 10 + rand() * 22, h: 8 + rand() * 18, a: rand() * Math.PI,
            c: ROOF_SETS[theme.roofs || 'riviera'].other[Math.floor(rand() * ROOF_SETS[theme.roofs || 'riviera'].other.length)] });
    }
    // Real surroundings (map data or traced): forests get trees, towns get houses
    const shapes = (real.shapes || []).map(sh => {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, area = 0;
        sh.p.forEach(([px, py], k) => {
            minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py); maxY = Math.max(maxY, py);
            const [qx, qy] = sh.p[(k + 1) % sh.p.length]; area += px * qy - qx * py;
        });
        return { ...sh, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, r: Math.hypot(maxX - minX, maxY - minY) / 2, minX, minY, maxX, maxY, area: Math.abs(area / 2) };
    });
    // What's where, by 100 m cell: trees only grow on open ground, boats don't sit on piers
    const SOFT = new Set(['grass', 'golf', 'scrub', 'forest', 'land', 'field', 'dune', 'urban']);
    const cellOf = new Map();
    for (const sh of shapes) {
        if (sh.k === 'wheel' || sh.k === 'coaster') continue;
        const m = sh.l ? (sh.w || 5) / 2 + 2 : 0;
        for (let cx = Math.floor((sh.minX - m) / 100); cx <= Math.floor((sh.maxX + m) / 100); cx++)
            for (let cy = Math.floor((sh.minY - m) / 100); cy <= Math.floor((sh.maxY + m) / 100); cy++) { const k = key(cx, cy); (cellOf.get(k) || cellOf.set(k, []).get(k)).push(sh); }
    }
    const lineDist = (px, py, p) => {
        let best = Infinity;
        for (let k = 0; k + 1 < p.length; k++) {
            const [ax, ay] = p[k], [bx, by] = p[k + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
            const t = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
            best = Math.min(best, Math.hypot(ax + dx * t - px, ay + dy * t - py));
        }
        return best;
    };
    const hits = (px, py, test) => {
        for (const sh of cellOf.get(key(Math.floor(px / 100), Math.floor(py / 100))) || []) {
            const m = sh.l ? (sh.w || 5) / 2 + 2 : 0;
            if (px < sh.minX - m || px > sh.maxX + m || py < sh.minY - m || py > sh.maxY + m || !test(sh)) continue;
            if (sh.l ? lineDist(px, py, sh.p) < m : pointInPoly(px, py, sh.p)) return true;
        }
        return false;
    };
    /** Built on, paved or wet: no trees or houses here. */
    const blocked = (px, py) => hits(px, py, sh => !SOFT.has(sh.k)) || (!track.realScenery && waterPolys.some(poly => pointInPoly(px, py, poly)));
    const onPier = (px, py) => hits(px, py, sh => sh.k === 'pier' || sh.k === 'building');
    // Scattered trees on open ground near the circuit
    const count = Math.round(theme.trees * 3200 * (real.randomTrees ?? 1));
    for (let k = 0; k < count; k++) {
        const px = lerp(bounds.minX - pad, bounds.maxX + pad, rand()), py = lerp(bounds.minY - pad, bounds.maxY + pad, rand());
        const d = distToTrack(px, py);
        if (d < 20 || d > 240 || blocked(px, py)) continue;
        addTree(px, py, 2.5 + rand() * 4);
    }
    // Trees mapped one by one (along roads, round the paddock...)
    for (let k = 0; k < (real.treePoints || []).length; k += 2) addTree(real.treePoints[k], real.treePoints[k + 1], 2.5 + rand() * 2.5);
    // Woods are a dense canopy of overlapping trees, so they read as one bumpy blob; parks and golf courses get
    // clumps, scrub and dunes get bushes, towns without mapped buildings get houses
    let housesLeft = 5000;
    for (const sh of shapes) {
        if (sh.l || !['forest', 'urban', 'grass', 'golf', 'scrub', 'dune'].includes(sh.k)) continue;
        if (sh.k === 'urban' && housesLeft <= 0) continue;
        const want = { forest: Math.min(9000, sh.area / (sh.density || 125)), urban: Math.min(housesLeft, 900, sh.area / (sh.density || 900)),
            grass: Math.min(250, sh.area / 1400), golf: Math.min(400, sh.area / 700), scrub: Math.min(1500, sh.area / 130), dune: Math.min(900, sh.area / 240) }[sh.k];
        if (sh.k === 'urban') housesLeft -= want;
        for (let k = 0, made = 0; k < want * 4 && made < want; k++) {
            const px = lerp(sh.minX, sh.maxX, rand()), py = lerp(sh.minY, sh.maxY, rand());
            if (!pointInPoly(px, py, sh.p) || distToTrack(px, py) < (sh.k === 'urban' ? 10 : 14) || blocked(px, py)) continue;
            made++;
            if (sh.k === 'forest') addTree(px, py, 4 + rand() * 4);
            else if (sh.k === 'scrub' || sh.k === 'dune') addTree(px, py, 3 + rand() * 3, 3);
            else if (sh.k !== 'urban') addTree(px, py, 3 + rand() * 3);
            else buildings.push({ x: px, y: py, w: 8 + rand() * 16, h: 7 + rand() * 12, a: sh.a ?? rand() * Math.PI,
                c: pick(sh.palette || real.roofs || ROOF_SETS.temperate.res) });
        }
    }
    // Orchards and plantations: trees in neat rows along the plot (palms on Sepang's oil-palm estates)
    let planted = 0;
    for (const sh of shapes) {
        if (sh.k !== 'field' || !sh.o || sh.l) continue;
        const gap = sh.o === 2 ? 9 : 7, ca = Math.cos(sh.a || 0), sa = Math.sin(sh.a || 0);
        const r = Math.hypot(sh.maxX - sh.minX, sh.maxY - sh.minY) / 2;
        for (let u = -r; u < r; u += gap) for (let v = -r; v < r; v += gap) {
            if (planted > 8000) break;
            const px = sh.cx + u * ca - v * sa, py = sh.cy + u * sa + v * ca;
            if (!pointInPoly(px, py, sh.p) || distToTrack(px, py) < 14 || distToTrack(px, py) > 500 || hits(px, py, o => !SOFT.has(o.k))) continue;
            addTree(px, py, sh.o === 2 ? 4 + rand() * 1.2 : 2.4 + rand() * 0.8, sh.o === 2 ? 2 : 0);
            planted++;
        }
    }
    // Hedgerows: trees and bushes along the edges of fields
    for (const sh of shapes) {
        if (sh.k !== 'field' || sh.l) continue;
        let next = rand() * 10, acc = 0;
        for (let k = 0; k < sh.p.length; k++) {
            const [ax, ay] = sh.p[k], [bx, by] = sh.p[(k + 1) % sh.p.length], len = Math.hypot(bx - ax, by - ay);
            for (; next < acc + len; next += 8 + rand() * 14) {
                const t = (next - acc) / len, px = ax + (bx - ax) * t, py = ay + (by - ay) * t;
                if (rand() < 0.4 || distToTrack(px, py) < 14 || hits(px, py, o => !SOFT.has(o.k))) continue;
                addTree(px, py, 2.6 + rand() * 2.4, rand() < 0.5 ? 3 : 0);
            }
            acc += len;
        }
    }
    // Boats: moored stern-to along piers and marina quays, a few more out on open water
    const boats = [];
    const boatColour = () => TEAM[Math.floor(rand() * TEAM.length)];
    const putBoat = (b, clear = 0) => {
        const ca = Math.cos(b.a) * b.len / 2, sa = Math.sin(b.a) * b.len / 2;
        if (boats.length >= 900 || !wet(b.x, b.y) || !wet(b.x + ca, b.y + sa) || !wet(b.x - ca, b.y - sa) || onPier(b.x, b.y) || onPier(b.x + ca, b.y + sa) || distToTrack(b.x, b.y) < 8) return false;
        if (boats.some(o => Math.abs(o.x - b.x) < 60 && Math.hypot(o.x - b.x, o.y - b.y) < (o.len + b.len) * 0.26 + 1 + clear)) return false;
        boats.push(b); return true;
    };
    const moorAlong = (p, closed, off) => {
        for (let k = 0; k < (closed ? p.length : p.length - 1); k++) {
            const [ax, ay] = p[k], [bx, by] = p[(k + 1) % p.length], len = Math.hypot(bx - ax, by - ay);
            if (len < 5 || distToTrack(ax, ay) > 900) continue;
            const ux = (bx - ax) / len, uy = (by - ay) / len;
            for (const sg of [1, -1]) for (let d = 2 + rand() * 3; d < len - 2;) {
                const big = rand() < 0.1, L = big ? 15 + rand() * (theme.superyachts ? 28 : 8) : 6 + rand() * 8;
                const nxp = -uy * sg, nyp = ux * sg, gap = off + L / 2 + 0.5;
                if (rand() < 0.85) putBoat({ x: ax + ux * d + nxp * gap, y: ay + uy * d + nyp * gap, a: Math.atan2(nyp, nxp), len: L, c: boatColour() });
                d += L * 0.4 + 0.9;
            }
        }
    };
    for (const sh of shapes) if (sh.k === 'pier') moorAlong(sh.p, !sh.l, sh.l ? (sh.w || 4) / 2 : 0.3);
    for (const sh of shapes) if (sh.k === 'water' && sh.m && !sh.l) moorAlong(sh.p, true, 0.4);
    for (let k = 0, made = 0; k < 6000 && made < 45 && waterPolys.length; k++) {
        const px = lerp(bounds.minX - 600, bounds.maxX + 600, rand()), py = lerp(bounds.minY - 600, bounds.maxY + 600, rand());
        const d = distToTrack(px, py);
        if (d < 30 || d > 700 || ![[0, 0], [30, 0], [-30, 0], [0, 30], [0, -30]].every(([ox, oy]) => wet(px + ox, py + oy))) continue;
        const sail = rand() < 0.5;
        if (putBoat({ x: px, y: py, a: rand() * Math.PI * 2, len: sail ? 5 + rand() * 4 : 7 + rand() * 10, c: boatColour(), sail, wake: !sail && rand() < 0.8 }, 14)) made++;
    }
    // Beach umbrellas and towels
    const umbrellas = [];
    for (const sh of shapes) {
        if (sh.k !== 'beach' || sh.l) continue;
        const want = Math.min(700 - umbrellas.length, sh.area / 60);
        for (let k = 0, made = 0; k < want * 4 && made < want; k++) {
            const px = lerp(sh.minX, sh.maxX, rand()), py = lerp(sh.minY, sh.maxY, rand());
            if (!pointInPoly(px, py, sh.p) || wet(px, py) || distToTrack(px, py) < 10 || hits(px, py, o => o.k !== 'beach' && o.k !== 'sand' && !SOFT.has(o.k))) continue;
            made++;
            umbrellas.push({ x: px, y: py, a: rand() * Math.PI * 2, c: TEAM[Math.floor(rand() * 9)], t: ['#ffffff', '#ffd12e', '#27F4D2', '#FF87BC', '#64C4FF'][Math.floor(rand() * 5)] });
        }
    }
    // Farmland patchwork around rural circuits
    const fields = [];
    if (decor.fields && !real.noDecorAreas) for (let k = 0; k < 90; k++) {
        const px = lerp(bounds.minX - pad, bounds.maxX + pad, rand()), py = lerp(bounds.minY - pad, bounds.maxY + pad, rand());
        if (distToTrack(px, py) < 45) continue;
        fields.push({ x: px, y: py, w: 60 + rand() * 160, h: 40 + rand() * 120, a: rand() * Math.PI, c: ['rgba(255,230,120,0.18)', 'rgba(90,160,60,0.18)', 'rgba(170,140,80,0.16)', 'rgba(60,120,50,0.2)'][Math.floor(rand() * 4)] });
    }
    const stands = real.noAutoStands ? [] : track.corners.slice().sort((a, b) => b.peak - a.peak).slice(0, 3)
        .map(c => band(s2f(track, track.s[c.a] - 20), s2f(track, track.s[Math.min(c.b, n - 1)] + 20), c.dir > 0 ? 'right' : 'left', 16, 30));
    // One label per real corner: a corner the detector split in two keeps only its first piece labelled
    const labels = track.corners.filter((c, k) => c.label && (k === 0 || track.corners[k - 1].label !== c.label)).map(c => {
        const i = Math.floor((c.a + c.b) / 2) % n, side = -c.dir, w = side > 0 ? wl[i] : wr[i];
        return { text: c.label, x: x[i] + side * nx[i] * (w + 8), y: y[i] + side * ny[i] * (w + 8) };
    });
    // Decor features resolved to world geometry
    const realWheels = shapes.filter(sh => sh.k === 'wheel');
    const features = (decor.features || []).filter(f => !(real.noDecorAreas && AREA_FEATURES.has(f.type) && !(f.type === 'banking' && f.inset)) && !(f.type === 'wheel' && realWheels.length)).map(f => {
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
        if (f.type === 'tower' || f.type === 'wheel' || f.type === 'emoji' || f.type === 'diamond' || f.type === 'label' || f.type === 'pool') {
            const p = pointAt(f.at, f.side, f.dist);
            out.x = p.x; out.y = p.y;
            if (f.type === 'diamond') { const i = p.i; out.angle = Math.atan2(ny[i], nx[i]); }
            if (f.type === 'pool') { const i = p.i; out.angle = Math.atan2(ny[i], nx[i]) - Math.PI / 2; }
        }
        if (f.label && !out.x) {
            const mid = f.from != null ? pointAt((f.from + (wrapS(track, (f.to - f.from) * L) / L) / 2) % 1, f.side || 'in', (f.d0 + f.d1) / 2) : pointAt(f.at, 'in', 0);
            out.lx = mid.x; out.ly = mid.y;
        }
        return out;
    });
    for (const sh of realWheels) features.push({ type: 'wheel', x: sh.p[0][0], y: sh.p[0][1], r: sh.radius });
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
    return { theme, decor, real, shapes, trees, runoffs, pits, grid, paddock, gantry, carPark, fields, buildings, stands, labels, features, lights, barriers, boats, umbrellas,
        standColour: decor.standColour || theme.stand || '#3671C6' };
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
    return onTrack ? a : Math.min(a, PHYS.g * SURFACE.grass.latCap);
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
        w: 0, spinning: false, damageSide: Math.random() < 0.5 ? -1 : 1, lastHit: -1e9, canRetire: false, retired: false, out: false };
}

function hurt(c, amount, now) {
    if (amount <= 0) return;
    c.damage = Math.min(1, c.damage + amount);
    c.hitFlash = 0.5;
    if (c.damage >= 1 && c.canRetire && !c.retired) {
        c.retired = true; c.retireTime = now; c.pullSide = Math.sign(c.p ? c.p.lat : 0) || 1;
        if (c.isPlayer) setStatus('💥 Terminal damage. You\'re out (DNF)');
        else if (!state.player || !state.player.retired) setStatus(`❌ ${driverCode(c.name)} is out of the race`);
    }
}

/** Pure-pursuit steering towards a point `look` metres up the track, `offset` metres left of the centreline. */
function steerTowards(c, track, offset, look) {
    const i = indexAt(track, wrapS(track, c.p.s + look));
    const tx = track.x[i] + track.nx[i] * offset, ty = track.y[i] + track.ny[i] * offset;
    const alpha = wrapAngle(Math.atan2(ty - c.y, tx - c.x) - c.h);
    const delta = Math.atan2(2 * PHYS.wheelbase * Math.sin(alpha), look);
    const av = Math.abs(c.v);
    c.ctrl.steer = clamp(delta / steerLock(av, aLatMax(av, c.spec, c.onTrack, c.damage)), -1, 1);
}

/** A retired car slows down, pulls off the racing line and parks, then stops counting for contact. */
function retiredControl(c, track, now) {
    const p = c.p, av = Math.abs(c.v);
    const edge = c.pullSide > 0 ? p.wl : p.wr, bar = c.pullSide > 0 ? track.barL[p.i] : track.barR[p.i];
    const park = Math.max(edge + 1, Math.min(edge + 6, bar - 2.5));
    const parked = Math.abs(p.lat) >= park - 1.5;
    steerTowards(c, track, c.pullSide * park, 8 + 0.3 * av);
    c.ctrl.throttle = !parked && av < 8 ? 0.25 : 0;
    c.ctrl.brake = parked ? 1 : av > 10 ? 0.5 : 0;
    if (!c.out && ((parked && av < 1) || now - c.retireTime > 8000)) c.out = true;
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
    if (c.retired) retiredControl(c, track, now);

    // Barriers: an impulse against the wall. Only the speed *into* the wall is lost (plus friction
    // from the scrape), so a glancing touch costs a little and a head-on hit stops the car dead.
    const barrier = p.lat >= 0 ? track.barL[p.i] : track.barR[p.i];
    if (Math.abs(p.lat) > barrier - 1.0) {
        const sg = Math.sign(p.lat) || 1;
        const onx = p.nx * sg, ony = p.ny * sg;                     // unit normal pointing into the wall
        c.x = p.qx + onx * (barrier - 1.05);
        c.y = p.qy + ony * (barrier - 1.05);
        const [vx, vy] = carVel(c);
        const vn = vx * onx + vy * ony;
        if (vn > 0) {
            const tx = -ony, ty = onx, vt = vx * tx + vy * ty;
            const vt2 = Math.sign(vt) * Math.max(0, Math.abs(vt) - WALL.friction * (1 + WALL.bounce) * vn);
            setVel(c, -WALL.bounce * vn * onx + vt2 * tx, -WALL.bounce * vn * ony + vt2 * ty);
            // The nose (or tail) that touched gets shoved back, yawing the car towards the wall's line
            const a = wrapAngle(c.h - Math.atan2(ty * Math.sign(vt || 1), tx * Math.sign(vt || 1)));
            c.w -= Math.sign(a) * Math.min(2.5, vn * 0.09);
            if (vn > WALL.dmgFrom && now - c.lastHit > 250) {
                c.lastHit = now;
                hurt(c, (vn - WALL.dmgFrom) / WALL.dmgScale, now);
                // Peak deceleration if the car crushes ~60 cm into the barrier
                const gForce = Math.round(vn * vn / (2 * 0.6) / PHYS.g);
                if (c.isPlayer && vn > 8 && !c.retired) setStatus(`💥 Crash! ${gForce} g`);
            }
        }
    }
    const v = c.v, av = Math.abs(v);
    // Surface under the car: track, the paved strip just past the white line, or grass/gravel
    const edgeNow = p.lat >= 0 ? p.wl : p.wr, past = Math.abs(p.lat) - edgeNow;
    c.surface = past <= 0.7 ? 'track' : past <= 3 ? 'verge' : 'grass';
    const surf = SURFACE[c.surface];
    const gripK = surf.grip;
    const dmg = c.damage;

    let aEng = 0, aBrk = 0;
    if (ctrl.throttle > 0) {
        const aPower = spec.powerW * (1 - 0.3 * dmg) / (PHYS.mass * Math.max(6, av));
        aEng = ctrl.throttle * Math.min(PHYS.tractionG * PHYS.g * gripK * (c.warm || 1), aPower);
    }
    if (ctrl.brake > 0) {
        if (v > 0.8) aBrk = -(PHYS.brakeLow + (PHYS.brakeHigh - PHYS.brakeLow) * Math.min(1, av / 75)) * spec.brake * ctrl.brake * gripK;
        else aEng = -3 * ctrl.brake;
    }
    const aDrag = -Math.sign(v) * (0.5 * PHYS.rho * spec.cdA * (1 - (c.tow || 0)) * v * v / PHYS.mass + PHYS.rolling * surf.rolling + surf.drag * v * v);
    let aLong = aEng + aBrk + aDrag;

    // Race starts on tyres a bit off temperature: ~8% less grip, back to full over the first lap
    const warm = c.canRetire ? clamp(0.92 + 0.08 * Math.max(0, c.laps + p.s / track.L), 0.92, 1) : 1;
    c.warm = warm;
    const latMax = Math.min(aLatMax(av, spec, true, dmg) * warm, PHYS.g * surf.latCap);
    const delta = ctrl.steer * steerLock(av, latMax);
    let yaw = v / PHYS.wheelbase * Math.tan(delta);
    const longDemand = Math.abs(aBrk) + Math.max(0, aEng);
    const latAvail = latMax * Math.sqrt(Math.max(0.2, 1 - Math.pow(longDemand / (PHYS.tractionG * PHYS.g * 1.6), 2)));
    // Slip angle: how far the car points away from where it's actually going. Past ~25° the tyres
    // are gone and the driver is a passenger — the car keeps rotating and sliding until it slows.
    const beta = av > 3 ? Math.atan2(c.vLat, av) : 0;
    if (!c.spinning && av > 12 && (Math.abs(beta) > 0.45 || Math.abs(c.w) > 1.3)) {
        c.spinning = true;
        // Once the rear lets go it really goes: a spin carries on round, typically half a turn or so
        const dir = Math.sign(c.w || c.yawRate || beta) || 1;
        c.w = dir * Math.max(Math.abs(c.w), 2 + Math.random() * 1.5);
    }
    c.slip = 0;
    if (c.spinning) {
        // The velocity stays put in the world while the car rotates over it: the tyres are sliding,
        // scrubbing speed off along the direction of travel. (Keeping it in the car's frame instead
        // is what used to drive spinning cars round in circles.)
        const [vx, vy] = carVel(c), sp = Math.hypot(vx, vy);
        const scrub = PHYS.g * Math.min(1.1, surf.latCap) + (ctrl.brake ? 2 : 0) + Math.abs(aDrag);   // sliding rubber: about 1 g on tarmac
        const k = sp > 0.01 ? Math.max(0, sp - scrub * dt) / sp : 0;
        c.w *= Math.exp(-1.3 * dt);
        c.h += c.w * dt;
        c.yawRate = c.w;
        setVel(c, vx * k, vy * k);
        c.slip = 1;
        // Over when it's nearly stopped, or it's come round to point where it's going again
        const sp2 = sp * k, beta2 = Math.atan2(c.vLat, Math.max(0.1, c.v));
        if (sp2 < 5 || (c.v > 0 && Math.abs(beta2) < 0.25 && Math.abs(c.w) < 1.2)) { c.spinning = false; c.w *= 0.3; }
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
        c.vLat *= Math.exp(-surf.settle * dt);
        if (dmg > 0.3) yaw += (dmg - 0.3) * 0.12 * c.damageSide * Math.min(1, av / 30);   // bent bodywork pulls
        c.h += yaw * dt;
        c.yawRate = yaw;
        c.v = clamp(v + aLong * dt, -8, 120);
        if (!ctrl.throttle && !ctrl.brake && Math.abs(c.v) < 0.25) c.v = 0;
    }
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
function carCorners(c) { return cornersAt(c.x, c.y, c.h); }
function cornersAt(x, y, h) {
    const cs = Math.cos(h), sn = Math.sin(h), { l, w } = CAR_HALF;
    return [[l, w], [l, -w], [-l, -w], [-l, w]].map(([a, b]) => [x + a * cs - b * sn, y + a * sn + b * cs]);
}
const projectOnto = (pts, ax, ay) => {
    let lo = Infinity, hi = -Infinity;
    for (const [px, py] of pts) { const d = px * ax + py * ay; lo = Math.min(lo, d); hi = Math.max(hi, d); }
    return [lo, hi];
};

/**
 * Which way did these two cars actually come together? Look at where they were a moment ago (the
 * start of this physics step): the side they were still apart on is the side they hit on. Without
 * this, the shallowest way out of the overlap gets used instead, and a slightly off-centre rear-end
 * reads as a sideways hit on the rear wheel and spins the car in front. Normal points from a to b.
 */
function approachNormal(a, b) {
    if (a.px == null || b.px == null) return null;
    const ca = cornersAt(a.px, a.py, a.ph), cb = cornersAt(b.px, b.py, b.ph);
    const axes = [[Math.cos(a.ph), Math.sin(a.ph)], [-Math.sin(a.ph), Math.cos(a.ph)], [Math.cos(b.ph), Math.sin(b.ph)], [-Math.sin(b.ph), Math.cos(b.ph)]];
    let best = null;
    for (const [ax, ay] of axes) {
        const [aLo, aHi] = projectOnto(ca, ax, ay), [bLo, bHi] = projectOnto(cb, ax, ay);
        const gap = Math.max(bLo - aHi, aLo - bHi);
        if (gap > -0.02 && (!best || gap > best.gap)) {
            const dir = ((b.px - a.px) * ax + (b.py - a.py) * ay) >= 0 ? 1 : -1;
            best = { nx: ax * dir, ny: ay * dir, gap };
        }
    }
    if (!best) return null;
    // How deep they are now along that direction (to push them apart along it)
    const [aLo, aHi] = projectOnto(carCorners(a), best.nx, best.ny), [bLo, bHi] = projectOnto(carCorners(b), best.nx, best.ny);
    const depth = Math.min(aHi, bHi) - Math.max(aLo, bLo);
    return depth > 0 && depth < 2.5 ? { nx: best.nx, ny: best.ny, depth } : null;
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

/**
 * Slipstream: a car running close behind another, in line with it, has less air to push through.
 * Worth up to a third of the drag right on the gearbox, fading out by 60 m back. Only at speed,
 * so it matters on the straights and not in the hairpins.
 */
const TOW = { range: 60, max: 0.33, lane: 2.2, minSpeed: 33 };
function updateTow(cars, track) {
    for (const c of cars) {
        c.tow = 0;
        if (!c.p || c.out || !c.onTrack || c.v < TOW.minSpeed) continue;
        for (const o of cars) {
            if (o === c || !o.p || o.out) continue;
            let ds = o.p.s - c.p.s;
            if (ds < -track.L / 2) ds += track.L; else if (ds > track.L / 2) ds -= track.L;
            if (ds < 5 || ds > TOW.range || Math.abs(o.p.lat - c.p.lat) > TOW.lane) continue;
            c.tow = Math.max(c.tow, TOW.max * (1 - (ds - 5) / (TOW.range - 5)));
        }
    }
}

/** Where two overlapping cars actually touch: the average of the corners each has pushed into the other. */
function contactPoint(a, b) {
    const inside = (c, [px, py]) => {
        const dx = px - c.x, dy = py - c.y, cs = Math.cos(c.h), sn = Math.sin(c.h);
        return Math.abs(dx * cs + dy * sn) <= CAR_HALF.l && Math.abs(-dx * sn + dy * cs) <= CAR_HALF.w;
    };
    const pts = [...carCorners(a).filter(q => inside(b, q)), ...carCorners(b).filter(q => inside(a, q))];
    if (!pts.length) return [(a.x + b.x) / 2, (a.y + b.y) / 2];
    return [pts.reduce((s, q) => s + q[0], 0) / pts.length, pts.reduce((s, q) => s + q[1], 0) / pts.length];
}

/**
 * Car-to-car contact as a proper rigid-body impulse at the contact point. A hit near a car's nose or
 * tail mostly turns it rather than shoving it (that's the r²/I terms), and cars rubbing side by
 * side drag on each other through friction instead of sliding past like ice.
 */
function resolveCollisions(cars, now) {
    const m = PHYS.mass, I = CONTACT.inertia;
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
        const a = cars[i], b = cars[j];
        if (a.out || b.out) continue;                                // parked wrecks are off the racing surface
        const hit = obbOverlap(a, b);
        if (!hit) continue;
        const { nx, ny, depth } = approachNormal(a, b) || hit;
        a.x -= nx * depth / 2; a.y -= ny * depth / 2; b.x += nx * depth / 2; b.y += ny * depth / 2;
        const [cx, cy] = contactPoint(a, b);
        const rax = cx - a.x, ray = cy - a.y, rbx = cx - b.x, rby = cy - b.y;
        const [avx, avy] = carVel(a), [bvx, bvy] = carVel(b);
        const wa = a.yawRate || 0, wb = b.yawRate || 0;
        // Velocity of each car at the contact point (spin included), and the relative velocity there
        const rvx = (bvx - wb * rby) - (avx - wa * ray), rvy = (bvy + wb * rbx) - (avy + wa * rax);
        const rel = rvx * nx + rvy * ny;                            // closing speed along the contact normal
        // One impact = one lot of damage. Cars that stay pressed together (pushing, rubbing) only
        // re-arm once they've been apart for a moment.
        a.touch ||= new Map();
        const fresh = now - (a.touch.get(b) ?? -1e9) > 400;
        a.touch.set(b, now);
        if (rel >= 0) continue;
        if (fresh && window.__onContact) window.__onContact(a, b, -rel, [cx, cy]);   // debug hook
        const raN = rax * ny - ray * nx, rbN = rbx * ny - rby * nx;
        const jn = -(1 + CONTACT.bounce) * rel / (2 / m + raN * raN / I + rbN * rbN / I);
        // Friction along the contact, limited by how hard they're pressed together
        const tx = -ny, ty = nx, vt = rvx * tx + rvy * ty;
        const raT = rax * ty - ray * tx, rbT = rbx * ty - rby * tx;
        const jt = clamp(-vt / (2 / m + raT * raT / I + rbT * rbT / I), -CONTACT.friction * jn, CONTACT.friction * jn);
        const Jx = nx * jn + tx * jt, Jy = ny * jn + ty * jt;      // impulse on b; a gets the opposite
        setVel(a, avx - Jx / m, avy - Jy / m);
        setVel(b, bvx + Jx / m, bvy + Jy / m);
        // The tyres fight rotation: a shove along a car's length (rear-ender, nose into a gearbox) barely
        // turns it, while one from the side (into the rear wheel) turns it fully and can spin it.
        const sideOn = c => 0.25 + 0.75 * Math.abs(-Math.sin(c.h) * nx + Math.cos(c.h) * ny);
        a.w -= clamp((rax * Jy - ray * Jx) / I * sideOn(a), -2.5, 2.5);
        b.w += clamp((rbx * Jy - rby * Jx) / I * sideOn(b), -2.5, 2.5);
        if (fresh) {
            const d = (-rel - CONTACT.dmgFrom) / CONTACT.dmgScale;
            if (d > 0) { hurt(a, d, now); hurt(b, d, now); }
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
    // Skill is how much of the car's grip and braking the driver dares to use; top speed is the car's.
    const vTop = spec.topSpeed / 3.6 * 0.995, grip = AI_GRIP * skill;
    for (let i = 0; i < n; i++) {
        const R = 1 / Math.max(Math.abs(track.curvS[i]), 1e-4);
        let vi = 60;
        for (let k = 0; k < 5; k++) vi = Math.sqrt(aLatMax(vi, spec, true) * grip * R);
        v[i] = Math.min(vi, vTop);
    }
    // Brake points from the real brake curve (stronger at speed, plus drag), like the player's markers
    const dec = u => (PHYS.brakeLow + (PHYS.brakeHigh - PHYS.brakeLow) * Math.min(1, u / 75)) * spec.brake * 0.85 * skill
        + 0.5 * PHYS.rho * spec.cdA * u * u / PHYS.mass;
    for (let pass = 0; pass < 2; pass++) for (let i = 2 * n - 1; i >= 0; i--) {
        const a = i % n, b = (i + 1) % n;
        v[a] = Math.min(v[a], Math.sqrt(v[b] * v[b] + 2 * dec(v[b]) * track.seg[a]));
    }
    track.profiles.set(key, v);
    return v;
}

// ---------- Braking guide ----------
/**
 * Where the player's car has to brake, from a quick lap simulation with its own numbers: corner
 * speeds from the grip limit, then braking (a little inside the car's limit, so a beginner who hits
 * the marker makes the corner) and acceleration passes round the lap. Every stretch where that
 * speed falls by 30 km/h or more is a braking zone: `start` is the brake point, `end` the turn-in.
 */
function brakingGuide(track, spec) {
    const { n, seg, curvS } = track, v = new Float64Array(n);
    const drag = u => 0.5 * PHYS.rho * spec.cdA * u * u / PHYS.mass;
    const dec = u => (PHYS.brakeLow + (PHYS.brakeHigh - PHYS.brakeLow) * Math.min(1, u / 75)) * spec.brake * 0.85 + drag(u);
    const acc = u => Math.min(PHYS.tractionG * PHYS.g, spec.powerW / (PHYS.mass * Math.max(6, u))) - drag(u) - PHYS.rolling;
    for (let i = 0; i < n; i++) {
        const R = 1 / Math.max(Math.abs(curvS[i]), 1e-4);
        let vi = 60;
        for (let k = 0; k < 5; k++) vi = Math.sqrt(aLatMax(vi, spec, true) * 0.9 * R);
        v[i] = Math.min(vi, spec.topSpeed / 3.6);
    }
    for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < 2 * n; i++) { const a = i % n, b = (i + 1) % n; v[b] = Math.min(v[b], Math.sqrt(v[a] * v[a] + 2 * Math.max(0, acc(v[a])) * seg[a])); }
        for (let i = 2 * n - 1; i >= 0; i--) { const a = i % n, b = (i + 1) % n; v[a] = Math.min(v[a], Math.sqrt(v[b] * v[b] + 2 * dec(v[b]) * seg[a])); }
    }
    const falling = i => v[(i + 1) % n] < v[i] - 0.02;
    const zones = [];
    for (let i = 0; i < n; i++) {
        if (!falling(i) || falling((i - 1 + n) % n)) continue;
        let j = i;
        while (falling(j % n) && j - i < n) j++;
        const end = j % n;
        if ((v[i] - v[end]) * 3.6 < 30) continue;
        const k = track.cornerOf[(end + 6) % n] >= 0 ? track.cornerOf[(end + 6) % n] : track.cornerOf[end];
        const dir = k >= 0 ? track.corners[k].dir : Math.sign(curvS[(end + 6) % n]) || 1;
        zones.push({ start: i, end, vIn: v[i], vOut: v[end], side: -dir });   // boards go on the outside of the corner
    }
    // Countdown boards only where there's a straight to count down: not for the second half of a chicane
    zones.forEach((z, k) => {
        const prev = zones[(k - 1 + zones.length) % zones.length];
        z.boards = zones.length === 1 || wrapS(track, track.s[z.start] - track.s[prev.end]) > 150;
    });
    zones.braking = new Uint8Array(n);
    for (const z of zones) for (let i = z.start; i !== z.end; i = (i + 1) % n) zones.braking[i] = 1;
    return zones;
}

/**
 * A racing line, metres left of the centreline: outside on the way in, clipping the inside at the
 * apex, back out on the exit. Built from curvature smoothed at two scales; the difference of the
 * two swings the line wide before and after each bend.
 */
function racingLine(track) {
    const { n, curvS, wl, wr } = track;
    const smooth = (src, r) => {
        const out = new Float64Array(n);
        let sum = 0;
        for (let k = -r; k <= r; k++) sum += src[(k + n) % n];
        for (let i = 0; i < n; i++) { out[i] = sum / (2 * r + 1); sum += src[(i + r + 1) % n] - src[(i - r + n) % n]; }
        return out;
    };
    const inside = new Float64Array(n);
    for (let i = 0; i < n; i++) inside[i] = clamp(curvS[i] * 350, -1, 1);
    const near = smooth(inside, 12), wide = smooth(inside, 35);
    const raw = new Float64Array(n);
    for (let i = 0; i < n; i++) raw[i] = clamp(2.2 * near[i] - 1.4 * wide[i], -1, 1) * Math.min(wl[i], wr[i]) * 0.75;
    return smooth(raw, 8);
}

/** On a straight (where the AI is only limited by top speed), a tow lets it run faster than it could alone. */
function towBoost(c, i) {
    c.vMax ??= Math.max(...c.profile);
    return c.tow > 0 && c.profile[i] > 0.97 * c.vMax ? 1 + 0.35 * c.tow : 1;
}

/**
 * Each AI driver has a personality, fixed per name so a driver feels the same race to race:
 * aggression (how close they follow, how often they have a go, how late they brake when attacking)
 * and consistency (how rarely they make mistakes). Launch reaction and quality vary every start.
 */
function makeBrain(c, track, gridSide) {
    let h = 2166136261;
    for (const ch of c.name) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    const rnd = seededRandom(h), live = Math.random;
    const w = Math.min(track.wl[0], track.wr[0]);
    return {
        factor: new Float32Array(track.corners.length).fill(1), corner: -1, trouble: false, learned: 0,
        moveSide: 0, moveUntil: 0, moveKind: '', patience: 2, wary: 0,
        aggression: 0.25 + 0.75 * rnd(), consistency: 0.55 + 0.45 * rnd(),
        // Reaction 0.2-0.3 s like the real grid (the odd one asleep); launch mostly clean, sometimes wheelspin
        react: live() < 0.06 ? 0.35 + 0.15 * live() : 0.2 + 0.1 * live(),
        launch: live() < 0.12 ? 0.7 : 0.92 + 0.08 * live(),
        // Off the line everyone picks a lane for the run to turn 1 instead of queueing on the racing line
        // (on your own side of the grid, so nobody swaps sides straight across someone's nose)
        lane: gridSide * (0.3 + 0.45 * live()) * w, gridLat: gridSide * 2.8,
        defended: -1, attackCorner: -1, mistake: null, mistakes: 0,
        lineStyle: (rnd() - 0.5) * 0.4, lineBias: (rnd() - 0.5) * 1.6,
    };
}

/** The next corner within `range` metres up the road: its index, distance and which way it turns (+1 left). */
function nextCorner(track, s, range) {
    for (let d = 10; d < range; d += 6) {
        const k = track.cornerOf[indexAt(track, wrapS(track, s + d))];
        if (k >= 0) return { k, d, dir: track.corners[k].dir };
    }
    return null;
}

function aiControl(c, track, cars, dt, now) {
    const p = c.p, av = Math.abs(c.v), ctrl = c.ctrl, brain = c.brain;
    if (c.spinning) { ctrl.throttle = 0; ctrl.brake = 0.6; ctrl.steer = 0; brain.trouble = true; brain.mistake = null; return; }
    const sinceGo = (now - state.raceStart) / 1000;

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
    // Trouble = actually off, spun, or a real slide (not a one-frame slip spike at a direction change)
    brain.slideT = c.slip > 0.5 ? (brain.slideT || 0) + dt : 0;
    if (ci >= 0 && (!c.onTrack || c.spinning || brain.slideT > 0.3)) brain.trouble = true;
    brain.patience = Math.max(0, brain.patience - dt);

    // Chaos: the first lap is a scramble, the second still lively, then it settles into a race
    const lapsDone = c.laps + p.s / track.L;
    const chaos = clamp(1 - Math.max(0, lapsDone) / 2, 0.15, 1);
    const aggr = clamp(brain.aggression + 0.1 * chaos, 0, 1);

    const look = 8 + 0.4 * av;
    const iAhead = indexAt(track, wrapS(track, p.s + look));
    const kA = track.curvS[iAhead];
    // Lines: nobody snaps to "the" racing line. On a straight a driver stays where they are; only as a
    // corner comes up (from about 150 m plus a second and a bit before it) do they drift across to
    // set it up, each on their own version of the line: some use more kerb, some sit a bit wider.
    track.line ||= racingLine(track);
    const ahead = nextCorner(track, p.s, 420);
    const edge = Math.min(track.wl[iAhead], track.wr[iAhead]) - 1.3;
    const myLine = clamp(track.line[iAhead] * (1 + brain.lineStyle) + brain.lineBias, -edge, edge);
    const setup = ci >= 0 ? 1 : ahead ? clamp(1 - (ahead.d - 1.2 * av) / 150, 0, 1) : 0;
    // Off the grid: their own side, then the lane they picked for the run to turn 1
    const firstCorner = track.corners.length ? track.s[track.corners[0].a] : track.L * 0.1;
    const opening = c.laps < 0 || (c.laps === 0 && p.s < firstCorner);
    const hold = opening ? (sinceGo < 2.5 ? brain.gridLat : brain.lane) : c.lineOffset;
    let offset = lerp(hold, myLine, setup), vCap = Infinity, speedK = 1;

    // Traffic: the car directly ahead (looking as far as it takes to stop) and anyone close behind
    const scan = Math.max(40, av * av / (2 * AI_BRAKE) + 30);
    let blocker = null, chaser = null, carLeft = false, carRight = false, beside = null;
    for (const o of cars) {
        if (o === c || !o.p || o.out) continue;
        let ds = o.p.s - p.s;
        if (ds < -track.L / 2) ds += track.L; else if (ds > track.L / 2) ds -= track.L;
        const dLat = o.p.lat - p.lat;
        // Mirrors: a car overlapping us side by side
        if (Math.abs(ds) < 6 && Math.abs(dLat) < 4 && (!beside || Math.abs(ds) < Math.abs(beside.ds))) beside = { o, ds, dLat };
        if (Math.abs(ds) < 7 && Math.abs(dLat) < 3.6) {
            if (dLat > 0) carLeft = Math.min(carLeft === false ? Infinity : carLeft, dLat);
            else carRight = Math.min(carRight === false ? Infinity : carRight, -dLat);
        }
        // In our way: in the lane we're in, or the one we're steering into
        const inLane = Math.abs(dLat) < 3.4 || Math.abs(o.p.lat - c.lineOffset) < 3.4;
        if (ds > 0 && ds <= scan && inLane && (!blocker || ds < blocker.ds)) blocker = { o, ds, dLat };
        if (ds < 0 && ds > -14 && Math.abs(dLat) < 4.5 && o.v > c.v - 2 && (!chaser || ds > chaser.ds)) chaser = { o, ds, dLat };
    }
    const follow = 5 + 6 * (1 - aggr) + brain.wary * 3;
    const moving = brain.moveSide !== 0 && now < brain.moveUntil;
    if (!moving) { brain.moveSide = 0; brain.moveKind = ''; }
    const commit = (side, ms, kind) => { brain.moveSide = side; brain.moveUntil = now + ms; brain.moveKind = kind; };

    if (blocker) {
        const { o, ds, dLat } = blocker;
        // A wreck, a spinner or a car crawling along: get round it whatever lap or corner this is
        const hazard = o.spinning || o.retired || o.v < Math.max(8, 0.5 * av);
        if (hazard && brain.moveKind !== 'dodge') {
            const roomL = p.wl - o.p.lat, roomR = p.wr + o.p.lat;
            commit(roomL > roomR ? 1 : -1, 2500, 'dodge');
        } else if (!moving && ci < 0 && brain.patience <= 0 && sinceGo > 8 && ds < 30 && !hazard) {
            // Have a go? Faster, in the tow, or just up for it — the keener the driver, the less it takes
            const myPace = c.profile[iAhead] * towBoost(c, iAhead);
            const quicker = o.v < myPace * (0.995 - 0.02 * aggr);
            const urge = (quicker ? 1 : 0.08) * (0.3 + aggr) * (c.tow > 0.1 ? 1.5 : 1);
            if (Math.random() < urge * dt * 0.8) {
                // Up the inside of the next corner if it's close; otherwise wherever there's more room
                const roomL = p.wl - o.p.lat, roomR = p.wr + o.p.lat;
                const side = ahead && ahead.d < 220 && (ahead.dir > 0 ? roomL : roomR) > 3 ? ahead.dir : roomL > roomR ? 1 : -1;
                commit(side, 3800, 'attack');
                brain.target = o;
                brain.attackCorner = ahead ? ahead.k : -1;
                brain.patience = 3 + 3 * (1 - aggr);
            }
        }
        // Truly alongside only if we stay clear of them where we are heading too
        const alongside = Math.abs(dLat) > 2.3 && Math.abs(o.p.lat - c.lineOffset) > 2.3;
        // A car going as fast as we would at that spot will carry on doing so: just don't get closer
        // than `follow`. One that's off the pace (wrecked, spun, crawling) gets braked for from far
        // enough back to stop behind it, even if it's stopped.
        // Safe gap, always: fast enough only that we could still stop behind them if they stood on the
        // brakes this instant (we plan on a little less braking than they might use). At 300 km/h that's
        // about 30 m, in a slow corner just a few, and for a stopped car it means stopping in time.
        if (!alongside && !c.onTrack && !o.onTrack && o.v < 4) vCap = Math.min(vCap, 6);   // in the run-off: creep round them
        else if (!alongside) {
            const ov = Math.max(0, o.v), room = ds - follow;
            const dec = ov < 2 ? 12 : SAFE.mine;                       // a stopped car: no downforce to brake with at walking pace
            vCap = Math.min(vCap, room > 0 ? Math.sqrt(dec * (2 * room + ov * ov / SAFE.theirs)) : Math.max(0, ov - 2));
        }
        if (brain.moveSide && !alongside && ds < 5) vCap = Math.min(vCap, o.v - 1);   // don't punt them before you're past
        // A stalled or crashed car right in front: you can't steer round it standing still, so creep
        // past once the lane we're steering into clears it
        if (o.v < 2 && Math.abs(o.p.lat - c.lineOffset) > 2.3) vCap = Math.max(vCap, clamp((Math.abs(dLat) - 0.6) * 2.2, 0.8, 4));
    }
    // Blue flags: a car a lap or more up the road is right behind. Let it through: off its line,
    // lift a touch, and no defending.
    const lapper = lapperBehind(c, cars, track, 60);
    if (lapper) {
        if (ahead) brain.defended = ahead.k;
        if (!brain.moveSide || brain.moveKind === 'defend') commit(-(Math.sign(lapper.p.lat - p.lat) || 1), 1500, 'yield');
        speedK *= 0.96;
    }
    // Defend: someone's right behind with a corner coming. One move, to the inside, once per straight
    const fairToDefend = chaser && chaser.ds < -6 && chaser.o.v - c.v < 6
        && !(Math.sign(chaser.dLat) === ahead?.dir && Math.abs(chaser.dLat) > 1.2);     // they've already gone that way
    if (fairToDefend && !brain.moveSide && ci < 0 && ahead && ahead.d < 260 && brain.defended !== ahead.k) {
        brain.defended = ahead.k;
        if (Math.random() < 0.35 + 0.5 * aggr) commit(ahead.dir, Math.min(4000, ahead.d / Math.max(av, 10) * 1000 + 600), 'defend');
    }
    // A move that isn't on gets called off: not alongside by the time we're turning in? Back out, tuck in behind
    if (brain.moveKind === 'attack' && brain.target) {
        const o = brain.target;
        let dT = o.p ? o.p.s - p.s : 0;
        if (dT < -track.L / 2) dT += track.L; else if (dT > track.L / 2) dT -= track.L;
        if (o.out || o.retired || dT < -8) brain.target = null;                          // done: we're past
        else if (ahead && ahead.d < 70 && dT > 2.5) {
            brain.moveSide = 0; brain.moveKind = ''; brain.target = null;
            brain.patience = 2 + 2 * (1 - aggr);
        }
    }
    if (brain.moveSide) offset = brain.moveSide * Math.min(p.wl, p.wr) * 0.62;
    // Giving room: someone's level or ahead on the inside of the corner coming up. Don't turn in on
    // them; lift a little and let them have it (the side check below keeps our line clear of them).
    const cornerDir = ci >= 0 ? track.corners[ci].dir : ahead && ahead.d < 90 ? ahead.dir : 0;
    if (beside && cornerDir && Math.sign(beside.dLat) === cornerDir && beside.ds > -1.5) speedK *= 0.95;
    // Squeezed off our line into a corner (someone alongside): the speed for our line won't make it,
    // so brake earlier and harder, up to ~20% slower when right on the wrong edge.
    c.vMax ??= Math.max(...c.profile);
    const iBrake = indexAt(track, wrapS(track, p.s + 4 + av * 0.15));
    if (setup > 0.3 && c.onTrack && c.profile[iBrake] < 0.97 * c.vMax) speedK *= 1 - 0.2 * setup * clamp(Math.abs(p.lat - myLine) / Math.max(3, edge), 0, 1);
    // Attacking into a braking zone: brake a touch later than usual. Sometimes it works.
    if (brain.moveKind === 'attack' && ahead && ahead.k === brain.attackCorner) speedK *= 1 + 0.05 * aggr;

    // Mistakes: more likely early on, under pressure, and for the less consistent drivers
    const braking = ctrl.brake > 0.4 && av > 35;
    if (!brain.mistake && (ci >= 0 || braking) && sinceGo > 3) {
        const rate = 0.03 * (1 - brain.consistency + 0.05) * (0.3 + 1.6 * chaos) * (chaser ? 1.6 : 1);
        if (Math.random() < rate * dt) {
            const kind = braking ? 'lockup' : Math.random() < 0.5 ? 'wide' : 'snap';
            brain.mistake = { kind, until: now + (kind === 'snap' ? 250 : 900) };
            brain.mistakes++;
            if (kind === 'snap') c.w += (Math.random() < 0.5 ? -1 : 1) * (0.5 + 0.6 * Math.random());
        }
    }
    if (brain.mistake) {
        if (now > brain.mistake.until) brain.mistake = null;
        else if (brain.mistake.kind === 'lockup') speedK *= 1.12;                                          // braked too late
        else if (brain.mistake.kind === 'wide') offset = -Math.sign(kA || 1) * Math.max(p.wl, p.wr) * 0.95;   // ran wide
    }

    // Off the track: rejoin just inside the white line (not across to the racing line), and only
    // once nobody's coming. Drive back on; don't get dropped back on.
    let waitForGap = false;
    if (!c.onTrack && brain.moveKind !== 'dodge') {
        const side = Math.sign(p.lat) || 1;
        offset = side * ((side > 0 ? p.wl : p.wr) - 1.2);
        waitForGap = trafficComing(track, c, cars, p.s, 160);
    }
    // Awareness: project every nearby car 1.6 s ahead relative to us (in the track's frame, so a car
    // sliding or rejoining sideways counts). If we're on course to touch: match its speed if it's
    // ahead, and if it's coming across at us, get out of the way.
    let evade = 0;
    {
        const tx = p.ny, ty = -p.nx;                                   // along the track here
        const [mvx, mvy] = carVel(c);
        for (const o of cars) {
            if (o === c || !o.p || o.out) continue;
            const dx = o.x - c.x, dy = o.y - c.y;
            if (dx * dx + dy * dy > 4900) continue;
            const [ovx, ovy] = carVel(o);
            const ra = dx * tx + dy * ty, rl = dx * p.nx + dy * p.ny;
            const va = (ovx - mvx) * tx + (ovy - mvy) * ty, vl = (ovx - mvx) * p.nx + (ovy - mvy) * p.ny;
            const closing = ra * va + rl * vl;
            if (closing >= 0) continue;
            const tau = Math.min(1.6, -closing / (va * va + vl * vl));
            if (Math.abs(ra + va * tau) > 6 || Math.abs(rl + vl * tau) > 2.4) continue;
            const passing = o.v < 2 && Math.abs(o.p.lat - c.lineOffset) > 2.3;   // creeping round a stopped car
            if (ra > 3 && !passing) vCap = Math.min(vCap, Math.max(0, c.v + va - 1));      // ahead: drop to its speed along the track
            if (Math.abs(vl) > 1.5 && Math.abs(ra) < 14) evade = -Math.sign(rl) || 1;   // coming across: move away
        }
    }
    if (evade) {
        const lim = (evade > 0 ? p.wl : p.wr) - 1.2;
        offset = clamp(p.lat + evade * 3.5, -p.wr + 1.2, p.wl - 1.2);
        if (Math.abs(p.lat) > lim) speedK *= 0.9;                       // nowhere to go: scrub speed instead
    }
    // Lateral target changes at a sane rate — no darting (unless it's to get out of the way)
    const maxStep = (evade ? 5 : 2.5) * dt;
    c.lineOffset += clamp(offset - c.lineOffset, -maxStep, maxStep);
    // ...and never into a car that's alongside: hold our line until they're clear
    // (2.7 m centre to centre leaves ~80 cm between wheels; closer than that and we edge away)
    if (carLeft !== false) c.lineOffset = Math.min(c.lineOffset, p.lat - Math.max(0, 2.7 - carLeft));
    if (carRight !== false) c.lineOffset = Math.max(c.lineOffset, p.lat + Math.max(0, 2.7 - carRight));
    const tx = track.x[iAhead] + track.nx[iAhead] * c.lineOffset, ty = track.y[iAhead] + track.ny[iAhead] * c.lineOffset;
    const alpha = wrapAngle(Math.atan2(ty - c.y, tx - c.x) - c.h);
    const delta = Math.atan2(2 * PHYS.wheelbase * Math.sin(alpha), look);
    // A smooth driver never asks for more grip than there is: full lock would ask for 130%, so cap at ~100%
    ctrl.steer = clamp(delta / steerLock(av, aLatMax(av, c.spec, c.onTrack, c.damage)), -0.78, 0.78);
    const iSpeed = indexAt(track, wrapS(track, p.s + 3 + av * 0.06));     // just ahead: reacts in time without braking early
    const cs = track.cornerOf[iSpeed];
    const learned = cs >= 0 ? brain.factor[cs] : 1;
    const coldK = c.profile[iSpeed] < 0.97 * c.vMax ? Math.sqrt(c.warm || 1) : 1;      // corner speed goes with √grip
    const vT = Math.min(c.profile[iSpeed] * towBoost(c, iSpeed) * learned * speedK * coldK * (1 - 0.2 * c.damage), vCap);
    // Less confident drivers feed the power in more gently out of slow corners
    const exitCap = c.v < 0.7 * c.vMax ? clamp(0.55 + 0.45 * c.skill, 0.85, 1) : 1;
    ctrl.throttle = c.v < vT - 0.3 ? exitCap : 0;
    ctrl.brake = c.v > vT + 0.5 ? clamp((c.v - vT) / 2 + 0.5, 0, 1) : 0;  // committed braking, like the brake curve assumes
    // The start: reaction time, then a launch that's clean, decent, or bogged down
    if (sinceGo < brain.react) { ctrl.throttle = 0; ctrl.brake = 0; }
    else if (sinceGo < brain.react + 1.5) ctrl.throttle = Math.min(ctrl.throttle, brain.launch);
    if (!c.onTrack) {
        ctrl.throttle = waitForGap ? 0 : Math.min(ctrl.throttle, 0.6);
        ctrl.brake = waitForGap && av > 1 ? 0.6 : 0;
    }
    if (c.finished) ctrl.throttle = Math.min(ctrl.throttle, 0.4);
    // Properly stuck (beached, or nose-in against a wall) for a while: last resort, a marshal's push
    c.stuck = !c.onTrack && av < 2 && !waitForGap ? (c.stuck || 0) + dt : 0;
    if (c.stuck > 6 && recoverVehicle(track, c, cars)) c.stuck = 0;
}

/** A car at least half a lap ahead in the race that's within `range` metres behind on the road: it's lapping us. */
function lapperBehind(c, cars, track, range) {
    for (const o of cars) {
        if (o === c || !o.p || o.out || o.retired || o.finished) continue;
        if ((o.progress || 0) - (c.progress || 0) < track.L * 0.5) continue;
        const ds = wrapS(track, c.p.s - o.p.s);
        if (ds > 0 && ds < range) return o;
    }
    return null;
}

/** Is a car on the track coming up behind position `s` within `range` metres? */
function trafficComing(track, c, cars, s, range) {
    return cars.some(o => {
        if (o === c || o.out || !o.p || !o.onTrack || o.v < 15) return false;
        const ds = wrapS(track, s - o.p.s);
        return ds > 0 && ds < range;
    });
}

/**
 * Last-resort recovery: put a stuck car back at the edge of the track (never on the racing line),
 * stopped and pointing the right way, and only when nobody's coming. Returns false if it has to wait.
 */
function recoverVehicle(track, c, cars) {
    const p = c.p || project(track, c.x, c.y, c.hint);
    if (trafficComing(track, c, cars, p.s, 220)) return false;
    if (cars.some(o => o !== c && !o.out && o.p && Math.abs(wrapS(track, o.p.s - p.s + track.L / 2) - track.L / 2) < 15)) return false;
    const side = Math.sign(p.lat) || 1;
    const lat = side * ((side > 0 ? p.wl : p.wr) - 1.4);
    const keep = { laps: c.laps, lapStart: c.lapStart, finished: c.finished, finishTime: c.finishTime };
    placeVehicle(track, c, p.s, lat);
    Object.assign(c, keep);
    c.prevS = c.p.s;
    c.w = 0; c.spinning = false; c.lineOffset = lat;
    return true;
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
        src = readJSON(STORAGE.sprites, {})[id] || (REPAINTS[id] ? null : `/sprites/${id}.webp`);
        if (!src && REPAINTS[id]) {
            playerImage = spriteFor(id);
            const show = () => { $('carPreview').src = playerImage.toDataURL(); $('carPreview').hidden = false; };
            if (playerImage.ready) show(); else playerImage.onready = show;
        }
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

// ---------- Repainted cars (race only) ----------
// Some teams have no 3D model yet, so no top-down sprite. For the race, repaint the Cadillac (nearly
// all white and black, so it takes colour cleanly) in each team's 2026 colours: bright bodywork gets
// the main colour, the dark panels the second, a thin keyline where they meet, and the base car's own
// coloured details become the accent. Tyres, carbon and shadows stay as they are.
// stripes: [colour, width in sprite px, from, to] as fractions of the sprite's length (0 = front wing tip)
const REPAINTS = {
    // FW48: vivid gloss blue, black lower bodywork, white accents, red-and-white heritage keyline
    williams:    { base: 'cadillac', main: '#1f63e0', dark: '#0b1022', accent: '#ffffff', keyline: '#e3142c',
                   stripes: [['#ffffff', 6, 0.33, 0.45], ['#e3142c', 2, 0.33, 0.45]] },
    // VCARB 03: mostly white, blue tracing the contours, a red flash on the nose
    racingbulls: { base: 'cadillac', main: '#f3f4f8', dark: '#1d3fae', accent: '#e8102b', keyline: '#2f63ff',
                   stripes: [['#1d3fae', 8, 0.3, 0.44], ['#e8102b', 3, 0.3, 0.44]] },
    // A526: main blue (sidepods back to blue), pink on the nose top, a strip of the engine cover, front wing and endplates
    alpine:      { base: 'cadillac', main: '#0b56b8', dark: '#0a0f1e', accent: '#ff6fb3', keyline: '#ff6fb3', frontWing: '#ff6fb3',
                   stripes: [['#ff6fb3', 10, 0.3, 0.45], ['#ff6fb3', 6, 0.62, 0.86]] },
    // VF-26: white and black with more Toyota Gazoo red than before
    haas:        { base: 'cadillac', main: '#f2f2f4', dark: '#17171b', accent: '#e10a1e', keyline: '#e10a1e',
                   stripes: [['#e10a1e', 4, 0.3, 0.45], ['#e10a1e', 4, 0.62, 0.86]] },
};
const hexRGB = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

function repaintSprite(img, L) {
    const w = img.naturalWidth, h = img.naturalHeight;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const data = g.getImageData(0, 0, w, h), px = data.data;
    // Zones: 0 keep, 1 bright bodywork, 2 dark panels, 3 the base livery's coloured bits, 4 keyline
    const zone = new Uint8Array(w * h), lum = new Float32Array(w * h);
    const sum = [0, 0, 0, 0], cnt = [0, 0, 0, 0];
    for (let i = 0; i < w * h; i++) {
        const r = px[4 * i], gg = px[4 * i + 1], b = px[4 * i + 2], a = px[4 * i + 3];
        if (a < 40) continue;
        const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
        const l = (0.2126 * r + 0.7152 * gg + 0.0722 * b) / 255, sat = mx ? (mx - mn) / mx : 0;
        lum[i] = l;
        const x = i % w, outer = x < w * 0.26 || x > w * 0.74;
        let z = 0;
        if (sat > 0.35 && mx > 70) z = 3;
        else if (l > 0.55) z = 1;
        else if (l > 0.14 && !outer) z = 2;                // dark-grey bits out wide are tyres and wheel rims
        zone[i] = z;
        if (z) { sum[z] += l; cnt[z]++; }
    }
    // Smooth the bright/dark split into solid panels: the base car's reflections and streaks would
    // otherwise come out as speckle. Majority vote in a 7×7 window, twice.
    // The wings (front: top fifth of the sprite, rear: just above the bottom) carry the base car's
    // lettering, so they get a much wider window and come out as clean panels.
    const isWing = y => y < h * 0.2 || (y > h * 0.89 && y < h * 0.96);
    for (let pass = 0; pass < 2; pass++) {
        const src = zone.slice();
        for (let y = 0; y < h; y++) {
            const R = isWing(y) ? 7 : 3;
            if (y < R || y >= h - R) continue;
            for (let x = R; x < w - R; x++) {
                const i = y * w + x;
                if (src[i] !== 1 && src[i] !== 2) continue;
                let n1 = 0, n2 = 0;
                for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const z = src[i + dy * w + dx]; if (z === 1) n1++; else if (z === 2) n2++; }
                zone[i] = n1 >= n2 ? 1 : 2;
            }
        }
    }
    // Wing endplates (the outer few pixels of each wing row) in the team's accent colour
    for (let y = 0; y < h; y++) {
        if (!isWing(y)) continue;
        let lo = -1, hi = -1;
        for (let x = 0; x < w; x++) if (px[4 * (y * w + x) + 3] > 40) { if (lo < 0) lo = x; hi = x; }
        if (lo < 0 || hi - lo < w * 0.4) continue;
        for (let x = lo; x <= hi; x++) if ((x < lo + 7 || x > hi - 7) && zone[y * w + x]) zone[y * w + x] = 3;
    }
    // Real cars are mirror images side to side, the base livery isn't: copy the left half's panels across
    const cx = (w - 1) / 2;
    for (let y = 0; y < h; y++) for (let x = Math.ceil(cx); x < w; x++) {
        const i = y * w + x, j = y * w + Math.round(2 * cx - x);
        const zi = zone[i], zj = zone[j];
        if ((zi === 1 || zi === 2) && (zj === 1 || zj === 2)) zone[i] = zj;
    }
    // Team details: a front wing in its own colour, and stripes down the nose / engine cover (zone 5+)
    const extra = [];
    const paintable = i => zone[i] === 1 || zone[i] === 2 || zone[i] === 4;
    if (L.frontWing) {
        extra.push(hexRGB(L.frontWing));
        for (let y = 0; y < h * 0.2; y++) for (let x = 0; x < w; x++) if (paintable(y * w + x)) zone[y * w + x] = 4 + extra.length;
    }
    for (const [col, width, from, to] of L.stripes || []) {
        extra.push(hexRGB(col));
        for (let y = Math.floor(from * h); y < to * h; y++) for (let x = Math.floor(cx - width / 2 + 0.5); x <= cx + width / 2; x++) {
            const i = y * w + x;
            if (paintable(i)) zone[i] = 4 + extra.length;
        }
    }
    // Keyline: only along the edge of a real dark panel (most of a 9×9 patch next door is dark)
    const solidDark = new Uint8Array(w * h);
    for (let y = 4; y < h - 4; y++) for (let x = 4; x < w - 4; x++) {
        let n = 0;
        for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (zone[(y + dy) * w + x + dx] === 2) n++;
        solidDark[y * w + x] = n >= 45 ? 1 : 0;
    }
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (zone[i] === 1 && (solidDark[i - 1] && zone[i - 1] === 2 || solidDark[i + 1] && zone[i + 1] === 2)) zone[i] = 4;
    }
    sum.fill(0); cnt.fill(0);
    for (let i = 0; i < w * h; i++) { const z = zone[i] === 4 ? 1 : zone[i]; if (z && z < 4) { sum[z] += lum[i]; cnt[z]++; } }
    const cols = [null, hexRGB(L.main), hexRGB(L.dark), hexRGB(L.accent), hexRGB(L.keyline), ...extra];
    const mean = z => (z >= 4 || z === 3 ? (cnt[1] ? sum[1] / cnt[1] : 0.5) : cnt[z] ? sum[z] / cnt[z] : 0.5);
    for (let i = 0; i < w * h; i++) {
        const z = zone[i];
        if (!z) continue;
        // Keep the base car's shading: brighter or darker than its zone's average by the same ratio
        const shade = clamp(Math.sqrt(lum[i] / mean(z)), z === 2 ? 0.6 : 0.78, z === 2 ? 1.6 : 1.15);
        const [r, gg, b] = cols[z];
        px[4 * i] = Math.min(255, r * shade); px[4 * i + 1] = Math.min(255, gg * shade); px[4 * i + 2] = Math.min(255, b * shade);
    }
    g.putImageData(data, 0, 0);
    cv.ready = true;
    return cv;
}

/** Is this sprite (image or repainted canvas) ready to draw? */
const spriteReady = im => !!im && (im instanceof HTMLCanvasElement ? im.ready : im.complete && im.naturalWidth > 0);

const spriteCache = new Map();
/** A car's top-down sprite: one rendered in the Garage if there is one, else the shipped image, else a repaint, else nothing (vector car). */
function spriteFor(specKey) {
    if (spriteCache.has(specKey)) return spriteCache.get(specKey);
    const garage = readJSON(STORAGE.sprites, {})[specKey];
    if (!garage && REPAINTS[specKey]) {
        const cv = document.createElement('canvas');
        cv.ready = false;
        const base = new Image();
        base.onload = () => {
            const painted = repaintSprite(base, REPAINTS[specKey]);
            cv.width = painted.width; cv.height = painted.height;
            cv.getContext('2d').drawImage(painted, 0, 0);
            cv.ready = true;
            if (cv.onready) cv.onready();
        };
        base.src = `/sprites/${REPAINTS[specKey].base}.webp`;
        spriteCache.set(specKey, cv);
        return cv;
    }
    const src = garage || `/sprites/${specKey}.webp`;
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

// Driving aids. The 300/200/100 boards are always there (they're part of the circuit); these are extra.
const aids = Object.assign({ brake: false, line: false }, readJSON('f1hub.aids', {}));
function setAid(name, on) {
    aids[name] = on;
    writeJSON('f1hub.aids', aids);
    document.querySelectorAll(`[data-aid="${name}"]`).forEach(b => b.setAttribute('aria-pressed', on));
}
document.querySelectorAll('[data-aid]').forEach(b => {
    b.setAttribute('aria-pressed', aids[b.dataset.aid]);
    b.addEventListener('click', () => setAid(b.dataset.aid, !aids[b.dataset.aid]));
});
function setupSession() {
    const track = state.track;
    track.guide = brakingGuide(track, CAR_SPECS[playerSpecKey] || CAR_SPECS.concept);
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
            // Grid order is roughly pace order, but form on the day varies enough to make them race each other
            c.skill = skill * (1 - k * 0.0015) * (0.985 + Math.random() * 0.03);
            c.profile = speedProfile(track, c.spec, c.skill);
            state.cars.push(c);
        });
        // Where the player lines up: back of the grid, the middle, pole, or wherever the draw puts them
        const ais = state.cars.slice(1), n = ais.length;
        const slot = { back: n, mid: Math.floor(n / 2), pole: 0, random: Math.floor(Math.random() * (n + 1)) }[state.grid] ?? n;
        const order = [...ais.slice(0, slot), player, ...ais.slice(slot)];
        order.forEach((c, k) => { c.gridPos = k + 1; });
        order.forEach((c, k) => placeVehicle(track, c, -14 - 9 * k, (k % 2 ? -1 : 1) * 2.8));
        order.forEach((c, k) => { if (c.isAI) c.brain = makeBrain(c, track, k % 2 ? -1 : 1); });
        for (const c of state.cars) c.canRetire = true;
        state.phase = 'countdown';
        state.lightsStart = performance.now() + 1500;                       // a moment to settle, then the lights
        state.countdownEnd = state.lightsStart + 4000 + 200 + Math.random() * 2800;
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
        if (a.retired !== b.retired) return a.retired ? 1 : -1;          // DNFs drop to the back
        return (b.progress || 0) - (a.progress || 0);
    });
}

function finishCheck(now) {
    if (state.mode !== 'race') return;
    for (const c of state.cars) if (!c.finished && !c.retired && c.laps >= state.laps) { c.finished = true; c.finishTime = now - state.raceStart; }
    const me = state.player;
    if ((me.finished || me.retired) && state.phase !== 'finished') { state.phase = 'finished'; setTimeout(showResults, me.retired ? 3000 : 1200); }
}

function showResults() {
    const order = sessionPositions();
    const pos = order.indexOf(state.player) + 1;
    $('resultsTitle').textContent = state.player.retired ? 'DNF. Terminal damage' : pos === 1 ? 'P1 — You win!' : `P${pos} of ${order.length}`;
    const leader = order[0];
    const fastest = order.reduce((b, c) => (c.bestLap && (!b || c.bestLap < b.bestLap)) ? c : b, null);
    // Places gained or lost from the grid
    const moved = (c, k) => {
        if (!c.gridPos || c.retired) return '';
        const d = c.gridPos - (k + 1);
        return d > 0 ? `<span class="gain">▲${d}</span>` : d < 0 ? `<span class="loss">▼${-d}</span>` : '<span class="same">–</span>';
    };
    $('resultsTable').innerHTML = order.map((c, k) => `
        <tr class="${c.isPlayer ? 'me' : ''}">
            <td>${k + 1}</td>
            <td><span class="swatch" style="background:${c.colours[0]}"></span>${escapeHtml(c.name)}${c.number ? ` <small>#${c.number}</small>` : ''}</td>
            <td class="muted">${escapeHtml(c.label)}</td>
            <td class="moved">${moved(c, k)}</td>
            <td class="num muted${c === fastest ? ' fastest' : ''}">${c.bestLap ? fmtTime(c.bestLap) : '—'}${c.brain && c.brain.learned ? ` <small title="corners this driver learned to take more carefully">🧠${c.brain.learned}</small>` : ''}</td>
            <td class="num">${c.retired ? 'DNF' : c.finished ? (k === 0 ? fmtTime(c.finishTime) : '+' + ((c.finishTime - leader.finishTime) / 1000).toFixed(3)) : lapsDown(c, leader)}</td>
        </tr>`).join('');
    $('results').hidden = false;
}
/** For a car still out there when the results go up: lapped, or just not home yet. */
function lapsDown(c, leader) {
    const down = Math.floor((leader.progress - c.progress) / state.track.L);
    return down >= 1 ? `+${down} lap${down > 1 ? 's' : ''}` : 'Running';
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
        else if (lap.running) { lap.last = null; setStatus(lap.cut ? 'Lap deleted. Track limits' : 'Lap not counted — missed a sector'); }
        lap.running = true; lap.start = now; lap.number++; lap.valid = true; lap.cut = false; lap.sector = 0;
        lap.sectors = [null, null, null]; lap.sectorStart = now; lap.samples = []; lap.lastSample = 0;
    } else if (crossedBack) {
        lap.valid = false; setStatus('Wrong way!');
    } else if (lap.running) {
        // Track limits (time trial): all four wheels over the white line deletes the lap
        const edge = p.lat >= 0 ? p.wl : p.wr;
        if (state.mode === 'timetrial' && lap.valid && Math.abs(p.lat) > edge + CAR_HALF.w + 0.05) {
            lap.valid = false; lap.cut = true; setStatus('⚠️ Track limits. Lap deleted');
        }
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
let camAnchor = 0.62, camLead = [0, 0], lastRender = 0;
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
let crowdFill = null, carFill = null, rowsFill = null, orchardFill = null, mowFill = null, rippleFill = null;

function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    groundFill = ctx.createPattern(groundPattern, 'repeat');
    gravelFill = ctx.createPattern(gravelPattern, 'repeat'); gravelFill.setTransform(new DOMMatrix().scale(0.2));
    hatchFill = ctx.createPattern(hatchPattern, 'repeat'); hatchFill.setTransform(new DOMMatrix().scale(0.25));
    waveFill = ctx.createPattern(wavePattern, 'repeat'); waveFill.setTransform(new DOMMatrix().scale(0.3));
    grainFill = ctx.createPattern(grainPattern, 'repeat');
    crowdFill = ctx.createPattern(crowdTile, 'repeat'); carFill = ctx.createPattern(carParkTile, 'repeat'); rowsFill = ctx.createPattern(rowsTile, 'repeat');
    orchardFill = ctx.createPattern(orchardTile, 'repeat'); mowFill = ctx.createPattern(mowTile, 'repeat'); rippleFill = ctx.createPattern(rippleTile, 'repeat');
}
/** A pattern laid in world metres: rotated to a plot's long side, s metres per tile pixel. */
function laid(pattern, a, sc) { pattern.setTransform(new DOMMatrix().rotateSelf(a * 180 / Math.PI).scaleSelf(sc)); return pattern; }
new ResizeObserver(resize).observe(canvas);
resize();

// Real-world surroundings: OpenStreetMap data per circuit (tracks/scenery/<id>.json), or traced shapes (race-scenery.js)
const SHAPE_ABOVE = new Set(['building', 'stand', 'tent']);
// Flat cartoon fills: bright, a little candy-coloured, so the scenery sits with the cars instead of under them
const SHAPE_FILL = { field: '#d9c25e', grass: '#6dbb55', golf: '#80d064', forest: '#2f8a3e', water: '#3fb0e8', sand: '#f1d48e', gravel: '#e3c98d',
    tarmac: '#6f6f80', carpark: '#7d7d90', banking: '#77778a', urban: '#efe3cc', tent: '#ffffff', industrial: '#cfd3e6', pitch: '#5fbf4a',
    athletics: '#e2683c', runway: '#6f6f80', sea: '#2f9be0', beach: '#f8e2a4', dune: '#ecd38f', scrub: '#93bf57', pool: '#5fe3ee', pier: '#eadfc8' };
const FIELD_COLOURS = ['#e8c766', '#a9d16a', '#dcb45a', '#8cc85a', '#c9d97a', '#e6a95c', '#b6dc7c', '#d8c070'];
let groundColour = '#5aa84a';      // islands ('land' shapes) are painted in the circuit's ground colour
const LINE_STYLE = { road: ['#77778a', '#3a3a4c'], raceway: ['#4a4a58', '#1e1e2a'], river: ['#3fb0e8', '#2a8cc4'], rail: ['#a39686', null], runway: ['#6f6f80', '#3a3a4c'],
    pier: ['#eadfc8', '#1e1e2a'] };
const LANDMARK = /tower|torre|paddock|\bpits?\b|pit ?(building|lane)|media|control|casino|biosph|museum|musée|museo|stadium|stadion|arena|grandstand|tribun|velódromo|palacio/i;
const AREA_FEATURES = new Set(['water', 'stand', 'building', 'stadium', 'banking']);
// How many rounds of corner cutting each kind gets: nature is blobby, fields and towns just soft-cornered
const ROUNDED = { forest: 2, grass: 2, golf: 2, scrub: 2, water: 2, sea: 2, land: 2, sand: 2, beach: 2, dune: 2, field: 1, urban: 1, industrial: 1 };
const pairs = flat => { const out = []; for (let i = 0; i < flat.length; i += 2) out.push([flat[i], flat[i + 1]]); return out; };
const tint = (c, night, k = 0.5) => night ? dusk(c, k + 0.12) : c;
/** Night colours: darker and shifted to a cool blue-violet (a cartoon night), not just darker (which turns sand to mud). */
function dusk(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    const r0 = (n >> 16) & 255, g0 = (n >> 8) & 255, b0 = n & 255, l = (r0 + g0 + b0) / 3;   // a third of the way to grey, then cooled
    const r = (r0 * 0.65 + l * 0.35) * k * 0.85, g = (g0 * 0.65 + l * 0.35) * k * 0.92, b = Math.min(255, (b0 * 0.65 + l * 0.35) * k * 1.05 + 14);
    return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
}

/** A circuit's OpenStreetMap scenery file as drawable shapes; it replaces the generic decoration. */
function fromOSM(data, rand, theme) {
    const roofs = ROOF_SETS[theme.roofs || 'temperate'];
    const shapes = data.shapes.map(([k, flat, ex]) => {
        const sh = { k, p: pairs(flat), ...(ex || {}) };
        if (k === 'wheel') { sh.radius = sh.r; delete sh.r; return sh; }
        if (sh.r) sh.c = roofs[sh.r][Math.floor(rand() * roofs[sh.r].length)];
        if (sh.n && k === 'building') { const lm = LANDMARKS.find(l => l.match.test(sh.n)); if (lm) { if (lm.c) sh.c = lm.c; if (lm.dome) sh.dome = lm.dome; } }
        if (k === 'urban') sh.density = 1400;
        if (k === 'field') sh.c = sh.o === 2 ? '#7cc05a' : sh.o ? '#9ccc5e' : FIELD_COLOURS[polyHash(sh.p) % FIELD_COLOURS.length];
        if (!sh.l && ['field', 'carpark', 'golf', 'pitch'].includes(k)) sh.a = longAxis(sh.p);
        if (!sh.l && ROUNDED[k] && sh.p.length >= 4 && sh.p.length < 2500) sh.p = rounded(sh.p, ROUNDED[k]);
        return sh;
    });
    return { shapes, noAutoPits: true, noAutoStands: true, noCity: true, noDecorAreas: true, randomTrees: 0.3, roofs: roofs.res,
        pitSide: data.pit ? data.pit.side : null, pitLane: !!data.pit, gravel: data.gravel || 0, treePoints: data.trees || [] };
}
function tracePath(p, closed = true) { ctx.beginPath(); p.forEach(([px, py], k) => k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)); if (closed) ctx.closePath(); }
/** Polylines (roads, rivers, railways, other circuits): pass 0 is the dark casing, 1 the fill, 2 the markings. */
function drawLineShape(sh, night, pass) {
    const [fill, casing] = LINE_STYLE[sh.k] || LINE_STYLE.road, w = sh.bank ? 13 : sh.w || 6;
    ctx.lineJoin = ctx.lineCap = 'round';
    if (pass === 0) {
        if (sh.bank) {                                                  // the old banking: a red and white kerb all along
            tracePath(sh.p, false); ctx.strokeStyle = INK; ctx.lineWidth = w + 3.2; ctx.stroke();
            ctx.lineCap = 'butt'; ctx.strokeStyle = '#E8002D'; ctx.lineWidth = w + 2.4; ctx.stroke();
            ctx.strokeStyle = '#ffffff'; ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]);
        } else if (casing) { tracePath(sh.p, false); ctx.strokeStyle = tint(casing, night); ctx.lineWidth = w + 1.4; ctx.stroke(); }
    } else if (pass === 1) {
        tracePath(sh.p, false); ctx.strokeStyle = tint(sh.bank ? '#7a7a8c' : fill, night); ctx.lineWidth = w; ctx.stroke();
    } else {
        if (sh.k === 'rail') { tracePath(sh.p, false); ctx.lineCap = 'butt'; ctx.strokeStyle = tint('#6a5d50', night); ctx.lineWidth = w + 1; ctx.setLineDash([0.5, 1.5]); ctx.stroke(); ctx.setLineDash([]); }
        else if ((sh.k === 'road' && w >= 10) || sh.k === 'runway') {   // centre line on the big roads and runways
            tracePath(sh.p, false); ctx.lineCap = 'butt'; ctx.strokeStyle = night ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.8)';
            ctx.lineWidth = sh.k === 'runway' ? 1.2 : 0.45; ctx.setLineDash(sh.k === 'runway' ? [10, 10] : [3, 4]); ctx.stroke(); ctx.setLineDash([]);
        } else if (sh.bank) { tracePath(sh.p, false); ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 0.5; ctx.setLineDash([2, 5]); ctx.stroke(); ctx.setLineDash([]); }
    }
    ctx.lineCap = 'butt';
}
function drawShape(sh, night, standColour) {
    if (sh.k === 'road' || sh.l) { for (let pass = 0; pass < 3; pass++) drawLineShape(sh, night, pass); return; }
    if (sh.k === 'stand') { drawStandShape(sh.p, sh.c || standColour, night); return; }
    if (sh.k === 'building' || sh.k === 'tent') { drawRoof(sh, night); return; }
    if (sh.noFill) return;                                              // e.g. trees scattered over a golf course
    if (sh.k === 'land') { fillPoly(sh.p, groundColour); return; }
    const base = sh.c || SHAPE_FILL[sh.k] || '#888', c = tint(base, night, 0.45);
    fillPoly(sh.p, c);
    const k = sh.k;
    if (k === 'water' || k === 'sea') {
        ctx.fillStyle = waveFill; ctx.fill();
        ctx.strokeStyle = night ? 'rgba(160,210,240,0.35)' : 'rgba(225,248,255,0.9)'; ctx.lineWidth = 2.2; ctx.lineJoin = 'round'; ctx.stroke();   // foamy shoreline
        return;
    }
    if (k === 'pool') { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.9; ctx.stroke(); ctx.fillStyle = waveFill; ctx.fill(); return; }
    if (k === 'sand' || k === 'beach' || k === 'dune') { ctx.fillStyle = laid(rippleFill, 0.3, 0.12); ctx.fill(); }
    else if (k === 'gravel') { ctx.fillStyle = gravelFill; ctx.fill(); }
    else if (k === 'carpark') { ctx.fillStyle = laid(carFill, sh.a || 0, 0.25); ctx.fill(); }
    else if (k === 'tarmac' || k === 'runway') { ctx.fillStyle = hatchFill; ctx.globalAlpha = 0.5; ctx.fill(); ctx.globalAlpha = 1; }
    else if (k === 'field') { ctx.fillStyle = laid(sh.o ? orchardFill : rowsFill, sh.a || 0, sh.o ? 0.25 : 0.4); ctx.fill(); }
    else if (k === 'golf' || k === 'pitch') { ctx.fillStyle = laid(mowFill, sh.a || 0, 0.25); ctx.fill(); }
    else if (k === 'banking') { ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 0.6; ctx.setLineDash([3, 5]); ctx.stroke(); ctx.setLineDash([]); }
    // a soft darker edge in the shape's own colour; pitches and tracks get white lines
    ctx.lineJoin = 'round';
    if (k === 'pitch' || k === 'athletics') { ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 0.5; }
    else if (k === 'field') { ctx.strokeStyle = tint('#4f8f3a', night); ctx.lineWidth = 1.3; }
    else if (k === 'carpark' || k === 'tarmac' || k === 'pier') { ctx.strokeStyle = INK; ctx.lineWidth = 0.6; }
    else { ctx.strokeStyle = night ? dusk(base, 0.32) : shade(base, 0.78); ctx.lineWidth = 0.9; }
    ctx.stroke();
}

/** A flat roof: drop shadow, colour, a lighter parapet just inside the edge, ink outline; domes on top of landmarks. */
function drawRoof(sh, night) {
    const c = tint(sh.c || SHAPE_FILL[sh.k] || '#e9e4f0', night, 0.55);
    ctx.save(); ctx.translate(1.6, -1.6); fillPoly(sh.p, 'rgba(20,20,40,0.28)'); ctx.restore();
    fillPoly(sh.p, c);
    if (sh.area > 60) { ctx.save(); ctx.clip(); ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 2.4; ctx.stroke(); ctx.restore(); }
    ctx.strokeStyle = INK; ctx.lineWidth = 0.6; ctx.lineJoin = 'round'; ctx.stroke();
    if (sh.dome) drawDome(ctx, sh.cx, sh.cy, Math.min(26, Math.sqrt(sh.area) * 0.3), tint(sh.dome, night));
}

function fillPoly(poly, colour, stroke) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    poly.forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py));
    ctx.closePath();
    ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 0.5; ctx.stroke(); }
}

/** Rows of seats in two tones of the stand's colour, packed with fans. poly: a band, one long edge then the other back. */
function drawStand(poly, colour, night) {
    ctx.save(); ctx.translate(1.5, -1.5); fillPoly(poly, 'rgba(20,20,40,0.3)'); ctx.restore();
    fillPoly(poly, tint(colour, night));
    const half = poly.length / 2;
    ctx.save(); ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (let r = 1; r < 8; r += 2) {
        const t = r / 8;
        for (let k = 0; k < half; k++) {
            const [ax, ay] = poly[k], [bx, by] = poly[poly.length - 1 - k];
            k ? ctx.lineTo(lerp(ax, bx, t), lerp(ay, by, t)) : ctx.moveTo(lerp(ax, bx, t), lerp(ay, by, t));
        }
    }
    ctx.stroke();
    ctx.fillStyle = laid(crowdFill, 0, 0.1); ctx.globalAlpha = night ? 0.5 : 0.85; ctx.fill(); ctx.globalAlpha = 1;
    ctx.restore();
    tracePath(poly); ctx.strokeStyle = INK; ctx.lineWidth = 0.7; ctx.stroke();
}

/** A grandstand of any outline (from map data): bold seat rows parallel to its longest side, and the crowd. */
function drawStandShape(poly, colour, night) {
    ctx.save(); ctx.translate(1.6, -1.6); fillPoly(poly, 'rgba(20,20,40,0.3)'); ctx.restore();
    fillPoly(poly, tint(colour, night));
    const a = longAxis(poly), ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux;
    let lo = Infinity, hi = -Infinity, alo = Infinity, ahi = -Infinity;
    for (const [px, py] of poly) { const v = px * vx + py * vy, u = px * ux + py * uy; lo = Math.min(lo, v); hi = Math.max(hi, v); alo = Math.min(alo, u); ahi = Math.max(ahi, u); }
    ctx.save(); ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let v = lo + 1.6; v < hi; v += 1.6) { ctx.moveTo(ux * alo + vx * v, uy * alo + vy * v); ctx.lineTo(ux * ahi + vx * v, uy * ahi + vy * v); }
    ctx.stroke();
    ctx.fillStyle = laid(crowdFill, a, 0.1); ctx.globalAlpha = night ? 0.5 : 0.85; ctx.fillRect(Math.min(alo, -1e5), Math.min(lo, -1e5), 2e5, 2e5); ctx.globalAlpha = 1;
    ctx.restore();
    tracePath(poly); ctx.strokeStyle = INK; ctx.lineWidth = 0.7; ctx.stroke();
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
    groundColour = night ? dusk(theme.ground, 0.6) : theme.ground;
    ctx.fillStyle = groundColour;
    ctx.fillRect(camX - viewRadius * 1.2, camY - viewRadius * 1.2, viewRadius * 2.4, viewRadius * 2.4);
    ctx.save();
    ctx.translate(camX, camY); ctx.scale(0.5, 0.5);
    ctx.fillStyle = groundFill;
    ctx.fillRect(-viewRadius * 2.4, -viewRadius * 2.4, viewRadius * 4.8, viewRadius * 4.8);
    ctx.restore();
    if (theme.desert) {                                                 // wind ripples in the sand
        ctx.fillStyle = laid(rippleFill, 0.3, 0.15);
        ctx.fillRect(camX - viewRadius * 1.2, camY - viewRadius * 1.2, viewRadius * 2.4, viewRadius * 2.4);
    } else if (!theme.city && (theme.palms || 0) < 1 && theme.trees > 0.2) {   // mown stripes on grass circuits
        ctx.fillStyle = 'rgba(255,255,255,0.045)';
        for (let gx = Math.floor((camX - viewRadius) / 24) * 24; gx < camX + viewRadius; gx += 24) ctx.fillRect(gx, camY - viewRadius, 12, viewRadius * 2);
    }
    for (const f of scenery.fields) {                                   // farmland patchwork
        if (!inView(f.x, f.y, 200)) continue;
        ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.a);
        ctx.fillStyle = f.c; ctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h);
        ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 0.8; ctx.strokeRect(-f.w / 2, -f.h / 2, f.w, f.h);
        ctx.restore();
    }
    // Water and land, then roads (casings first so junctions join up), piers and boats, then buildings and stands
    for (const f of scenery.features) {
        if (f.type !== 'water') continue;
        fillPoly(f.poly, night ? '#16304a' : '#3fb0e8');
        ctx.fillStyle = waveFill; ctx.fill();
    }
    const visible = scenery.shapes.filter(sh => inView(sh.cx, sh.cy, sh.r + 20));
    for (const sh of visible) if (!SHAPE_ABOVE.has(sh.k) && !sh.l && sh.k !== 'pier' && sh.k !== 'wheel') drawShape(sh, night);
    const lines = visible.filter(sh => sh.l && sh.k !== 'coaster' && sh.k !== 'pier');
    for (const pass of [0, 1, 2]) for (const sh of lines) if (sh.k === 'river') drawLineShape(sh, night, pass);
    for (const pass of [0, 1, 2]) for (const sh of lines) if (sh.k !== 'river') drawLineShape(sh, night, pass);
    for (const sh of visible) if (sh.k === 'pier') { if (sh.l) { drawLineShape(sh, night, 0); drawLineShape(sh, night, 1); } else drawShape(sh, night); }
    for (const f of scenery.features) if (f.type === 'pool' && inView(f.x, f.y, 60)) drawPool(ctx, f.x, f.y, f.angle, f.len, f.width, night);
    for (const b of scenery.boats) if (inView(b.x, b.y, 30)) drawBoat(ctx, b, night);
    for (const u of scenery.umbrellas) if (inView(u.x, u.y, 5)) drawUmbrella(ctx, u);
    for (const b of scenery.buildings) {                                // generated houses and city blocks
        if (!inView(b.x, b.y, 40)) continue;
        ctx.save(); ctx.translate(b.x + 1.4, b.y - 1.4); ctx.rotate(b.a);
        ctx.fillStyle = 'rgba(20,20,40,0.28)'; ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
        ctx.restore();
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a);
        ctx.fillStyle = tint(b.c, night, 0.55); ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
        ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1.1; ctx.strokeRect(-b.w / 2 + 0.7, -b.h / 2 + 0.7, b.w - 1.4, b.h - 1.4);
        ctx.strokeStyle = INK; ctx.lineWidth = 0.6; ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
        ctx.restore();
    }
    if (!scenery.real.pitLane) fillPoly(scenery.pits.lane, '#4a4a55');     // the map data draws the real one
    fillPoly(scenery.pits.wall, '#d8d8e0');
    if (!scenery.real.noAutoPits) {
        fillPoly(scenery.pits.building, '#2b2b38', '#1b1b24');
        drawStand(scenery.pits.stand, scenery.standColour, night);
    }
    for (const st of scenery.stands) drawStand(st, scenery.standColour, night);
    for (const m of scenery.real.noAutoPits ? [] : scenery.paddock) {   // team motorhomes behind the pits
        if (!inView(m.x, m.y, 60)) continue;
        ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.h);
        ctx.fillStyle = m.colour; ctx.fillRect(-6, -2.5, 12, 5);
        ctx.strokeStyle = '#1b1b24'; ctx.lineWidth = 0.5; ctx.strokeRect(-6, -2.5, 12, 5);
        ctx.restore();
    }
    {                                                                   // car park behind the main grandstand
        const cp = scenery.carPark;
        if (!scenery.real.noAutoPits && inView(cp.x, cp.y, 80)) {
            ctx.save(); ctx.translate(cp.x, cp.y); ctx.rotate(cp.h);
            ctx.fillStyle = '#6a6a78'; ctx.fillRect(-32, -18, 64, 36);
            ctx.strokeStyle = '#1b1b24'; ctx.lineWidth = 0.5; ctx.strokeRect(-32, -18, 64, 36);
            for (const [cx, cy, col] of cp.cars) { ctx.fillStyle = col; ctx.fillRect(cx - 1.5, cy - 0.8, 3, 1.6); }
            ctx.restore();
        }
    }
    for (const f of scenery.features) {
        if (f.type === 'stand') drawStand(f.poly, scenery.standColour, night);
        else if (f.type === 'building') {
            fillPoly(f.poly, f.colour, '#ffffff55');
            if (f.scallops) { ctx.strokeStyle = f.scallops; ctx.lineWidth = 1.2; ctx.setLineDash([3, 2]); ctx.stroke(); ctx.setLineDash([]); }
        }
        else if (f.type === 'stadium') { drawStand(f.polyL, scenery.standColour, night); drawStand(f.polyR, scenery.standColour, night); }
        else if (f.type === 'banking' && !f.inset) {
            fillPoly(f.poly, '#55555f', '#8a8a9a');
            ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 0.4; ctx.setLineDash([2, 6]); ctx.stroke(); ctx.setLineDash([]);
        }
    }
    for (const sh of visible) if (SHAPE_ABOVE.has(sh.k)) drawShape(sh, night, scenery.standColour);
    // Run-off areas outside corners: gravel, asphalt, or painted. Where the real gravel traps are in the map
    // data, these are tarmac and the traps show where they really are.
    const asphaltRunoff = theme.runoff === 'asphalt' || (scenery.real.gravel || 0) >= 6;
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
            fillPoly(poly, paint ? paint.colour : asphaltRunoff ? '#50505c' : '#c9b27a');
            if (!paint) { ctx.fillStyle = asphaltRunoff ? hatchFill : gravelFill; ctx.fill(); }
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
    for (const [a0, b0, side] of track.kerbs) {
        const a = (a0 % n + n) % n, b = a + (b0 - a0);
        if (!inView(x[a], y[a], 400) && !inView(x[b % n], y[b % n], 400)) continue;
        for (let ii = a; ii < b; ii++) {
            const i = ii % n, j = (i + 1) % n;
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
    if (track.guide) drawBrakingGuide(track, camX, camY, camRot, viewRadius);
    // Trees within view, batched by colour: shadows, a dark rim, the canopy tones, a highlight. Overlapping trees
    // merge into one bumpy blob with a single outline, the way a cartoon wood is drawn. Palms are drawn one by one.
    const c0x = Math.floor((camX - viewRadius) / 100), c1x = Math.floor((camX + viewRadius) / 100);
    const c0y = Math.floor((camY - viewRadius) / 100), c1y = Math.floor((camY + viewRadius) / 100);
    const vis = [], palms = [], reach2 = (viewRadius + 10) ** 2;
    for (let cx = c0x; cx <= c1x; cx++) for (let cy = c0y; cy <= c1y; cy++) {
        const list = scenery.trees.get(cx + ',' + cy);
        if (list) for (const t of list) if ((t[0] - camX) ** 2 + (t[1] - camY) ** 2 < reach2) (t[4] === 2 ? palms : vis).push(t);
    }
    if (vis.length) {
        const tones = theme.accent ? theme.tree.concat([theme.accent]) : theme.tree;
        const blob = (t, ox, oy, grow) => {
            const [tx, ty, r] = t, R = r + grow;
            if (t[4] === 1) {                                           // a pine: a spiky star
                const spin = (tx * 12.9898 + ty * 78.233) % 6.283;
                for (let k = 0; k < 14; k++) { const a = spin + k * Math.PI / 7, rr = k % 2 ? R * 0.72 : R; k ? ctx.lineTo(tx + ox + Math.cos(a) * rr, ty + oy + Math.sin(a) * rr) : ctx.moveTo(tx + ox + Math.cos(a) * rr, ty + oy + Math.sin(a) * rr); }
                ctx.closePath();
            } else { ctx.moveTo(tx + ox + R, ty + oy); ctx.arc(tx + ox, ty + oy, R, 0, Math.PI * 2); }
        };
        ctx.fillStyle = 'rgba(10,40,20,0.28)'; ctx.beginPath(); for (const t of vis) blob(t, t[2] * 0.4, -t[2] * 0.4, 0); ctx.fill();
        ctx.fillStyle = night ? '#08140c' : '#1d4a26'; ctx.beginPath(); for (const t of vis) blob(t, 0, 0, 0.5); ctx.fill();
        for (let ci = 0; ci < tones.length; ci++) {
            ctx.fillStyle = tint(tones[ci], night); ctx.beginPath();
            for (const t of vis) if (t[3] === ci) blob(t, 0, 0, 0);
            ctx.fill();
        }
        ctx.fillStyle = night ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,230,0.22)'; ctx.beginPath();
        for (const t of vis) { const r = t[2] * (t[4] === 1 ? 0.3 : 0.42), ox = t[4] === 1 ? 0 : -t[2] * 0.28; ctx.moveTo(t[0] + ox + r, t[1] - ox); ctx.arc(t[0] + ox, t[1] - ox, r, 0, Math.PI * 2); }
        ctx.fill();
    }
    if (palms.length) {                                                 // palms: fronds radiating from the trunk, batched too
        const fronds = (ox, oy, only) => {
            ctx.beginPath();
            for (const [tx, ty, r, ci] of palms) {
                if (only != null && ci % theme.tree.length !== only) continue;
                const spin = (tx * 12.9898 + ty * 78.233) % (Math.PI * 2);
                for (let k = 0; k < 7; k++) { const a = spin + k * Math.PI * 2 / 7; ctx.moveTo(tx + ox, ty + oy); ctx.lineTo(tx + ox + Math.cos(a) * r * 1.15, ty + oy + Math.sin(a) * r * 1.15); }
            }
        };
        ctx.lineCap = 'round';
        fronds(1.4, -1.4); ctx.strokeStyle = 'rgba(10,40,20,0.25)'; ctx.lineWidth = 1.9; ctx.stroke();
        fronds(0, 0); ctx.strokeStyle = night ? '#08140c' : '#1d4a26'; ctx.lineWidth = 2.3; ctx.stroke();
        for (let ci = 0; ci < theme.tree.length; ci++) { fronds(0, 0, ci); ctx.strokeStyle = tint(theme.tree[ci], night); ctx.lineWidth = 1.6; ctx.stroke(); }
        ctx.fillStyle = '#8a5a2b'; ctx.beginPath();
        for (const [tx, ty, r] of palms) { ctx.moveTo(tx + r * 0.2, ty); ctx.arc(tx, ty, r * 0.2, 0, Math.PI * 2); }
        ctx.fill();
        ctx.lineCap = 'butt';
    }
    // Rollercoasters tower over the trees
    for (const sh of visible) if (sh.k === 'coaster') drawCoaster(ctx, sh.p);
    // Names from the map data: grandstands, and landmark buildings (towers, paddock, famous places)
    for (const sh of scenery.shapes) {
        if (!sh.n || !inView(sh.cx, sh.cy, 30)) continue;
        if (sh.k === 'stand') worldText(sh.n.toUpperCase(), sh.cx, sh.cy, 2.6, 'rgba(255,255,255,0.85)', camRot, 900);
        else if (sh.k === 'building' && sh.area > 600 && LANDMARK.test(sh.n)) worldText(sh.n, sh.cx, sh.cy, 2.4, 'rgba(20,20,28,0.8)', camRot, 800);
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
            if (inView(f.x, f.y, 100)) drawWheel(ctx, f);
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

/** 300/200/100 m countdown boards before each braking zone, and (toggle with B) the brake point itself. */
function drawBrakingGuide(track, camX, camY, camRot, viewRadius) {
    const { x, y, nx, ny, wl, wr, s, curvS } = track;
    const near = i => Math.hypot(x[i] - camX, y[i] - camY) < viewRadius + 40;
    if (aids.line) {
        track.line ||= racingLine(track);
        const off = track.line, brk = track.guide.braking;
        ctx.lineWidth = 0.9; ctx.lineCap = 'round'; ctx.globalAlpha = 0.6;
        for (let i = 0; i < track.n; i += 2) {
            const j = (i + 2) % track.n;
            if (!near(i)) continue;
            ctx.strokeStyle = brk[i] ? '#ff3b30' : '#2fe07a';
            ctx.beginPath();
            ctx.moveTo(x[i] + nx[i] * off[i], y[i] + ny[i] * off[i]);
            ctx.lineTo(x[j] + nx[j] * off[j], y[j] + ny[j] * off[j]);
            ctx.stroke();
        }
        ctx.globalAlpha = 1; ctx.lineCap = 'butt';
    }
    for (const z of track.guide) {
        if (z.boards) for (const d of [300, 200, 100]) {
            const i = indexAt(track, wrapS(track, s[z.end] - d));
            if (!near(i) || Math.abs(curvS[i]) > 1 / 250) continue;          // no boards in the middle of the corner before
            const w = z.side > 0 ? wl[i] : wr[i], off = z.side * (w + 5);
            const bx = x[i] + nx[i] * off, by = y[i] + ny[i] * off, h = Math.atan2(nx[i], -ny[i]);
            ctx.save();
            ctx.translate(bx, by); ctx.rotate(h);
            ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(-3.2 + 0.6, -1.1 - 0.6, 6.4, 2.2);
            ctx.fillStyle = '#f4f4f6'; ctx.fillRect(-3.2, -1.1, 6.4, 2.2);
            ctx.strokeStyle = '#16161c'; ctx.lineWidth = 0.25; ctx.strokeRect(-3.2, -1.1, 6.4, 2.2);
            ctx.fillStyle = '#16161c';
            const bars = d / 100;
            for (let k = 0; k < bars; k++) ctx.fillRect(-0.55 * bars + k * 1.1 + 0.1, -0.8, 0.7, 1.6);
            ctx.restore();
            worldText(String(d), bx + nx[i] * z.side * 6, by + ny[i] * z.side * 6, 4, '#fff', camRot, 900);
        }
        if (!aids.brake) continue;
        const i = z.start;
        if (!near(i)) continue;
        // A red-and-white bar across the tarmac at the brake point, with the speed to scrub down to
        const ax = x[i] + nx[i] * wl[i], ay = y[i] + ny[i] * wl[i], bx = x[i] - nx[i] * wr[i], by = y[i] - ny[i] * wr[i];
        ctx.lineWidth = 1.4; ctx.globalAlpha = 0.85;
        ctx.setLineDash([1.6, 1.6]);
        ctx.strokeStyle = '#ff2a2a'; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
        ctx.strokeStyle = '#fff'; ctx.lineDashOffset = 1.6; ctx.stroke();
        ctx.setLineDash([]); ctx.lineDashOffset = 0; ctx.globalAlpha = 1;
        const j = indexAt(track, wrapS(track, s[i] + 9));
        worldText(`BRAKE ▸ ${Math.round(z.vOut * 3.6)}`, x[j], y[j], 3, 'rgba(255,255,255,0.9)', camRot, 900);
    }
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
    if (spriteReady(c.image)) ctx.drawImage(c.image, -1.2, -3.0, 2.4, 6.0);
    else drawVectorCar(ctx, c.colours);
    if (c.hitFlash > 0) { ctx.fillStyle = `rgba(255,120,60,${c.hitFlash})`; ctx.fillRect(-1.1, -2.9, 2.2, 5.8); }
    ctx.restore();
}

function render(track, now) {
    const me = state.player;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const av = Math.abs(me.v);
    // The camera looks up the road: at speed it zooms out and moves the car down the screen (or, in
    // the north-up view, leads it), so a braking zone comes into view a couple of seconds early.
    // Zoom is relative to the window height so a small window doesn't mean less road to see.
    const k = 1 - Math.exp(-5 * Math.min(0.1, (now - lastRender) / 1000));
    lastRender = now;
    const speedK = Math.min(1, av / 80);
    const zoomTarget = state.overview ? state.overview.zoom : baseZoom * clamp(H / 900, 0.55, 1.6) * (1 - 0.3 * speedK);
    zoom += (zoomTarget - zoom) * k;
    camAnchor += ((rotateCam && !state.overview ? 0.62 + 0.16 * speedK : 0.5) - camAnchor) * k;
    const [vx, vy] = carVel(me), lead = rotateCam ? 0 : Math.min(av * 0.45, 0.3 * Math.min(W, H) / zoom);
    camLead[0] += ((av > 1 ? vx / av : 0) * lead - camLead[0]) * k;
    camLead[1] += ((av > 1 ? vy / av : 0) * lead - camLead[1]) * k;
    // (state.overview: a debug camera for comparing a whole circuit with a satellite photo, north up)
    const camX = state.overview ? state.overview.x : me.x + camLead[0], camY = state.overview ? state.overview.y : me.y + camLead[1];
    const camRot = rotateCam && !state.overview ? Math.PI / 2 - me.h : 0;
    const viewRadius = Math.hypot(W / 2, Math.max(camAnchor, 1 - camAnchor) * H) / zoom;
    ctx.save();
    ctx.translate(W / 2, H * camAnchor);
    ctx.scale(1, -1);
    ctx.rotate(camRot);
    ctx.scale(zoom, zoom);
    ctx.translate(-camX, -camY);
    drawTrack(track, camX, camY, camRot, viewRadius);
    const g = lap.running ? ghostAt(lap.elapsed) : null;
    if (g) drawCar({ ...g, image: me.image, colours: me.colours, hitFlash: 0 }, 0.38);
    for (const c of state.cars) if (!c.isPlayer) drawCar(c, c.out ? 0.55 : 1);
    drawCar(me, 1);
    drawBlimpOver(track, camX, camY, viewRadius, now);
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

/** The TV blimp: a slow lap of its own, high over the circuit. */
function drawBlimpOver(track, camX, camY, viewRadius, now) {
    const b = track.bounds, cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
    const rx = Math.max(150, (b.maxX - b.minX) * 0.32), ry = Math.max(150, (b.maxY - b.minY) * 0.32);
    const t = now / 1000 * 2 * Math.PI / 260;
    const bx = cx + Math.cos(t) * rx, by = cy + Math.sin(t) * ry;
    if (Math.hypot(bx - camX, by - camY) > viewRadius + 80) return;
    drawBlimp(ctx, bx, by, Math.atan2(Math.cos(t) * ry, -Math.sin(t) * rx), ['#E8002D', '#1e1e2a'], track.scenery.theme.night);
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
    // Water from the map data (lakes, rivers' banks, the sea) under the circuit line
    g.fillStyle = 'rgba(63, 143, 201, 0.45)';
    for (const sh of (track.scenery && track.scenery.shapes) || []) {
        if ((sh.k !== 'water' && sh.k !== 'sea') || sh.l) continue;
        g.beginPath(); sh.p.forEach(([px, py], k) => { const [mx, my] = map(px, py); k ? g.lineTo(mx, my) : g.moveTo(mx, my); }); g.closePath(); g.fill();
    }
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
let towerTimer = 0, blueShown = 0;
function updateHud(track, p, now) {
    const me = state.player;
    $('hudTime').textContent = lap.running ? fmtTime(lap.elapsed) : '0:00.000';
    $('hudTime').classList.toggle('invalid', state.mode === 'timetrial' && lap.running && !lap.valid);
    $('hudSpeed').textContent = Math.round(Math.abs(me.v) * 3.6);
    $('hudLast').textContent = fmtTime(lap.last);
    $('hudBest').textContent = state.mode === 'timetrial' ? fmtTime(best && best.time) : fmtTime(me.bestLap);
    $('hudTarget').textContent = state.mode === 'timetrial' && best ? (best.car === playerSpecKey ? 'this car' : (CAR_SPECS[best.car]?.name || 'another car')) : '—';
    $('hudTow').hidden = !(me.tow > 0.08);
    if (state.mode === 'race' && !me.retired && now - (blueShown || 0) > 2600 && lapperBehind(me, state.cars, track, 90)) {
        blueShown = now;
        setStatus('🔵 Blue flag: a leader is lapping you, let them by');
    }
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
        // Five reds, one a second; then they all go out together after a hold nobody can predict
        const lit = now < state.lightsStart ? 0 : Math.min(5, 1 + Math.floor((now - state.lightsStart) / 1000));
        cd.hidden = false;
        cd.className = 'countdown lights';
        cd.innerHTML = Array.from({ length: 5 }, (_, k) => `<span class="light${k < lit ? ' on' : ''}"></span>`).join('');
    } else if (state.phase === 'running' && now - state.raceStart < 900 && state.mode === 'race') {
        cd.hidden = false; cd.className = 'countdown lights out';
        cd.innerHTML = Array.from({ length: 5 }, () => '<span class="light"></span>').join('');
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
            const gap = c.retired ? 'OUT' : k === 0 ? (c.finished ? 'WINNER' : 'LEADER') : c.finished ? '+' + ((c.finishTime - order[0].finishTime) / 1000).toFixed(3) : gapBetween(c, order[k - 1], state.track);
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
    if (e.key.toLowerCase() === 'r' && !e.repeat && state.track && state.driving && state.mode === 'timetrial') {
        placeVehicle(state.track, state.player, -15, 0);
        state.player.damage = 0;
        Object.assign(lap, { running: false, valid: false, prevS: state.player.p.s });
        setStatus('Back to the line');
    } else if (e.key.toLowerCase() === 'r' && !e.repeat && state.track && state.driving && state.mode === 'race'
        && state.phase === 'running' && !state.player.retired && !state.player.finished) {
        if (Math.abs(state.player.v) > 4) setStatus('Stop the car first to get a push back on');
        else if (!recoverVehicle(state.track, state.player, state.cars)) setStatus('Wait for a gap in the traffic…');
        else { lap.prevS = state.player.p.s; setStatus('Back on, at the edge. Watch for traffic'); }
    }
    if (e.key.toLowerCase() === 'c') rotateCam = !rotateCam;
    if (e.key.toLowerCase() === 'b' && !e.repeat && state.driving) {
        setAid('brake', !aids.brake);
        setStatus(aids.brake ? 'Brake markers on' : 'Brake markers off. Boards only');
    }
    if (e.key.toLowerCase() === 'l' && !e.repeat && state.driving) {
        setAid('line', !aids.line);
        setStatus(aids.line ? 'Racing line on' : 'Racing line off');
    }
    if (e.key === '+' || e.key === '=') baseZoom = clamp(baseZoom * 1.15, 4, 18);
    if (e.key === '-') baseZoom = clamp(baseZoom / 1.15, 4, 18);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));

// Touch controls for phones and tablets: each pad holds its key down while a finger is on it
const touchUI = $('touch');
if (touchUI && matchMedia('(pointer: coarse)').matches) {
    touchUI.hidden = false;
    document.body.classList.add('has-touch');
    touchUI.querySelectorAll('[data-key]').forEach(b => {
        const k = b.dataset.key;
        const down = e => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); keys.add(k); b.classList.add('held'); };
        const up = () => { keys.delete(k); b.classList.remove('held'); };
        b.addEventListener('pointerdown', down);
        for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, up);
    });
    touchUI.querySelector('[data-pause]')?.addEventListener('click', () => toggleMenu());
}
window.addEventListener('blur', () => keys.clear());
canvas.addEventListener('wheel', e => { if (!state.building) { baseZoom = clamp(baseZoom * (e.deltaY < 0 ? 1.1 : 0.9), 4, 18); e.preventDefault(); } }, { passive: false });

const STEER_RATE = 7;          // full lock per second from the keyboard; the same feel at 60 Hz or 144 Hz
function readInput(dt) {
    const locked = state.phase === 'countdown';
    input.throttle = !locked && (keys.has('w') || keys.has('arrowup')) ? 1 : 0;
    input.brake = !locked && (keys.has('s') || keys.has('arrowdown')) ? 1 : 0;
    const left = keys.has('a') || keys.has('arrowleft'), right = keys.has('d') || keys.has('arrowright');
    const target = left && !right ? 1 : right && !left ? -1 : 0;
    // Letting go self-centres quicker than turning in, like a real wheel springing back
    const rate = (target === 0 || Math.sign(target) !== Math.sign(input.steer) ? 1.6 : 1) * STEER_RATE * dt;
    input.steer += clamp(target - input.steer, -rate, rate);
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
        for (const [a0, b0, side] of t.kerbs) for (let ii = a0; ii < b0; ii++) {
            const i = (ii % t.n + t.n) % t.n, j = (i + 1) % t.n, w0 = side > 0 ? t.wl[i] : t.wr[i], w1 = side > 0 ? t.wl[j] : t.wr[j];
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
    try { state.index = await (await fetch('/tracks/index.json?v=2')).json(); } catch { state.index = []; }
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
    try {
        const [def, scenery] = await Promise.all([
            fetch(`/tracks/${id}.json?v=2`).then(r => r.json()),
            fetch(`/tracks/scenery/${id}.json?v=4`).then(r => r.ok ? r.json() : null).catch(() => null),
        ]);
        def.scenery = scenery;
        selectTrack(def);
    }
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
    $('menuMode').textContent = state.mode === 'race' ? 'Race vs AI' : 'Time trial';
});
$('lapsSel').addEventListener('change', e => { state.laps = +e.target.value; });
$('aiSel').addEventListener('change', e => { state.ai = e.target.value; });
state.grid = readJSON('f1hub.grid', 'back');
$('gridSel').value = state.grid;
$('gridSel').addEventListener('change', e => { state.grid = e.target.value; writeJSON('f1hub.grid', state.grid); });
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
            readInput(dt);
            const steps = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / steps;
            let p = null;
            for (let k = 0; k < steps; k++) {
                for (const c of state.cars) { c.px = c.x; c.py = c.y; c.ph = c.h; }
                for (const c of state.cars) {
                    if (c.isAI && !c.retired) { if (state.phase !== 'countdown') aiControl(c, state.track, state.cars, h, now); else c.ctrl.throttle = c.ctrl.brake = 0; }
                    const q = stepVehicle(c, state.track, h, now);
                    if (c.isPlayer) p = q;
                }
                resolveCollisions(state.cars, now);
            }
            updateTow(state.cars, state.track);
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
window.__race = { state, lap, builder, CAR_SPECS, PHYS, CORNERS, showResults, placeVehicle, buildTrack, spriteFor, get best() { return best; }, get zoom() { return zoom; } };
