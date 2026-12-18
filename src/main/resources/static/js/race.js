// Top-down racing: real F1 circuits or your own drawn tracks, time trial or a race against AI
// drivers from the 2026 grid, in a car from the Garage. Physics is a simplified single-track
// model tuned to real F1 numbers (power, drag, downforce-dependent grip, brakes).
import { REAL, rounded, longAxis, polyHash, crowdTile, carParkTile, rowsTile, orchardTile, mowTile, rippleTile, TEAM, INK,
    drawBoat, drawUmbrella, drawWheel, drawCoaster, drawDome, drawBlimp, drawPool, LANDMARKS } from './race-scenery.js?v=2';
import { createBroadcast } from './race-broadcast.js?v=38';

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
const WALL = { bounce: 0.2, friction: 0.45, dmgFrom: 4, dmgScale: 22 };   // ~95 km/h square into the wall is terminal
const BARRIER_HIT = 11, BARRIER_RED = 4;   // m/s into the wall that damages the barrier; cars in the barriers (within 30 s) for a red flag
const CONTACT = { bounce: 0.25, friction: 0.35, inertia: 2200, dmgFrom: 4, dmgScale: 40 };   // inertia: yaw, kg·m², a 798 kg 5.4 × 1.9 m box
const WIDTH_SCALE = 1.4;                   // real circuits are drawn a touch wider than life so there's room to race
// Tyres. Grip is relative to a new soft; `life` is the share of a long race (PIT.minLaps or more, when
// tyres wear) a set lasts before it falls off the cliff. Shorter races are sprints on softs.
const COMPOUNDS = {
    S: { name: 'Soft', colour: '#ff3b3b', grip: 1.0, life: 0.42 },
    M: { name: 'Medium', colour: '#ffd12e', grip: 0.988, life: 0.66 },
    H: { name: 'Hard', colour: '#f2f2f2', grip: 0.976, life: 0.95 },
};
// Pit lane: limiter speed (m/s), and how far past the pit-side white line the fast lane and the garages are (m)
const PIT = { limit: 80 / 3.6, lane: 4.6, box: 8.8, half: 2.6, taper: 85, minLaps: 8 };
const QUALI_K = 1.03;                      // AI qualifying laps vs their speed profile (a clean AI lap runs ~3% off it)

const SAMPLE_MS = 50;
const STORAGE = { tracks: 'f1hub.tracks', best: 'f1hub.best.', sprites: 'f1hub.carSprites', liveries: 'f1hub.liveries' };

// ---------- DOM ----------
const $ = id => document.getElementById(id);
const canvas = $('track'), ctx = canvas.getContext('2d');
const minimap = $('minimap'), mctx = minimap.getContext('2d');
const hud = $('hud'), menu = $('menu'), builderPanel = $('builder');
const params = new URLSearchParams(location.search);
const TOUCH = matchMedia('(pointer: coarse)').matches;      // a phone or a tablet: on-screen controls, a compact HUD
// The loading screen (race.html's inline controller): five lights for the steps, gone once the race is on screen
const loader = window.raceLoader || { up: false, step() {}, circuit() {}, show() {}, done() {}, hide() {}, fail() {} };
/** One painted frame (or a moment, in a background tab where frames don't come). */
const nextPaint = () => new Promise(r => { requestAnimationFrame(() => setTimeout(r, 0)); setTimeout(r, 100); });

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
    jeddah:      { ground: '#ebd197', trees: 0.1,  tree: ['#4fa046', '#63b552', '#3f8f40'], runoff: 'asphalt', palms: 1, night: true, desert: true, stand: '#0b8a3e', roofs: 'desert' },
    miami:       { ground: '#9fc46a', trees: 0.3,  tree: ['#4fa046', '#63b552', '#3f8f40'], runoff: 'asphalt', palms: 0.8, stand: '#00b5c8', roofs: 'latin' },
    madring:     { ground: '#d8c79a', trees: 0.25, tree: ['#6a9a48', '#7aab52', '#5b8a3f'], pines: 0.3, runoff: 'asphalt', stand: '#c60b1e', roofs: 'temperate' },
    baku:        { ground: '#e6d8b8', trees: 0.2,  tree: GREEN, runoff: 'asphalt', city: true, palms: 0.2, stand: '#00b5e2', roofs: 'riviera' },
    marinabay:   { ground: '#8fbf6a', trees: 0.5,  tree: ['#3fa648', '#55c050', '#2f9440'], runoff: 'asphalt', city: true, palms: 0.5, night: true, stand: '#ef3340', roofs: 'temperate' },
    lasvegas:    { ground: '#e3cfa0', trees: 0.08, tree: ['#4fa046', '#63b552', '#3f8f40'], runoff: 'asphalt', city: true, palms: 0.9, night: true, desert: true, stand: '#d4af37', roofs: 'desert' },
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
// Street circuits: concrete walls all the way round (Miami's are set a little further back)
for (const [id, dist] of [['jeddah', 1.5], ['baku', 1.2], ['marinabay', 1.5], ['lasvegas', 2], ['miami', 3]]) (DECOR[id] ||= {}).walls = [[0.0, 1.0, dist]];
// Baku's castle section: 7.6 m wide past the Old City walls (narrowed in tracks/baku.json), walls right on the track edge
DECOR.baku.walls.push([0.422, 0.475, 0.6]);
DECOR.baku.features = [{ type: 'label', at: 0.445, side: 'left', dist: 10, text: 'OLD CITY WALLS', wall: true }];
// Real run-off on the street circuits: [from, to, side (0 = outside of the corner), depth m, 'flat' for an open lot]. Escape roads
// carry straight on past the corner, so the zone covers the corner itself and the deep part fans out from it.
// Depths are estimates from overhead and onboard views (no public homologation drawings); positions follow the
// official turn numbers. Anything not listed keeps its wall on the kerb.
DECOR.baku.runoff = [
    [0.022, 0.040, 0, 50],   // T1: escape road straight on at the end of the start straight
    [0.080, 0.093, 0, 35],   // T2
    [0.225, 0.240, 0, 55],   // T3: long escape road, heavy braking
    [0.264, 0.277, 0, 25],   // T4
    [0.318, 0.332, 0, 12],   // T5
    [0.331, 0.341, 0, 15],   // T6
    [0.395, 0.407, 0, 12],   // T7: short run-off before the Old City
    [0.458, 0.468, 0, 15],   // T12: short escape road at the top of the Old City
    [0.598, 0.611, 0, 35],   // T15: downhill blind left
    [0.655, 0.672, 0, 25],   // T16: onto the seafront, lots of run-off
];
DECOR.montreal.runoff = [
    [0.050, 0.098, -1, 45],  // T1-T2 Senna S: asphalt escape road, rejoin after T2 behind a Tecpro row
    [0.160, 0.190, 0, 12],   // T3-T4: concrete verge (2024)
    [0.280, 0.325, 0, 20],   // T6-T7: asphalt access road straight on
    [0.455, 0.487, 0, 25],   // T8-T9: gravel paved over in 2017, now asphalt and grass
    [0.600, 0.636, 0, 40],   // T10 hairpin: big asphalt run-off
    [0.886, 0.900, 1, 50],   // T13: escape road straight on with the bollard (the Wall of Champions stays on the kerb)
];
(DECOR.madring ||= {}).walls = [[0.0, 1.0, 2]];   // very little run-off: walls on most of the lap
DECOR.madring.runoff = [
    [0.030, 0.041, 0, 30],   // T1: escape road ~200 m from the grid
    [0.231, 0.251, 0, 20],   // T5-T6 chicane: asphalt run-off, rejoin round the bollard
    [0.299, 0.316, 0, 20],   // T8: heavy braking, blind apex
    [0.555, 0.566, 0, 8],    // T13: a small run-off, then barriers
    [0.725, 0.736, 0, 15],   // T17: heavy braking
    [0.914, 0.926, 0, 10],   // T22: final corner
];
DECOR.miami.runoff = [
    [0.038, 0.057, 0, 45],   // T1: asphalt run-off straight on (cut back in 2023)
    [0.058, 0.082, 0, 12],   // T2-T3
    [0.176, 0.198, 0, 18],   // T4-T6: the fast sweeps
    [0.201, 0.213, 0, 25],   // T7
    [0.545, 0.563, 0, 55],   // T11: big escape area at the end of the long straight
    [0.866, 0.892, 0, 35],   // T17 hairpin: large asphalt run-off
];
DECOR.miami.walls.push([0.604, 0.628, 1]);   // T14-T15 chicane under the flyover: walls on the kerbs
DECOR.jeddah.runoff = [
    [0.064, 0.086, -1, 50],  // T1-T2: asphalt run-off straight on, the cut-through rejoins after T2
    [0.150, 0.170, 1, 3],    // T2-T4: walls set back for sightlines (2022)
    [0.370, 0.393, 0, 25],   // T13: the banked hairpin
    [0.884, 0.905, 0, 40],   // T27: run-off straight on, the exit widened in 2022
];
DECOR.marinabay.runoff = [
    [0.052, 0.090, -1, 50],  // T1-T3: big run-off straight on along Raffles Avenue, rejoin round the polystyrene block
    [0.161, 0.172, 0, 12],   // T5
    [0.331, 0.343, 0, 35],   // T7 Memorial: escape road straight on
    [0.375, 0.386, 0, 10],   // T8
    [0.503, 0.513, 0, 18],   // T10
    [0.587, 0.600, 0, 30],   // T13 hairpin
    [0.695, 0.706, 0, 25],   // T14 onto Esplanade Bridge
    [0.849, 0.858, 0, 25],   // T16
];
DECOR.lasvegas.runoff = [
    [0.012, 0.042, 0, 50],   // T1: big run-off on the paddock site
    [0.222, 0.232, 0, 20],   // T5: short escape area at the end of Koval Lane
    [0.228, 0.348, 1, 30, 'flat'],    // T5-T9: the track loops round the Sphere's parking lot, open tarmac on both sides
    [0.228, 0.348, -1, 30, 'flat'],
    [0.488, 0.500, 0, 40],   // T12: run-off straight on, onto the Strip
    [0.803, 0.815, 0, 80],   // T14: Las Vegas Boulevard carries straight on as the escape road
];
DECOR.monaco.runoff = [
    [0.055, 0.076, 0, 12],   // Sainte Dévote
    [0.330, 0.356, 0, 25],   // Mirabeau Haute: escape road straight on
    [0.620, 0.660, -1, 22],  // Nouvelle Chicane: the escape road out of the tunnel (rejoin through the bollards)
    [0.866, 0.891, 0, 7],    // La Rascasse: a small apron
];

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
    // Curvature for speeds: the smoothed one hides a quick flick (a chicane's left and right cancel out),
    // so speeds go by the tighter of it and a lightly smoothed one (±6 m)
    const curvP = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        let sum = 0;
        for (let k = -2; k <= 2; k++) sum += curv[(i + k + n) % n];
        curvP[i] = Math.max(Math.abs(curvS[i]), 0.8 * Math.abs(sum / 5));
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
    const track = { id: def.id, name: def.name, country: def.country, custom: !!def.custom, n, x, y, wr, wl, nx, ny, s, seg, curv, curvS, curvP, L,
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
    // Real run-off and escape roads on street circuits: [from, to, side, depth]. side 1 left, -1 right,
    // 0 the outside of whichever corner is there. The barrier is pushed back (Tecpro) and the taper in
    // clipBarriers eases it in and out; buildScenery paints the tarmac between the kerb and the barrier.
    track.runoffZones = [];
    const want = track.runoffWant = [new Float64Array(n), new Float64Array(n)];   // [left, right]
    for (const [f0, f1, side, depth, flat] of decor.runoff || []) {
        const i0 = fracIndex(track, f0), i1 = fracIndex(track, f1), steps = ((i1 - i0) % n + n) % n;
        let sd = side;
        if (!sd) {
            const mid = (i0 + Math.floor(steps / 2)) % n;
            const c = track.corners.reduce((b, c) => { const d = Math.min(...[c.a, c.b, (c.a + c.b) >> 1].map(j => { const q = Math.abs(j - mid); return Math.min(q, n - q); })); return !b || d < b.d ? { c, d } : b; }, null);
            sd = c ? -c.c.dir : 1;
        }
        for (let k = 0, i = i0; k <= steps; k++, i = (i + 1) % n) {
            // deepest a third of the way in, where a late braker goes straight on, then fading towards the exit
            // ('flat': an open lot, full depth all along with short ramps at the ends)
            const t = k / Math.max(1, steps), d = Math.max(2, depth * (flat ? Math.min(1, t / 0.08, (1 - t) / 0.08) : t < 0.35 ? Math.sin(t / 0.35 * Math.PI / 2) : 1 - 0.7 * (t - 0.35) / 0.65));
            if (sd > 0) barL[i] = Math.max(barL[i], wl[i] + d); else barR[i] = Math.max(barR[i], wr[i] + d);
            want[sd > 0 ? 0 : 1][i] = Math.max(want[sd > 0 ? 0 : 1][i], (sd > 0 ? wl[i] : wr[i]) + d);
            kind[i] = 1;
        }
        track.runoffZones.push({ a: i0, b: i0 + steps, side: sd });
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
    for (const [bar, side, w, want] of [[barL, 1, wl, track.runoffWant?.[0]], [barR, -1, wr, track.runoffWant?.[1]]]) {
        // Normally a wall is at least 1.2 m off the white line; where two roads are drawn touching
        // (Monaco's Fairmont hairpin) it sits on the line halfway between their centrelines instead.
        const floor = new Float64Array(n);
        for (let i = 0; i < n; i++) {
            floor[i] = w[i] + 1.2;
            if (nearBridge(i)) continue;
            let clear = true;
            for (let r = w[i] + 1; r <= bar[i] + 1; r += 1) {
                const j = onOtherRoad(x[i] + side * nx[i] * r, y[i] + side * ny[i] * r, i);
                if (j >= 0) {
                    floor[i] = Math.min(floor[i], Math.hypot(x[i] - x[j], y[i] - y[j]) / 2);
                    bar[i] = Math.min(bar[i], Math.max(floor[i], (w[i] + r) / 2));
                    clear = false;
                    break;
                }
            }
            // a real escape road keeps its full depth, even round a tight corner where the taper would squash it
            if (clear && want && want[i]) floor[i] = Math.max(floor[i], want[i]);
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
        return inRunoff(px, py) ? Math.min(best, 0) : best;
    };
    // Inside a run-off area or escape road (decor.runoff): counts as track, so no trees or houses on it
    function inRunoff(px, py) {
        const [wantL, wantR] = track.runoffWant || [];
        if (!wantL) return false;
        const cx = Math.floor(px / CELL), cy = Math.floor(py / CELL);
        for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const i of hash.get(key(cx + a, cy + b)) || []) {
            if (!wantL[i] && !wantR[i]) continue;
            const left = (px - x[i]) * nx[i] + (py - y[i]) * ny[i] > 0;
            if (left !== !!wantL[i]) continue;
            if (Math.hypot(x[i] - px, y[i] - py) < (left ? track.barL[i] : track.barR[i]) + 2) return true;
        }
        return false;
    }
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
        if (inRunoff(px, py)) return;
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
    // the real run-off areas and escape roads from decor.runoff (buildBarriers), as tarmac out to the barrier
    for (const z of track.runoffZones || []) runoffs.push({ a: z.a - 6, b: z.b + 10, side: z.side, painted: false, zone: true });
    // Pit complex along the start straight with a grandstand opposite, the grid boxes, the paddock behind the pits
    // Pit side: from the real pit lane in the map data when there is one, else the circuit's decor setting
    const pitSide = real.pitSide ? (real.pitSide > 0 ? 'left' : 'right') : decor.pitSide || 'in';
    const standSide = { in: 'out', out: 'in', left: 'right', right: 'left' }[pitSide];
    // The pit lane cars actually use (makePitLane); the pit wall is the barrier between it and the track
    const pitLane = track.pitLane = makePitLane(track, sideSign(pitSide));
    {
        const bar = pitLane.side > 0 ? track.barL : track.barR, w = pitLane.side > 0 ? wl : wr, a = pitLane.taper * 0.8, b = pitLane.T - a;
        for (let r = 0; r <= pitLane.T; r += 1.5) {
            const i = indexAt(track, wrapS(track, pitLane.sEntry + r));
            bar[i] = Math.min(bar[i], w[i] + 1.3 + 0.5 * Math.max(0, a - r, r - b));
            if (r >= a && r <= b) track.barKind[i] = 2;
        }
    }
    const pits = { lane: pitLane.poly, building: band(-300 / L, 110 / L, pitSide, 14, 32), stand: band(-260 / L, 60 / L, standSide, 6, 24), side: sideSign(pitSide) };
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
    const a = PHYS.g * (PHYS.latBase + PHYS.latAero * v * v) * spec.grip * (1 - 0.25 * damage);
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
    if (amount > 0.2 && c.canRetire) state.incidents.push({ t: now, kind: 'hit' });   // race control is watching
    if (c.damage >= 1 && c.canRetire && !c.retired) {
        c.retired = true; c.retireTime = now; c.pullSide = Math.sign(c.p ? c.p.lat : 0) || 1;
        c.wreck = true; c.clearAt = clearAt();                     // a crash: the car stays where it ends up
        state.incidents.push({ t: now, kind: 'retire' });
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

/** When the marshals will have a car cleared away: the leader a little way on from now (more in a longer race). */
function clearAt() {
    const lead = state.order && state.order.find(o => !o.retired);
    // (~5% of the race distance, between 0.3 and 1.5 laps: a 10-lap race isn't a quarter under the safety car)
    return (lead ? lead.progress || 0 : 0) + clamp(0.05 * (state.laps || 10), 0.3, 1.5) * state.track.L;
}

/**
 * A retired car. One that's crashed is a wreck: it slides to a stop wherever it ends up, and stays there (and
 * stays solid while it's on the road) until the marshals clear it. A mechanical failure slows down, pulls off
 * the racing line and parks, then stops counting for contact.
 */
function retiredControl(c, track, now) {
    const p = c.p, av = Math.abs(c.v);
    if (c.wreck) {
        c.ctrl.throttle = 0; c.ctrl.brake = 1; c.ctrl.steer = 0;
        const edge = p.lat >= 0 ? p.wl : p.wr;
        if (!c.out && av < 1 && Math.abs(p.lat) > edge + 1.5) c.out = true;      // off the road: out of the way
        // Still on the road after a few seconds: the marshals push it off to the nearer side (it stays there, in
        // view, till it's cleared), so one wreck doesn't block the circuit
        if (!c.out && av < 2 && now - c.retireTime > 8000) {
            const side = Math.sign(p.lat) || c.pullSide || 1, step = 2.5 * (1 / 60);
            c.x += side * p.nx * step; c.y += side * p.ny * step;
        }
        return;
    }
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
    c.laps = c.gridLaps = -1;
    c.finished = false; c.finishTime = null;
}

/** Grip left in a car's tyres: the compound, less a little as they wear and a lot once they're past it. */
function tyreGrip(c) {
    if (!c.tyre) return 1;
    const w = c.wear || 0;
    return COMPOUNDS[c.tyre].grip * Math.max(0.6, 1 - 0.04 * w - (w > 0.7 ? 0.5 * Math.pow(w - 0.7, 1.6) : 0));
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
            // How bad: the speed into the wall, plus (once it's properly touching) a share of the speed along it,
            // so grazing it at 300 km/h rips a corner off
            // (in proportion to how hard it's pressed into the wall: kissing the barrier at Monaco costs a little, a
            // real slide along it at speed takes a corner off)
            // Going in sideways or backwards (sliding, spinning: pointing one way, going another) it's the suspension, the
            // sidepod, the gearbox and the rear wing that take it, the fragile bits, and it counts for a lot more. A car
            // driving along and brushing the wall is parallel to it but going where it points: no extra
            const sp = Math.hypot(vx, vy), going = sp > 1 ? (Math.cos(c.h) * vx + Math.sin(c.h) * vy) / sp : 1;   // 1 straight on, 0 sideways, -1 backwards
            const sev = (vn + 0.25 * Math.abs(vt) * clamp((vn - 1.5) / 3, 0, 1)) * (1 + 0.55 * clamp(0.9 - going, 0, 1));
            if (sev > 2) { c.lastWallKmh = Math.round(Math.hypot(vn, vt) * 3.6); c.lastWallSev = Math.round(sev * 3.6); }   // (for checking a crash afterwards)
            if (sev > WALL.dmgFrom && now - c.lastHit > 250) {
                c.lastHit = now;
                hurt(c, (sev - WALL.dmgFrom) / WALL.dmgScale, now);
                // A proper hit (~40 km/h or more straight into it) bends the barrier: race control counts these
                if (vn > BARRIER_HIT && c.canRetire && !c.isSC && !c.spectator)
                    state.incidents.push({ t: now, kind: 'barrier', car: c, where: nearCorner(track, p.i) });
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
        const aPower = spec.powerW * (1 - 0.3 * dmg) * (c.boost ? 1.08 : 1) / (PHYS.mass * Math.max(6, av));
        aEng = ctrl.throttle * Math.min(PHYS.tractionG * PHYS.g * gripK * (c.warm || 1), aPower);
    }
    if (ctrl.brake > 0) {
        if (v > 0.8) aBrk = -(PHYS.brakeLow + (PHYS.brakeHigh - PHYS.brakeLow) * Math.min(1, av / 75)) * spec.brake * ctrl.brake * gripK;
        else aEng = -3 * ctrl.brake;
    }
    const aDrag = -Math.sign(v) * (0.5 * PHYS.rho * spec.cdA * (1 - (c.tow || 0)) * v * v / PHYS.mass + PHYS.rolling * surf.rolling + surf.drag * v * v);
    let aLong = aEng + aBrk + aDrag;

    // Race starts on tyres a bit off temperature: ~4% less grip, back to full over the first lap.
    // Then the compound and how worn it is.
    c.tyreK = tyreGrip(c);
    const warm = (c.canRetire ? clamp(0.96 + 0.04 * Math.max(0, c.laps + p.s / track.L), 0.96, 1) : 1) * c.tyreK;
    c.warm = warm;
    const latMax = Math.min(aLatMax(av, spec, true, dmg) * warm, PHYS.g * surf.latCap);
    // A damaged front end (the wing, the steering) doesn't bite: the same lock turns the car less. Understeer
    const delta = ctrl.steer * steerLock(av, latMax) * (1 - 0.35 * dmg);
    let yaw = v / PHYS.wheelbase * Math.tan(delta);
    const longDemand = Math.abs(aBrk) + Math.max(0, aEng);
    const latAvail = latMax * Math.sqrt(Math.max(0.2, 1 - Math.pow(longDemand / (PHYS.tractionG * PHYS.g * 1.6), 2)));
    // Slip angle: how far the car points away from where it's actually going. Past ~25° the tyres
    // are gone and the driver is a passenger — the car keeps rotating and sliding until it slows.
    const beta = av > 3 ? Math.atan2(c.vLat, av) : 0;
    if (!c.spinning && av > 12 && (Math.abs(beta) > 0.45 || Math.abs(c.w) > 1.3)) {
        c.spinning = true;
        c.spunAt = now;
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
    // Tyre wear: distance, and more of it sliding or spinning
    if (c.tyre && state.tyreWear) c.wear += Math.abs(c.v) * dt / (COMPOUNDS[c.tyre].life * state.laps * track.L) * (1 + 1.5 * Math.min(1, c.slip) + (c.spinning ? 2 : 0));
    countLaps(c, track, p, now);
    if (c.hitFlash > 0) c.hitFlash -= dt;
    return p;
}

/** Lap counting from start-line crossings, race progress, and checkpoint times for the gaps. */
function countLaps(c, track, p, now) {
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
        if (!c.p || c.out || c.pit || !c.onTrack || c.v < TOW.minSpeed) continue;
        for (const o of cars) {
            if (o === c || !o.p || o.out || o.pit) continue;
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
        if (a.out || b.out || a.pit || b.pit) continue;              // parked wrecks and the pit lane are off the racing surface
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
        if (fresh && broadcast) fenced(() => broadcast.contact(a, b, -rel, now));
        a.lastTouch = b.lastTouch = now;
        // The stewards look at any proper hit the player makes: who was driving into whom along the contact
        // (everyone's, the AI's included: whoever was driving into whom along the contact)
        if (fresh && -rel > 6 && state.mode === 'race' && state.phase === 'running' && !a.isSC && !b.isSC && !a.spectator && !b.spectator) {
            const [avx2, avy2] = carVel(a), [bvx2, bvy2] = carVel(b);
            const intoB = avx2 * nx + avy2 * ny, intoA = -(bvx2 * nx + bvy2 * ny);     // (nx, ny) points from a to b
            const by = intoB > intoA + 2 ? a : intoA > intoB + 2 ? b : null, o = by === a ? b : a;
            if (by && !by.spinning) (state.contacts ||= []).push({ by, o, t: now, rel: -rel, dmg0: o.damage });
        }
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
        a.w -= clamp((rax * Jy - ray * Jx) / I * sideOn(a) * 0.8, -2.2, 2.2);
        b.w += clamp((rbx * Jy - rby * Jx) / I * sideOn(b) * 0.8, -2.2, 2.2);
        if (fresh) {
            // F1 cars are fragile: a proper hit breaks a wing, a big one (~60 km/h closing and up) finishes both
            const d = (-rel - CONTACT.dmgFrom) / 30 + Math.max(0, -rel - 12) / 8;
            a.lastHitRel = b.lastHitRel = -rel;                               // (for checking a crash afterwards)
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
        const R = 1 / Math.max(track.curvP[i], 1e-4);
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
    const { n, seg, curvS, curvP } = track, v = new Float64Array(n);
    const drag = u => 0.5 * PHYS.rho * spec.cdA * u * u / PHYS.mass;
    const dec = u => (PHYS.brakeLow + (PHYS.brakeHigh - PHYS.brakeLow) * Math.min(1, u / 75)) * spec.brake * 0.85 + drag(u);
    const acc = u => Math.min(PHYS.tractionG * PHYS.g, spec.powerW / (PHYS.mass * Math.max(6, u))) - drag(u) - PHYS.rolling;
    for (let i = 0; i < n; i++) {
        const R = 1 / Math.max(curvP[i], 1e-4);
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
    const flat = c.profile[i] > 0.97 * c.vMax;
    return (c.tow > 0 && flat ? 1 + 0.35 * c.tow : 1) * (c.boost && flat ? 1.025 : 1);
}

/**
 * Overtake mode (the 2026 rules' extra electric deployment): within a second of the car ahead as you
 * start a straight, you get more power down that straight. Checked once per straight, from lap 2.
 */
function updateBoost(c, track) {
    if (c.spectator) return;
    if (!track.flatRun) {                                          // metres of near-straight road from each point
        const { n, seg, curvP } = track, run = new Float64Array(n);
        for (let k = 2 * n - 1; k >= 0; k--) { const i = k % n; run[i] = curvP[i] < 1 / 900 ? (k + 1 < 2 * n ? run[(i + 1) % n] : 0) + seg[i] : 0; }
        track.flatRun = run;
    }
    if (!c.p) return;
    const flat = track.flatRun[c.p.i] > 0;
    if (flat && !c.onFlat) {
        c.boost = false;
        if (track.flatRun[c.p.i] > 250 && c.laps >= 1 && !state.sc && !state.red && !c.pit && !c.retired) {
            const o = state.order[state.order.indexOf(c) - 1];
            const t = c.cpTimes.get(c.cpLast), to = o && o.cpTimes.get(c.cpLast);
            c.boost = !!o && !o.pit && !o.retired && t != null && to != null && t - to < 1000;
            if (c.boost && c.isPlayer) setStatus('⚡ Overtake mode! Within a second: extra power down this straight');
        }
    }
    if (!flat) c.boost = false;
    c.onFlat = flat;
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
        // Everyone's a racer; some are menaces. Pace comes in waves (pushing, then saving the tyres), so they keep catching each other.
        aggression: 0.75 + 0.25 * rnd(), consistency: 0.55 + 0.45 * rnd(),
        wavePeriod: 35 + 50 * rnd(), wavePhase: rnd() * 2 * Math.PI,
        // Reaction 0.2-0.3 s like the real grid (the odd one asleep); launch mostly clean, sometimes wheelspin
        react: live() < 0.06 ? 0.35 + 0.15 * live() : 0.2 + 0.1 * live(),
        launch: live() < 0.12 ? 0.7 : 0.92 + 0.08 * live(),
        // Off the line everyone picks a lane for the run to turn 1 instead of queueing on the racing line
        // (on your own side of the grid, so nobody swaps sides straight across someone's nose)
        // (a drift, not a dash for the walls: most stay near their grid column, nobody goes within 3.5 m of the edge)
        lane: gridSide * Math.min((0.1 + 0.35 * live()) * w, Math.max(2.8, w - 3.5)), gridLat: gridSide * 2.8,
        defended: -1, attackCorner: -1, mistake: null, mistakes: 0,
        // racecraft: frustration stuck behind someone, the corner a dive-bomb was weighed up for, a switchback in progress,
        // and a grudge after being passed by the player
        stuckT: 0, diveCorner: -1, switchCorner: -1, switchFrom: null, switchExit: false, revengeUntil: 0, youAhead: null,
        // mood: anger builds every time they're passed (faster if it keeps happening) and cools over a minute or so;
        // rage: when the red mist last sent them up the inside
        anger: 0, mood: 0, pos: 0, lastPos: 0, startPos: 0, passedAt: [], rage: 0, rageCorner: -1,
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
    const sinceGo = (now - state.goAt) / 1000;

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
    // Passed by the player? That one gets a grudge: for a while, a harder racer against everyone (them included)
    const you = state.player;
    if (you && you !== c && you.p && state.mode === 'race' && !you.pit && !c.pit) {
        const youAhead = (you.progress || 0) > (c.progress || 0);
        if (brain.youAhead === false && youAhead && you.progress - c.progress < 30) brain.revengeUntil = now + 45000;
        brain.youAhead = youAhead;
    }

    // Chaos: the first lap is a scramble, the second still lively, then it settles into a race
    const lapsDone = c.laps + p.s / track.L;
    const chaos = clamp(1 - Math.max(0, lapsDone) / 2, 0.15, 1);
    // ...and nobody settles for second on the last lap
    const lastLaps = state.mode === 'race' && state.laps - (c.laps + p.s / track.L) < 1.5;
    // Mood. Passed on track: angrier, more so if it keeps happening. Way down on where they started: fuming.
    // Leading: happy, content, a calmer drive. (A pit stop's places don't count: the count restarts after it.)
    if (state.mode === 'race' && state.phase === 'running' && !c.finished) {
        const pos = state.order.indexOf(c) + 1;
        if (c.pit || pos < 1) brain.lastPos = 0;
        else {
            brain.startPos ||= pos;
            if (brain.lastPos && pos > brain.lastPos) {
                brain.passedAt = brain.passedAt.filter(t => now - t < 30000);
                brain.passedAt.push(now);
                brain.anger = Math.min(1.6, brain.anger + Math.min(2, pos - brain.lastPos) * (0.1 + 0.09 * (brain.passedAt.length - 1)));
            } else if (brain.lastPos && pos < brain.lastPos) brain.anger = Math.max(0, brain.anger - 0.08);
            brain.lastPos = brain.pos = pos;
        }
    }
    brain.anger = Math.max(0, brain.anger - 0.022 * dt);
    const fume = clamp((brain.pos - brain.startPos - 4) / 6, 0, 1);
    const mood = brain.mood = brain.pos === 1 ? -0.5 : Math.min(1.6, brain.anger + 0.7 * fume);
    const aggr = clamp(brain.aggression + 0.1 * chaos + (now < brain.revengeUntil ? 0.2 : 0) + (lastLaps ? 0.25 : 0)
        + 0.35 * Math.max(0, mood) - (mood < 0 ? 0.25 : 0), 0, 1.2);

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
    const opening = c.laps === c.gridLaps || (c.laps === c.gridLaps + 1 && p.s < firstCorner);
    const hold = opening ? (sinceGo < 2.5 ? brain.gridLat : brain.lane) : c.lineOffset;
    let offset = lerp(hold, myLine, setup), vCap = Infinity, speedK = 1;

    // Traffic: the car directly ahead (looking as far as it takes to stop) and anyone close behind
    const scan = Math.max(40, av * av / (2 * AI_BRAKE) + 30);
    let blocker = null, chaser = null, carLeft = false, carRight = false, beside = null;
    for (const o of cars) {
        if (o === c || !o.p || o.out || o.pit) continue;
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
        // (under the safety car it's single file: whoever's next up the road, whatever lane they're in)
        const inLane = state.sc || Math.abs(dLat) < 3.4 || Math.abs(o.p.lat - c.lineOffset) < 3.4;
        if (ds > 0 && ds <= scan && inLane && (!blocker || ds < blocker.ds)) blocker = { o, ds, dLat };
        if (ds < 0 && ds > -14 && Math.abs(dLat) < 4.5 && o.v > c.v - 2 && (!chaser || ds > chaser.ds)) chaser = { o, ds, dLat };
    }
    // Lap 1 is elbows out: everyone runs nose to tail (but not into the back of each other). ds is centre to
    // centre and a car is 5.4 m long, so the gap starts at 6.2 m, plus a little more the faster we're going
    const follow = 6.2 + (1 + 4 * Math.max(0, 1 - aggr)) * (1 - 0.35 * chaos) + 0.02 * av + brain.wary * 3;
    const moving = brain.moveSide !== 0 && now < brain.moveUntil;
    if (!moving) { brain.moveSide = 0; brain.moveKind = ''; }
    const commit = (side, ms, kind) => { brain.moveSide = side; brain.moveUntil = now + ms; brain.moveKind = kind; };

    if (blocker) {
        const { o, ds, dLat } = blocker;
        // A wreck, a spinner or a car crawling along: get round it whatever lap or corner this is
        // (under the safety car the whole queue is slow: only a stopped car counts)
        // (slow for where it is and next to us: a car braking for a hairpin, or queueing, isn't a hazard)
        const hazard = o.spinning || o.retired || (state.sc ? o.v < 3 : o.v < Math.max(8, 0.5 * Math.min(av, c.profile[o.p.i])));
        if (hazard && brain.moveKind !== 'dodge') {
            const roomL = p.wl - o.p.lat, roomR = p.wr + o.p.lat;
            commit(roomL > roomR ? 1 : -1, 2500, 'dodge');
        } else if (!moving && ci < 0 && brain.patience <= 0 && sinceGo > 5 && ds < 40 && !hazard && !state.sc && !state.vsc && !state.red) {
            // Racecraft. Stuck behind someone who looks slower? Frustration builds, and with it the risks taken.
            const myPace = c.profile[iAhead] * towBoost(c, iAhead);
            const quicker = o.v < myPace * (0.995 - 0.02 * aggr);
            // Only worth a go if we're actually closing on them (or tucked right up in the tow)
            const closing = c.v > o.v + 0.5 || (c.tow > 0.15 && ds < 15);
            if (ds < 25 && (quicker || c.tow > 0.1)) brain.stuckT += dt;
            const keen = clamp(aggr + brain.stuckT / 12, 0, 1.6);
            const roomL = p.wl - o.p.lat, roomR = p.wr + o.p.lat;
            const insideOpen = ahead && (ahead.dir > 0 ? roomL : roomR) > 3.2;
            const bigStop = ahead && c.profile[indexAt(track, wrapS(track, p.s + ahead.d + 10))] < 0.62 * c.v;
            if (mood > 1 && ahead && brain.rageCorner !== ahead.k && ds < 45 && ahead.d < 170 && ahead.d > 25) {
                // Red mist: fuming, and going for it from miles back, up the inside whether the door's open or
                // not, or round the outside. Braking ridiculously late. Then they've let it out
                brain.rageCorner = ahead.k;
                if (Math.random() < 0.55) {
                    commit(insideOpen || Math.random() < 0.65 ? ahead.dir : -ahead.dir, ahead.d / Math.max(av, 10) * 1000 + 2200, 'dive');
                    brain.target = o; brain.attackCorner = ahead.k; brain.rage = now;
                    brain.anger = Math.max(0, brain.anger - 0.45);
                }
            } else if (ahead && brain.diveCorner !== ahead.k && ds < 26 && ahead.d < 120 && insideOpen && bigStop && c.v > o.v - 1) {
                // Dive-bomb: late, up the inside of a big stop, if they've left the door open. Weighed up once a corner.
                brain.diveCorner = ahead.k;
                if (Math.random() < 0.2 + 0.5 * keen) {
                    commit(ahead.dir, ahead.d / Math.max(av, 10) * 1000 + 1800, 'dive');
                    brain.target = o; brain.attackCorner = ahead.k;
                }
            } else if (closing && (quicker || c.tow > 0.1 || c.boost || keen > 0.9) && ds < 26 && ahead && ahead.d < 140 + 1.6 * av && ahead.d > 70 + 0.6 * av) {
                // The classic: sit in the tow, pull out late, and outbrake them. Inside covered? Round the
                // outside if you're brave enough; otherwise wait for a better go.
                const side = insideOpen ? ahead.dir : Math.random() < 0.2 + 0.4 * keen ? -ahead.dir : 0;
                if (side) { commit(side, ahead.d / Math.max(av, 10) * 1000 + 1500, 'attack'); brain.target = o; brain.attackCorner = ahead.k; }
                brain.patience = side ? 2.5 : 1.5;
            } else if (closing && ds < 18 && Math.random() < 0.15 * (0.3 + keen) * dt) {
                // ...and now and then, just a go
                commit(roomL > roomR ? 1 : -1, 3500, 'attack');
                brain.target = o; brain.attackCorner = ahead ? ahead.k : -1; brain.patience = 4;
            }
        }
        // Truly alongside only if we stay clear of them where we are heading too
        const alongside = !state.sc && Math.abs(dLat) > 2.3 && Math.abs(o.p.lat - c.lineOffset) > 2.3;
        // A car going as fast as we would at that spot will carry on doing so: just don't get closer
        // than `follow`. One that's off the pace (wrecked, spun, crawling) gets braked for from far
        // enough back to stop behind it, even if it's stopped.
        // Safe gap, always: fast enough only that we could still stop behind them if they stood on the
        // brakes this instant (we plan on a little less braking than they might use). At 300 km/h that's
        // about 30 m, in a slow corner just a few, and for a stopped car it means stopping in time.
        if (!alongside && !c.onTrack && !o.onTrack && o.v < 4) vCap = Math.min(vCap, 6);   // in the run-off: creep round them
        else if (!alongside) {
            const ov = Math.max(0, o.v), room = ds - follow;
            // (the braver they are, the harder they trust their own brakes to be: right up behind into the braking zone)
            const dec = ov < 2 ? 12 : SAFE.mine * (1 + 0.25 * Math.min(1, aggr));   // a stopped car: no downforce to brake with at walking pace
            // A car braking for a corner only slows to the corner's speed (less a margin), not to a stop, so
            // there's no need to hang back as if it might; one that's in trouble might stop dead.
            let vFloor = 0;
            if (!o.spinning && o.onTrack && !o.retired && ov > 8) {
                vFloor = ov;
                for (let d = 0; d <= 150; d += 15) vFloor = Math.min(vFloor, c.profile[indexAt(track, wrapS(track, o.p.s + d))]);
                vFloor *= 0.85;
            }
            vCap = Math.min(vCap, room > 0 ? Math.sqrt(vFloor * vFloor + dec * (2 * room + (ov * ov - vFloor * vFloor) / SAFE.theirs)) : Math.max(0, ov - 2));
        }
        if (brain.moveSide && !alongside && ds < 5) vCap = Math.min(vCap, o.v - 1);   // don't punt them before you're past
        // A stalled or crashed car right in front: you can't steer round it standing still, so creep
        // past once the lane we're steering into clears it
        // (with room to spare, a couple of metres clear and more, at a proper speed: ~45 km/h past a wreck under the safety car)
        if (o.v < 2 && Math.abs(o.p.lat - c.lineOffset) > 2.3) vCap = Math.max(vCap, Math.abs(dLat) > 3.4 ? clamp((Math.abs(dLat) - 2.4) * 6, 4, 12.5) : clamp((Math.abs(dLat) - 0.6) * 2.2, 0.8, 4));
    }
    if (!blocker || blocker.ds > 30) brain.stuckT = Math.max(0, brain.stuckT - 2 * dt);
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
    if (fairToDefend && !brain.moveSide && ci < 0 && ahead && ahead.d < 260 && brain.defended !== ahead.k && !state.sc && !state.vsc) {
        brain.defended = ahead.k;
        if (Math.random() < 0.5 + 0.5 * aggr + (chaser.o.isPlayer ? 0.15 : 0)) commit(ahead.dir, Math.min(4000, ahead.d / Math.max(av, 10) * 1000 + 600), 'defend');
    }
    // A move that isn't on gets called off: not alongside by the time we're turning in? Back out, tuck in behind
    // (a dive-bomb is committed: it only gets called off if they're still well ahead at the last moment)
    if ((brain.moveKind === 'attack' || brain.moveKind === 'dive') && brain.target) {
        const o = brain.target, dive = brain.moveKind === 'dive';
        let dT = o.p ? o.p.s - p.s : 0;
        if (dT < -track.L / 2) dT += track.L; else if (dT > track.L / 2) dT -= track.L;
        if (o.out || o.retired || dT < -8) { brain.target = null; brain.stuckT = 0; }   // done: we're past
        else if (!dive && dT > 3 && c.v < o.v - 1.5 && (brain.losing = (brain.losing || 0) + dt) > 1) {   // falling back: no point
            brain.moveSide = 0; brain.moveKind = ''; brain.target = null; brain.losing = 0;
            brain.patience = 1.5;
        }
        else if (ahead && ahead.d < (dive ? 35 : 70) && dT > (dive ? 5 : 2.5)) {
            brain.moveSide = 0; brain.moveKind = ''; brain.target = null;
            brain.patience = 2 + 2 * (1 - aggr);
        }
    }
    // Switchback: someone's come up the inside. Don't fight it on the way in: go wide, brake a touch early,
    // cut back to the inside past the apex for the better run out, then have a go back down the straight.
    const turnDir = ci >= 0 ? track.corners[ci].dir : ahead && ahead.d < 90 ? ahead.dir : 0;
    if (beside && turnDir && Math.sign(beside.dLat) === turnDir && beside.ds > -2 && !brain.moveSide && !state.sc
        && (beside.o.isPlayer || (beside.o.brain && beside.o.brain.target === c))) {
        const k = ci >= 0 ? ci : ahead ? ahead.k : -1;
        if (k >= 0 && brain.switchCorner !== k) {
            brain.switchCorner = k;
            if (Math.random() < 0.45 + 0.4 * aggr) { brain.switchFrom = beside.o; brain.switchExit = false; commit(-turnDir, 6000, 'switch'); }
        }
    }
    if (brain.moveKind === 'switch') {
        const cn = track.corners[brain.switchCorner], n = track.n;
        const span = (cn.b - cn.a + n) % n || 1, into = (p.i - cn.a + n) % n;
        if (ci === brain.switchCorner && into <= span && into > span * 0.45) { brain.moveSide = cn.dir; brain.switchExit = true; }
        if (ci !== brain.switchCorner && brain.switchExit) {
            brain.moveSide = 0; brain.moveKind = ''; brain.switchExit = false;
            brain.target = brain.switchFrom; brain.patience = 0; brain.stuckT += 8;      // right, now go for them
        } else if (!brain.switchExit) speedK *= 0.97;
    }
    if (brain.moveSide) {
        offset = brain.moveSide * Math.min(p.wl, p.wr) * 0.62;
        // Attacking: aim for a car's width and a bit beside them, not a fixed lane they might be in already
        const tg = brain.target;
        if ((brain.moveKind === 'attack' || brain.moveKind === 'dive') && tg && tg.p && !tg.out) {
            const lim = (brain.moveSide > 0 ? p.wl : p.wr) - 1.2;
            offset = brain.moveSide * Math.min(lim, Math.max(brain.moveSide * tg.p.lat + 3.6, Math.abs(offset)));
        }
    }
    // Giving room: someone's level or ahead on the inside of the corner coming up. Don't turn in on
    // them; lift a little and let them have it (the side check below keeps our line clear of them).
    const cornerDir = ci >= 0 ? track.corners[ci].dir : ahead && ahead.d < 90 ? ahead.dir : 0;
    if (beside && cornerDir && Math.sign(beside.dLat) === cornerDir && beside.ds > -1.5) speedK *= 0.95;
    // Squeezed off our line into a corner (someone alongside): the speed for our line won't make it,
    // so brake earlier and harder, up to ~20% slower when right on the wrong edge.
    c.vMax ??= Math.max(...c.profile);
    const iBrake = indexAt(track, wrapS(track, p.s + 4 + av * 0.15));
    if (setup > 0.3 && c.onTrack && c.profile[iBrake] < 0.97 * c.vMax) speedK *= 1 - 0.12 * setup * clamp(Math.abs(p.lat - myLine) / Math.max(3, edge), 0, 1);
    // Attacking into a braking zone: brake a touch later than usual. Sometimes it works.
    if (brain.moveKind === 'attack' && ahead && ahead.k === brain.attackCorner) speedK *= 1 + 0.05 * aggr;
    if (state.mode === 'race' && sinceGo > 20) speedK *= 1 + 0.007 * Math.sin(now / 1000 * 2 * Math.PI / brain.wavePeriod + brain.wavePhase);
    // A dive-bomb brakes a lot later, and keeps it in all the way to the apex. Sometimes too late.
    if (brain.moveKind === 'dive' && ((ahead && ahead.k === brain.attackCorner) || ci === brain.attackCorner)) speedK *= 1.06 + 0.06 * aggr + (now - brain.rage < 5000 ? 0.05 : 0);
    // Safety car: no racing. Catch the queue up, then hold station behind it. Once it's gone in, the
    // leader backs the pack up and goes for it ~250 m from the line.
    if (state.sc) {
        if (['attack', 'defend', 'dive', 'switch'].includes(brain.moveKind)) { brain.moveSide = 0; brain.moveKind = ''; brain.target = null; brain.switchExit = false; }
        if (brain.moveKind !== 'dodge') offset = lerp(offset, myLine, 0.5);   // (but steering round a wreck, keep steering round it)
        const k = state.order.indexOf(c), leading = k === 0;
        const o = k > 0 ? state.order[k - 1] : state.sc.phase !== 'restart' ? state.scCar : null;
        const gap = o && o.p ? wrapS(track, o.p.s - p.s) : Infinity, want = o && o.isSC ? 30 : 12;
        const catching = gap > want + 10 && gap < 300;                       // strung out: no SC slowdown till it's closed up
        if ((!blocker || blocker.ds > 120) && !catching) speedK *= state.sc.phase === 'restart' && leading ? (wrapS(track, -p.s) < 250 ? 1 : 0.6) : 0.8;
        // The rules: hold station behind the car ahead in the order (no passing, whichever lane, except a car
        // pitting or crawling), closing up to ~12 m; the leader within ~30 m of the safety car (ten car
        // lengths). At the restart the leader sets the pace and nobody passes before the line
        if (o && !c.pit && !o.pit && !o.retired && (o.isSC || (o.v > 8 && !o.spinning)) && gap < 300)
            vCap = Math.min(vCap, Math.max(0, o.v + (gap - want) * 0.6));
    }
    if (state.red) {                                                               // red flag: slow, back to the pits, in order
        vCap = Math.min(vCap, 25);
        const k = state.order.indexOf(c), o = k > 0 ? state.order[k - 1] : null;
        const gap = o && o.p ? wrapS(track, o.p.s - p.s) : Infinity;
        if (o && gap < 80 && !o.retired && !o.pit && !c.pit && o.v > 3 && !o.spinning) vCap = Math.min(vCap, Math.max(0, o.v + (gap - 15) * 0.6));
    }
    if (state.vsc) {                                                               // virtual safety car: everyone to the delta
        speedK *= 0.62;
        if (['attack', 'defend', 'dive', 'switch'].includes(brain.moveKind)) { brain.moveSide = 0; brain.moveKind = ''; brain.target = null; brain.switchExit = false; }
        // ...and no passing: catch the car ahead and you hold station ~15 m behind it at its speed. Only a car
        // crawling or stopped (a wreck, one limping to the pits) can be passed
        // (the car ahead in the running order, whichever lane it's in)
        const k = state.order.indexOf(c), o = k > 0 ? state.order[k - 1] : null;
        const gap = o && o.p ? wrapS(track, o.p.s - p.s) : Infinity;
        if (o && gap < 80 && !o.retired && !o.pit && !c.pit && o.v > 12 && !o.spinning)
            vCap = Math.min(vCap, Math.max(0, o.v + (gap - 15) * 0.6));
    }
    for (const y of state.yellows || []) {                                         // yellow flag up the road: lift, and no passing there
        const d = wrapS(track, y.s - p.s);
        if (d < 250) { speedK *= 0.9; if (brain.moveKind === 'attack' || brain.moveKind === 'dive') { brain.moveSide = 0; brain.moveKind = ''; } }
    }
    // Boxing this lap: over to the pit side and down to a sensible entry speed
    const pl = track.pitLane;
    if (c.boxPlan && pl) {
        const d = wrapS(track, pl.sEntry - p.s);
        if (d < 450) {
            if (brain.moveSide) { brain.moveSide = 0; brain.moveKind = ''; brain.target = null; }
            offset = pl.side * ((pl.side > 0 ? p.wl : p.wr) - 1.4);
            vCap = Math.min(vCap, Math.sqrt(26 * 26 + 2 * 22 * d));
        }
    }

    // Mistakes: more likely early on, under pressure, and for the less consistent drivers
    const braking = ctrl.brake > 0.4 && av > 35;
    if (!brain.mistake && (ci >= 0 || braking) && sinceGo > 3) {
        const rate = 0.045 * (1 - brain.consistency + 0.05) * (0.4 + 0.5 * chaos) * (chaser ? 1.6 : 1) * (brain.moveKind === 'dive' ? 4 : 1) * (1 + Math.max(0, brain.mood)) * (brain.mood < 0 ? 0.6 : 1);
        if (Math.random() < rate * dt) {
            const kind = braking ? 'lockup' : Math.random() < 0.55 ? 'wide' : 'snap';
            // a driver error you can see: a lock-up that goes deep into the run-off, a car off over the kerb, a snap that can spin it
            brain.mistake = { kind, until: now + (kind === 'snap' ? 300 : kind === 'lockup' ? 1200 : 1000), at: now, where: ci >= 0 ? track.corners[ci].label : null };
            brain.mistakes++;
            if (kind === 'snap') c.w += (Math.random() < 0.5 ? -1 : 1) * (0.8 + 0.9 * Math.random());
        }
    }
    if (brain.mistake) {
        if (now > brain.mistake.until) brain.mistake = null;
        else {
            // How much room there is past the white line on the outside before the wall: an error that goes deep at
            // Albert Park is a moment on the kerb at Monaco, not a car in the barrier every lap
            const out = -Math.sign(kA || 1), w = out > 0 ? p.wl : p.wr, room = (out > 0 ? track.barL[p.i] : track.barR[p.i]) - w;
            if (brain.mistake.kind === 'lockup') speedK *= room > 8 ? 1.22 : room > 4 ? 1.14 : 1.08;            // braked far too late: straight on
            else if (brain.mistake.kind === 'wide') offset = out * (w + clamp(room - 1.5, 0, 2.5));             // off over the kerb, as far as there's room
        }
    }

    // Off the track: rejoin just inside the white line (not across to the racing line), and only
    // once nobody's coming. Drive back on; don't get dropped back on.
    let waitForGap = false;
    if (!c.onTrack && brain.moveKind !== 'dodge') {
        const side = Math.sign(p.lat) || 1;
        offset = side * ((side > 0 ? p.wl : p.wr) - 1.2);
        waitForGap = trafficComing(track, c, cars, p.s, 160);
        // Well out in the run-off or down an escape road: back off and come back to the track, don't treat it as a
        // road to drive down
        if (Math.abs(p.lat) - (side > 0 ? p.wl : p.wr) > 3) vCap = Math.min(vCap, 20);
    }
    // Awareness: project every nearby car 1.6 s ahead relative to us (in the track's frame, so a car
    // sliding or rejoining sideways counts). If we're on course to touch: match its speed if it's
    // ahead, and if it's coming across at us, get out of the way.
    let evade = 0;
    {
        const tx = p.ny, ty = -p.nx;                                   // along the track here
        const [mvx, mvy] = carVel(c);
        for (const o of cars) {
            if (o === c || !o.p || o.out || o.pit) continue;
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
    const maxStep = (evade ? 5 : !c.onTrack ? 8 : 2.5) * dt;          // (off the track: head back without dawdling)
    c.lineOffset += clamp(offset - c.lineOffset, -maxStep, maxStep);
    // ...and never into a car that's alongside: hold our line until they're clear
    // (2.7 m centre to centre leaves ~80 cm between wheels; closer than that and we edge away)
    if (carLeft !== false) c.lineOffset = Math.min(c.lineOffset, p.lat - Math.max(0, 2.7 - carLeft));
    if (carRight !== false) c.lineOffset = Math.max(c.lineOffset, p.lat + Math.max(0, 2.7 - carRight));
    const tx = track.x[iAhead] + track.nx[iAhead] * c.lineOffset, ty = track.y[iAhead] + track.ny[iAhead] * c.lineOffset;
    const alpha = wrapAngle(Math.atan2(ty - c.y, tx - c.x) - c.h);
    const delta = Math.atan2(2 * PHYS.wheelbase * Math.sin(alpha), look);
    // A smooth driver never asks for more grip than there is: full lock would ask for 130%, so cap at ~100%
    // (with a damaged front it winds on more lock to make up for the understeer, as far as the lock goes)
    ctrl.steer = clamp(delta / (steerLock(av, aLatMax(av, c.spec, c.onTrack, c.damage)) * (1 - 0.35 * c.damage)), -0.78, 0.78);
    const iSpeed = indexAt(track, wrapS(track, p.s + 3 + av * 0.06));     // just ahead: reacts in time without braking early
    const cs = track.cornerOf[iSpeed];
    const learned = cs >= 0 ? brain.factor[cs] : 1;
    const coldK = c.profile[iSpeed] < 0.97 * c.vMax ? Math.sqrt(c.warm || 1) : 1;      // corner speed goes with √grip
    // Grip on the day: worn tyres or a bent car turn some flat-out bends (Monaco's tunnel) into corners.
    // Look up the road and keep to what the grip allows there, braking in time for it.
    const gripFull = c.spec.grip * AI_GRIP * c.skill, gripNow = gripFull * (c.warm || 1) * (1 - 0.25 * c.damage) * (1 - 0.35 * c.damage);   // (a bent front end doesn't turn in: plan for the understeer too)
    let vGrip = Infinity;
    // (real corners already slow down with the grip, via coldK: this is only for bends taken at top speed)
    if (gripNow < gripFull * 0.995) for (let d = 0; d <= 120; d += 15) {
        const j = indexAt(track, wrapS(track, p.s + 3 + d));
        if (c.profile[j] < 0.97 * c.vMax) continue;
        const k = track.curvP[j], den = k - PHYS.g * PHYS.latAero * gripNow;
        if (k < 1e-4 || den <= 0) continue;
        vGrip = Math.min(vGrip, Math.sqrt(PHYS.g * PHYS.latBase * gripNow / den + 2 * 30 * d));
    }
    const vT = Math.min(c.profile[iSpeed] * towBoost(c, iSpeed) * learned * speedK * coldK * Math.sqrt((1 - 0.25 * c.damage) * (1 - 0.35 * c.damage)) * (1 - 0.1 * c.damage), vCap, vGrip);
    if (window.__aiDebug) c.dbg = { prof: c.profile[iSpeed], vCap, vGrip, speedK, coldK, learned, blocker: blocker && blocker.ds, kind: brain.moveKind, evade };
    // Less confident drivers feed the power in more gently out of slow corners
    const exitCap = brain.switchExit || c.v >= 0.7 * c.vMax ? 1 : clamp(0.55 + 0.45 * c.skill, 0.85, 1);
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
    // Properly stuck (beached, or nose-in against a wall): no teleports in a race. Reverse out with opposite lock
    // and go again, a few times if need be; still stuck after ~18 s and they're beached, out of the race (the car
    // stays where it is, off the road, for the marshals). Outside a race (practice, qualifying) the old marshal's push
    c.stuck = !c.onTrack && av < 2 && !waitForGap ? (c.stuck || 0) + dt : 0;
    c.beachedT = !c.onTrack && av < 6 && !waitForGap ? (c.beachedT || 0) + dt : Math.max(0, (c.beachedT || 0) - dt);
    if (!c.canRetire) { if (c.stuck > 6 && recoverVehicle(track, c, cars)) c.stuck = 0; }
    else if (c.stuck > 5 && !(now < (brain.reverseUntil || 0))) { brain.reverseUntil = now + 2200; brain.reverseSteer = -(Math.sign(ctrl.steer) || 1); c.stuck = 0; }
    if (now < (brain.reverseUntil || 0)) { ctrl.throttle = 0; ctrl.brake = 1; ctrl.steer = brain.reverseSteer; }   // (braking at a standstill is reverse)
    if (c.canRetire && !c.retired && c.beachedT > 18) {
        c.retired = true; c.retireTime = now; c.pullSide = Math.sign(p.lat) || 1; c.wreck = true; c.out = true;
        c.dnfCause = 'Beached'; c.clearAt = clearAt();
        state.incidents.push({ t: now, kind: 'retire' });
        setStatus(`❌ ${driverCode(c.name)} is beached and out of the race`);
    }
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

// ---------- Pit stops ----------
const smooth01 = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
/** How far from the start line (dir +1 forwards, -1 back) the road stays straight, up to `max` metres. */
function clearRun(track, dir, max) {
    for (let d = 0; d < max; d += 3) if (track.cornerOf[indexAt(track, wrapS(track, dir * d))] >= 0) return d;
    return max;
}

/**
 * The pit lane, alongside the main straight on the side the real one is on. A car is `r` metres along
 * it from the entry, `d` metres out past the pit-side white line: it peels off the track over the
 * entry taper to the fast lane, the garages sit outside that, and the exit taper merges back in at the
 * edge of the track. Drawn by drawTrack; driven by pitStep.
 */
function makePitLane(track, side) {
    const { n, x, y, nx, ny, wl, wr, s: S, seg } = track;
    const B = clamp(clearRun(track, -1, 520) - 15, 180, 500), F = clamp(clearRun(track, 1, 330) - 15, 120, 320);
    const T = B + F, taper = Math.min(PIT.taper, T * 0.24), sEntry = wrapS(track, -B);
    const laneD = r => r < taper ? lerp(-1.6, PIT.lane, smooth01(r / taper))
        : r > T - taper ? lerp(PIT.lane, -1.8, smooth01((r - (T - taper)) / taper)) : PIT.lane;
    const posAt = (r, d) => {
        const s = wrapS(track, sEntry + r), i = indexAt(track, s), j = (i + 1) % n, f = clamp((s - S[i]) / (seg[i] || 1), 0, 1);
        const w = lerp(side > 0 ? wl[i] : wr[i], side > 0 ? wl[j] : wr[j], f) + d;
        return [lerp(x[i], x[j], f) + side * lerp(nx[i], nx[j], f) * w, lerp(y[i], y[j], f) + side * lerp(ny[i], ny[j], f) * w];
    };
    const boxFrom = taper + 25, boxTo = Math.max(boxFrom + 10, T - taper - 25);
    // Surface: the fast lane, widening out to take in the garage boxes along the middle
    const inner = [], outer = [];
    for (let r = 0; r <= T; r += 3) {
        const d = laneD(r), garages = r > boxFrom - 12 && r < boxTo + 12;
        inner.push(posAt(r, Math.max(0.3, d - PIT.half)));
        outer.push(posAt(r, garages ? PIT.box + 2 : Math.max(Math.max(0.3, d - PIT.half) + 0.4, d + PIT.half)));
    }
    // The garage fronts: a strip of building behind the boxes
    const garages = [];
    for (let r = boxFrom - 12; r <= boxTo + 12; r += 3) garages.push(posAt(r, PIT.box + 2));
    for (let r = boxTo + 12; r >= boxFrom - 12; r -= 3) garages.push(posAt(r, PIT.box + 6));
    const lines = [
        [posAt(taper, PIT.lane - PIT.half), posAt(taper, PIT.lane + PIT.half)],                 // limiter on
        [posAt(T - taper, PIT.lane - PIT.half), posAt(T - taper, PIT.lane + PIT.half)],         // limiter off
        Array.from({ length: Math.ceil((boxTo - boxFrom + 24) / 6) + 1 }, (_, k) => posAt(Math.min(boxTo + 12, boxFrom - 12 + 6 * k), PIT.lane + PIT.half)),
    ];
    return { side, sEntry, T, taper, boxFrom, boxTo, laneD, posAt, poly: inner.concat(outer.reverse()), garages, lines, boxes: [] };
}

/** Garages along the pit lane, team-mates next to each other; `boxR` is where each car stops. */
function assignBoxes(track, cars) {
    const pl = track.pitLane;
    if (!pl) return;
    const sorted = cars.slice().sort((a, b) => (a.isPlayer ? '' : a.specKey).localeCompare(b.isPlayer ? '' : b.specKey));
    const gap = sorted.length > 1 ? (pl.boxTo - pl.boxFrom) / (sorted.length - 1) : 0;
    pl.boxes = sorted.map((c, k) => {
        c.boxR = pl.boxFrom + k * gap;
        const len = clamp(gap * 0.42, 1.6, 3), corners = [[-len, -1.6], [len, -1.6], [len, 1.6], [-len, 1.6]];
        return { colour: c.colours[0], poly: corners.map(([dr, dd]) => pl.posAt(c.boxR + dr, PIT.box + dd)) };
    });
}

/** The softest tyre that lasts `left` laps. */
function pickCompound(left) {
    for (const k of ['S', 'M', 'H']) if (COMPOUNDS[k].life * state.laps >= left) return k;
    return 'H';
}

/** AI strategy, once a frame: box when the tyres are going off and won't make the end, or for a new wing. */
function aiStrategy(c, track) {
    if (c.pit || c.boxPlan || c.retired || c.finished || !c.p || !track.pitLane) return;
    const left = state.laps - (c.laps + c.p.s / track.L);
    if (left < 1) return;
    const cheap = (state.sc && state.sc.phase === 'out') || !!state.vsc;                            // a stop under the safety car costs half as much
    const needed = c.tyre && state.tyreWear ? left / (COMPOUNDS[c.tyre].life * state.laps) : 0;
    const worn = state.tyreWear && c.wear + needed > 1.05 && (c.wear > c.brain.pitAt || (cheap && c.wear > 0.3 && left > 2));
    const broken = c.damage > (left > 3 ? 0.4 : 0.6) && left > 1.5;                  // a bent wing; near the end, only a bad one
    if (!worn && !broken) return;
    c.boxPlan = true;
    c.boxFit = state.tyreWear ? pickCompound(left) : c.tyre;
}

/** Turn into the pit lane: from here until the exit the car follows the lane (and the limiter). */
function maybeEnterPit(c, track) {
    const pl = track.pitLane;
    if (!pl || !(c.boxPlan || c.scIn) || c.pit || c.retired || c.spinning || !c.p) return;
    const r = wrapS(track, c.p.s - pl.sEntry);
    if (r > 30) return;
    const w = pl.side > 0 ? c.p.wl : c.p.wr;
    c.pit = { r, r0: r, d0: pl.side * c.p.lat - w, h0: c.h, stage: 'in', box: c.isSC ? null : c.boxR, fit: c.boxFit || c.tyre, repair: c.damage > 0.04, until: 0 };
    c.boxPlan = false; c.vLat = 0; c.w = 0; c.slip = 0;
    c.v = Math.max(0, c.v);
    if (c.isPlayer) setStatus('Pit limiter on. Hands off, the crew have got you 🔧');
}

function pitStep(c, track, dt, now, cars) {
    const pl = track.pitLane, pc = c.pit;
    if (pc.stage === 'stop') {
        c.v = 0;
        if (now >= pc.until) {
            pc.stage = 'out';
            if (state.tyreWear || pc.fit !== c.tyre) { c.tyre = pc.fit; c.wear = 0; }
            if (pc.repair) c.damage = 0;
            c.stops = (c.stops || 0) + 1;
            if (c.isPlayer) setStatus(`🟢 Go go go! ${(pc.stopFor / 1000).toFixed(1)} s stop, on ${COMPOUNDS[c.tyre].name}s`);
        }
    } else {
        const toBox = pc.stage === 'in' && pc.box != null ? pc.box - pc.r : Infinity;
        const exiting = pc.r > pl.T - pl.taper;
        let vT = pc.r < pl.taper ? Math.sqrt(PIT.limit ** 2 + 2 * 28 * (pl.taper - pc.r)) : exiting ? 70 : PIT.limit;
        if (toBox < Infinity) vT = Math.min(vT, Math.sqrt(2 * 9 * Math.max(0, toBox)) + 0.4);
        for (const o of cars) if (o !== c && o.pit && o.pit.stage !== 'stop') { const g = o.pit.r - pc.r; if (g > 0 && g < 10) vT = Math.min(vT, Math.max(0, o.v - 1)); }
        c.v = c.v < vT ? Math.min(vT, c.v + (exiting ? 11 : 8) * dt) : Math.max(vT, c.v - 45 * dt);
        if (pc.r >= pl.taper && !exiting) c.v = Math.min(c.v, PIT.limit);           // the limiter
        pc.r += c.v * dt;
        if (toBox < Infinity && pc.r >= pc.box - 0.4 && c.v < 3) {
            pc.r = pc.box; c.v = 0; pc.stage = 'stop';
            // A good stop is 2-3 s; now and then a wheel nut sticks. A new nose takes a while longer.
            const slow = Math.random() < 0.06;
            pc.stopFor = 2100 + Math.random() * 900 + (slow ? 2500 + Math.random() * 3000 : 0) + (pc.repair ? 5500 : 0);
            pc.until = now + pc.stopFor;
            if (c.isPlayer) setStatus(slow ? '😬 Slow stop! Problem with the ' + ['front left', 'front right', 'rear left', 'rear right'][Math.floor(Math.random() * 4)]
                : pc.repair ? '🔧 New front wing and fresh tyres…' : '🔧 Tyres off, tyres on…');
        }
    }
    // Where along the lane: eased over from where the car left the track, and into its garage and back out
    const dAt = r => {
        let d = pl.laneD(r);
        if (r < pl.taper) d = lerp(pc.d0, d, smooth01((r - pc.r0) / Math.max(1, pl.taper - pc.r0)));
        if (pc.box != null) d = lerp(d, PIT.box, smooth01(1 - Math.abs(r - pc.box) / 16));
        return d;
    };
    const [px, py] = pl.posAt(pc.r, dAt(pc.r)), [qx, qy] = pl.posAt(pc.r + 1, dAt(pc.r + 1));
    c.x = px; c.y = py;
    const hPath = Math.atan2(qy - py, qx - px);
    c.h = pc.r - pc.r0 < 20 ? pc.h0 + wrapAngle(hPath - pc.h0) * smooth01((pc.r - pc.r0) / 20) : hPath;   // straighten up off the track
    c.vLat = 0; c.w = 0; c.yawRate = 0; c.slip = 0; c.surface = 'track';
    const p = project(track, c.x, c.y, c.hint);
    c.hint = p.i; c.p = p; c.onTrack = true;
    countLaps(c, track, p, now);
    if (pc.r >= pl.T) {
        c.pit = null;
        if (c.isSC) c.gone = true;
        else {
            c.lineOffset = p.lat;
            if (c.brain) { c.brain.moveSide = 0; c.brain.moveKind = ''; c.brain.patience = 3; }
        }
    }
    return p;
}

// ---------- Race control: safety car and red flags ----------
/** The safety car comes out ahead of the leader and laps at a steady pace until the wrecks are cleared. */
function deploySafetyCar(now) {
    const track = state.track;
    const lead = state.order.find(c => !c.retired && !c.finished && !c.pit);
    if (!lead) return;
    const sc = makeVehicle('concept');
    Object.assign(sc, { isSC: true, name: 'Safety Car', label: 'Safety car', colours: ['#c9ccd6', '#ff9f1a'], image: null });
    let s = lead.p.s + 170;
    for (let k = 0; k < 15 && state.cars.some(o => !o.out && o.p && Math.abs(wrapS(track, o.p.s - s + track.L / 2) - track.L / 2) < 25); k++) s += 30;
    placeVehicle(track, sc, s, 0);
    sc.v = 35;
    sc.profile = speedProfile(track, sc.spec, 0.6);
    state.scCar = sc;
    state.sc = { phase: 'out', since: now };
    state.scPass = new Map();
    setStatus('🟡 SAFETY CAR DEPLOYED. No overtaking');
}

function scControl(c, track) {
    const p = c.p, av = Math.abs(c.v);
    track.line ||= racingLine(track);
    const look = 10 + 0.4 * av;
    steerTowards(c, track, track.line[indexAt(track, wrapS(track, p.s + look))] * 0.6, look);
    // Wait for the leader to catch up if it's well back; otherwise a steady lap
    const lead = state.order.find(o => !o.retired && !o.finished && !o.pit);
    const behind = lead && lead.p ? wrapS(track, p.s - lead.p.s) : 0;
    let vT = Math.min(c.profile[indexAt(track, wrapS(track, p.s + 3 + av * 0.06))], 50);
    if (behind > 220 && behind < track.L / 2) vT = Math.min(vT, 22);
    c.ctrl.throttle = c.v < vT - 0.3 ? 0.8 : 0;
    c.ctrl.brake = c.v > vT + 0.5 ? clamp((c.v - vT) / 2 + 0.3, 0, 1) : 0;
    if (state.sc && state.sc.phase === 'in') c.scIn = true;
}

/**
 * Race control, once a frame: a multi-car crash (two cars out within a few seconds, or a pile-up that
 * takes one out) brings out the safety car; a massacre (15% of the field, at least three cars, out at once)
 * is a red flag (4 out of a full grid). Also polices overtaking under the safety car.
 */
const FAILURES = ['Engine failure', 'Gearbox failure', 'Hydraulics failure', 'Power unit problem', 'Brake failure', 'Electrical problem'];
function raceControl(now) {
    const track = state.track;
    if (state.red) { if (now - state.red.since > (state.red.repair || state.red.blocked ? 7000 : 3500)) redFlagRestart(now); return; }
    clearWrecks();
    const lead = state.order.find(c => !c.retired && !c.finished);
    // Mechanical failures: the car limps off and stops
    for (const c of state.cars) {
        if (!c.failAt || c.retired || c.finished || c.pit || !c.p) continue;
        if ((c.laps + c.p.s / track.L) / state.laps < c.failAt) continue;
        c.failAt = null;
        c.retired = true; c.retireTime = now; c.pullSide = Math.sign(c.p.lat) || 1; c.clearAt = clearAt();
        c.dnfCause = FAILURES[Math.floor(Math.random() * FAILURES.length)];
        state.incidents.push({ t: now, kind: 'retire', mech: true });
        setStatus(`❌ ${driverCode(c.name)} has stopped: ${c.dnfCause.toLowerCase()}`);
    }
    // Debris: a full safety car while the marshals sweep it up
    if (state.debrisAt && lead && (lead.laps + lead.p.s / track.L) / state.laps >= state.debrisAt && !state.sc) {
        state.debrisAt = null;
        deploySafetyCar(now);
        if (state.sc) state.sc.reason = 'debris';
    }
    // Local yellows: a car spun or stopped on the track. Cars coming up to it lift (see aiControl).
    state.yellows = (state.yellows || []).filter(y => now < y.until);
    for (const c of state.cars) {
        if (!c.p || c.pit || c.out || c.spectator || c.finished) continue;
        if (c.spinning || (c.retired && !c.out) || (c.onTrack && Math.abs(c.v) < 5 && now - state.goAt > 10000)) {
            const y = state.yellows.find(q => Math.abs(wrapS(track, q.s - c.p.s + track.L / 2) - track.L / 2) < 120);
            if (y) { y.until = now + 5000; y.s = c.p.s; }
            else state.yellows.push({ s: c.p.s, until: now + 5000, label: track.corners[track.cornerOf[c.p.i]]?.label || 'on track' });
        }
    }
    // The virtual safety car: one car out (and nothing bigger). Everyone to the delta, no overtaking.
    const vsc = state.vsc;
    if (vsc) {
        clearWrecks();
        if (vsc.phase === 'on' && now - vsc.since > 20000 && state.cars.every(c => !c.retired || c.cleared)) { vsc.phase = 'ending'; vsc.endAt = now + 4000; setStatus('🟡 VSC ending'); }
        if (vsc.phase === 'ending' && now > vsc.endAt) { state.vsc = null; state.scEnded = now; state.greenUntil = now + 3000; setStatus('🟢 GREEN FLAG! Racing again'); }
    }
    const recent = (kind, ms) => state.incidents.filter(e => e.kind === kind && now - e.t < ms && e.t > state.scEnded).length;
    // Track blocked: four or more cars stopped or wrecked within 150 m of each other for a few seconds. Nobody can
    // get through: red flag
    const stuck = state.cars.filter(c => c.p && !c.pit && !c.spectator && !c.isSC && !c.cleared && !c.out && (c.retired || Math.abs(c.v) < 1) && !c.finished);   // (properly stopped: squeezing past at walking pace isn't blocked)
    let blocked = 0;
    for (const a of stuck) blocked = Math.max(blocked, stuck.filter(b => Math.abs(wrapS(track, b.p.s - a.p.s + track.L / 2) - track.L / 2) < 150).length);
    if (blocked >= 4 && state.phase === 'running' && now - state.goAt > 8000) {
        state.blockedSince ??= now;
        if (now - state.blockedSince > 3000) {
            state.blockedSince = null;
            state.red = { since: now, order: sessionPositions(), blocked: true };
            setStatus('🔴 RED FLAG! The track is blocked');
            return;
        }
    } else state.blockedSince = null;
    // A wreck sitting on the road: that's a full safety car, not a VSC
    const onRoad = state.cars.some(c => c.retired && c.wreck && !c.out && !c.cleared);
    if (onRoad && !state.sc && now - state.scEnded > 3000) { state.vsc = null; deploySafetyCar(now); }
    // Barrier repairs: four or so different cars in the barriers in a short time and the marshals need the track
    const inBarrier = state.incidents.filter(e => e.kind === 'barrier' && now - e.t < 30000 && e.t > state.scEnded);
    const wrecked = new Set(inBarrier.map(e => e.car));
    if (wrecked.size >= BARRIER_RED) {
        const places = [...new Set(inBarrier.map(e => e.where))].slice(0, 2);
        const where = (places[0].startsWith('near ') ? '' : 'at ') + places.join(' and ');   // "at T3", "near T9"
        state.red = { since: now, order: sessionPositions(), repair: where };
        setStatus(`🔴 RED FLAG! ${wrecked.size} cars in the barriers: barrier repairs ${where}`);
        return;
    }
    const out = recent('retire', 15000);
    if (out >= Math.max(3, Math.ceil(state.cars.length * 0.15))) {
        state.red = { since: now, order: sessionPositions() };               // positions freeze when the flag comes out
        setStatus('🔴 RED FLAG! Back to the grid');
        return;
    }
    if (!state.sc && now - state.scEnded > 15000 && (recent('retire', 12000) >= 2 || (out >= 1 && recent('hit', 5000) >= 4) || recent('hit', 10000) >= 4)) { state.vsc = null; deploySafetyCar(now); }
    else if (!state.sc && !state.vsc && now - state.scEnded > 15000 && recent('retire', 12000) >= 1) {
        state.vsc = { since: now, phase: 'on' };
        setStatus('🟡 VIRTUAL SAFETY CAR. Slow down, no overtaking');
    }
    if (state.scCar && state.scCar.gone) state.scCar = null;
    const sc = state.sc;
    if (!sc) { if (state.owed && state.owed.length) policeOvertakes(now); return; }
    clearWrecks();                                                                // the marshals clear the wrecks
    if (sc.phase === 'out' && now - sc.since > 20000 && state.cars.every(c => !c.retired || c.cleared)) {
        sc.phase = 'in';
        setStatus('🟡 Safety car in this lap');
    }
    if (sc.phase === 'in' && (!state.scCar || state.scCar.pit)) {           // it's turned into the pit lane
        sc.phase = 'restart';
        sc.leaderLaps = (state.order.find(c => !c.retired && !c.finished) || {}).laps;
        setStatus('Safety car in! Leader controls the restart');
    }
    if (sc.phase === 'restart') {
        const lead = state.order.find(c => !c.retired && !c.finished);
        if (!lead || lead.laps > sc.leaderLaps) {
            state.sc = null; state.scPass = null; state.scEnded = now; state.greenUntil = now + 3000;
            setStatus('🟢 GREEN FLAG! Go go go');
            policeOvertakes(now);
            return;
        }
    }
    policeOvertakes(now);
}

/**
 * Overtaking under the safety car (or before the line at the restart): give the place back within
 * 10 s or take 5 s. Passing a car that's diving into the pits, off the track or spinning is fine.
 */
function policeOvertakes(now) {
    const track = state.track, me = state.player;
    if (me.spectator) return;
    state.owed ||= [];
    for (const d of state.owed.splice(0)) {
        const back = d.o.retired || d.o.pit || (d.o.isSC ? !state.scCar || !!d.o.pit : (d.o.progress || 0) > (me.progress || 0));
        if (back) { if (!d.o.retired && !d.o.pit) callout('ok', 'Place given back', 'No penalty'); continue; }
        if (now < d.until) { state.owed.push(d); continue; }
        me.penalty = (me.penalty || 0) + 5000;
        callout('pen', '+5 seconds', `Overtaking under the safety car (${d.o.isSC ? 'the safety car' : driverCode(d.o.name)})`);
    }
    if (!state.sc || me.pit || me.retired || me.finished) return;
    for (const o of [...state.cars, state.scCar]) {
        if (!o || o === me || !o.p) continue;
        if (o.retired || o.out || o.pit || o.finished) { state.scPass.delete(o); continue; }
        let ds = o.p.s - me.p.s;
        if (ds < -track.L / 2) ds += track.L; else if (ds > track.L / 2) ds -= track.L;
        const ahead = o.isSC ? ds > 0 : (o.progress || 0) > (me.progress || 0);
        const was = state.scPass.get(o);
        state.scPass.set(o, ahead);
        const fair = o.boxPlan || o.scIn || !o.onTrack || o.spinning || o.v < 8;
        if (was === true && !ahead && Math.abs(ds) < 30 && !fair && !state.owed.some(d => d.o === o)) {
            state.owed.push({ o, until: now + 10000 });
            callout('warn', 'Give the place back!', `You passed ${o.isSC ? 'the safety car' : driverCode(o.name)} under the safety car. 10 s or it's a penalty`);
        }
    }
}

/** The corner a spot is at, or the nearest one (a crash on a straight is "near T4"). */
function nearCorner(track, i) {
    const k = track.cornerOf[i];
    if (k >= 0) return track.corners[k].label;
    let best = null, bd = Infinity;
    for (const c of track.corners) { const d = Math.min(Math.abs(c.a - i), track.n - Math.abs(c.a - i)); if (d < bd) { bd = d; best = c; } }
    return best ? 'near ' + best.label : 'on track';
}

/** The marshals: a retired car is cleared away once the leader is 1.5 laps on from when it stopped. */
function clearWrecks() {
    const lead = state.order.find(o => !o.retired), at = lead ? lead.progress || 0 : 0;
    for (const c of state.cars) if (c.retired && !c.cleared && at >= (c.clearAt ?? 0)) { c.out = true; c.cleared = true; }
}

/** Red flag: everyone back to the grid in race order, repaired and on fresh tyres, for a standing restart. */
function redFlagRestart(now) {
    const track = state.track;
    const order = state.red.order.filter(c => !c.retired && !c.finished);
    const lapsDone = Math.max(0, order.length ? order[0].laps : 0);
    state.sc = null; state.scCar = null; state.scPass = null; state.red = null; state.vsc = null; state.yellows = []; state.scEnded = now;
    for (const c of state.cars) if (c.retired) { c.out = true; c.cleared = true; }
    order.forEach((c, k) => {
        const side = k % 2 ? -1 : 1;
        c.pit = null; c.boxPlan = false; c.scIn = false;
        placeVehicle(track, c, -14 - 9 * k, side * 2.8);
        c.laps = c.gridLaps = lapsDone - 1;
        c.lapStart = null; c.cpTimes = new Map(); c.cpLast = -1;
        c.progress = c.laps * track.L + c.p.s;
        c.damage = 0; c.wear = 0; c.w = 0; c.spinning = false; c.stuck = 0; c.lineOffset = c.p.lat;
        if (c.brain) {
            const { react, launch, lane, gridLat } = makeBrain(c, track, side);
            Object.assign(c.brain, { react, launch, lane, gridLat, moveSide: 0, moveKind: '', target: null, mistake: null, patience: 2 });
        }
    });
    Object.assign(lap, { running: false, prevS: state.player.p.s });
    skids.length = 0;
    state.phase = 'countdown';
    state.lightsStart = now + 2500;
    state.countdownEnd = state.lightsStart + 4000 + 200 + Math.random() * 2800;
    setStatus('🔴 Standing restart. Barriers fixed, repairs and fresh tyres for everyone');
}

/** What an AI would do in qualifying: its speed profile with the car's acceleration out of each corner. */
function profileLapTime(track, c) {
    const { n, seg } = track, spec = c.spec, v = Float64Array.from(c.profile);
    const drag = u => 0.5 * PHYS.rho * spec.cdA * u * u / PHYS.mass;
    const acc = u => Math.min(PHYS.tractionG * PHYS.g, spec.powerW / (PHYS.mass * Math.max(6, u))) - drag(u) - PHYS.rolling;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < 2 * n; i++) { const a = i % n, b = (i + 1) % n; v[b] = Math.min(v[b], Math.sqrt(v[a] * v[a] + 2 * Math.max(0, acc(v[a])) * seg[a])); }
    let t = 0;
    for (let i = 0; i < n; i++) t += seg[i] / Math.max(1, (v[i] + v[(i + 1) % n]) / 2);
    return t * 1000;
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
    Object.assign(state, { sc: null, scCar: null, scPass: null, vsc: null, yellows: [], debrisAt: null, owed: [], contacts: [], blamed: null, spectate: false, red: null, incidents: [], scEnded: -1e9, greenUntil: 0, order: [], raceStarted: false, goAt: performance.now() });
    state.tyreWear = state.mode === 'race' && state.laps >= PIT.minLaps;
    clearTimeout(statusTimer); $('hudStatus').textContent = '';         // nothing left over from the last session
    state.watchCar = null; $('dnfPanel').hidden = true; $('watchBar').hidden = true;
    clearTimeout(calloutTimer); $('callout').hidden = true; $('hudPen').hidden = true; $('hudPen').textContent = '';
    if (state.mode === 'race') {
        const skill = AI_LEVELS[state.ai] || AI_LEVELS.medium;
        const qualified = state.quali && state.quali.done ? state.quali.skills : null;
        const ais = state.drivers.filter(d => selected.has(d.name)).map((d, k) => {
            const key = TEAM_TO_SPEC[d.team];
            const c = makeVehicle(key);
            c.isAI = true;
            c.name = d.name; c.label = CAR_SPECS[key].name; c.number = d.raceNumber;
            c.colours = [d.teamColor || CAR_SPECS[key].colours[0], d.teamColorAccent || CAR_SPECS[key].colours[1]];
            c.image = spriteFor(key);
            // Pace roughly follows the championship, but form on the day varies enough to make them race each
            // other (and carries over from qualifying to the race)
            c.skill = (qualified && qualified[d.name]) || skill * (1 - k * 0.0008) * (0.99 + Math.random() * 0.02);   // a close field: trains of cars, not a procession
            c.profile = speedProfile(track, c.spec, c.skill);
            return c;
        });
        if (broadcast) {
            // A season Grand Prix on TV: the season's line-up and grid, and nobody in the player's car
            ais.length = 0;
            for (const e of broadcastGp.entries) {
                const key = TEAM_TO_SPEC[e.team] || 'concept';
                const c = makeVehicle(key);
                c.isAI = true;
                c.name = e.name; c.team = e.team; c.label = e.team; c.number = e.number;
                c.colours = [e.colour || CAR_SPECS[key].colours[0], e.accent || CAR_SPECS[key].colours[1]];
                c.image = spriteFor(key);
                // The season's ratings (driver pace + car) set how hard each one can push
                c.skill = AI_LEVELS.hard * (0.94 + 0.06 * clamp(((e.rating ?? 75) - 55) / 33, 0, 1)) * (0.995 + Math.random() * 0.01);
                c.profile = speedProfile(track, c.spec, c.skill);
                ais.push(c);
            }
            state.quali = { done: true, used: false, grid: broadcastGp.entries.slice().sort((a, b) => a.grid - b.grid).map(e => ({ name: e.name })) };
            state.gridOrder = 'quali';
            player.spectator = true; player.out = true;
            setupRace(player, ais);
            state.watchCar = null;
        }
        else if (state.gridOrder === 'quali' && !(state.quali && state.quali.done)) setupQuali(player, ais);
        else setupRace(player, ais);
    } else {
        placeVehicle(track, player, -15, 0);
        state.phase = 'running';
    }
    Object.assign(lap, { running: false, valid: false, number: 0, last: null, prevS: player.p.s, sectors: [null, null, null], elapsed: 0 });
    state.introUntil = performance.now() + 3000;
    showIntro();
    $('results').hidden = true;
}

function setupRace(player, ais) {
    const track = state.track;
    let order;
    if (state.gridOrder === 'quali' && state.quali && state.quali.done) {
        const pos = new Map(state.quali.grid.map((g, k) => [g.name, k]));
        order = [player, ...ais].sort((a, b) => (pos.get(a.name) ?? 99) - (pos.get(b.name) ?? 99));
        state.quali.used = true;
    } else {
        // Shuffled (it's a game, not the standings), or the championship order; the player lines up at
        // the back, the middle, on pole or wherever the draw puts them
        const list = ais.slice();
        if (state.gridOrder !== 'champ') for (let k = list.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [list[k], list[j]] = [list[j], list[k]]; }
        const n = list.length;
        const slot = { back: n, mid: Math.floor(n / 2), pole: 0, random: Math.floor(Math.random() * (n + 1)) }[state.grid] ?? n;
        order = [...list.slice(0, slot), player, ...list.slice(slot)];
    }
    state.cars = [player, ...ais];
    order.forEach((c, k) => { c.gridPos = k + 1; });
    order.forEach((c, k) => placeVehicle(track, c, -14 - 9 * k, (k % 2 ? -1 : 1) * 2.8));
    order.forEach((c, k) => { if (c.isAI) c.brain = makeBrain(c, track, k % 2 ? -1 : 1); });
    // Tyres: a long race starts on a mix (the player picks theirs); a sprint is softs all round
    const startMix = () => { const u = Math.random(); return u < 0.2 ? 'S' : u < 0.75 ? 'M' : 'H'; };
    for (const c of state.cars) {
        c.canRetire = true; c.penalty = 0; c.wear = 0; c.stops = 0;
        c.tyre = !state.tyreWear ? 'S' : c.isPlayer ? state.startTyre : startMix();
        if (c.brain) c.brain.pitAt = 0.68 + 0.22 * Math.random();
    }
    assignBoxes(track, state.cars);
    // Fate: now and then an AI car breaks (engine, gearbox...) somewhere in the race, and some races get
    // debris on the track. Both bring out the virtual or the real safety car.
    for (const c of state.cars) c.failAt = c.isAI && Math.random() < Math.min(0.08, 0.025 + 0.003 * state.laps) ? 0.12 + 0.8 * Math.random() : null;
    state.debrisAt = state.laps >= 5 && Math.random() < 0.25 ? 0.25 + 0.5 * Math.random() : null;
    state.phase = 'countdown';
    state.lightsStart = performance.now() + 1500;                       // a moment to settle, then the lights
    state.countdownEnd = state.lightsStart + 4000 + 200 + Math.random() * 2800;
}

/** Qualifying: the player gets a few flying laps on an empty track; the AI's times come from their pace. */
function setupQuali(player, ais) {
    const track = state.track;
    state.quali = { done: false, used: false, laps: 3, best: null, skills: Object.fromEntries(ais.map(c => [c.name, c.skill])),
        times: ais.map(c => ({ name: c.name, code: driverCode(c.name), colour: c.colours[0], team: c.label,
            time: profileLapTime(track, c) * QUALI_K * (1 + (Math.random() - 0.5) * 0.014 + (Math.random() < 0.1 ? 0.015 : 0)) })) };   // a good lap or a scruffy one
    // A rolling start ~900 m before the line (on a straight), so the first timed lap is a flying one
    // without a whole out-lap first
    let s0 = -900;
    for (let k = 0; k < 40 && track.cornerOf[indexAt(track, wrapS(track, s0))] >= 0; k++) s0 -= 15;
    placeVehicle(track, player, s0, 0);
    player.v = 0.6 * speedProfile(track, player.spec, 0.9)[indexAt(track, wrapS(track, s0))];
    player.tyre = 'S';
    state.phase = 'quali';
    setStatus(`Qualifying: ${state.quali.laps} flying laps, track limits on. ${TOUCH ? 'END finishes the session' : 'Q ends the session'}`);
}

function endQuali() {
    const q = state.quali;
    if (!q || q.done) return;
    q.done = true;
    q.grid = [...q.times, { name: 'You', code: 'YOU', colour: playerColours[0], team: playerLabel, time: q.best, me: true }]
        .sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity));
    state.phase = 'qualiDone';
    lap.running = false;
    const pos = q.grid.findIndex(g => g.me) + 1, pole = q.grid[0].time;
    $('resultsEyebrow').textContent = 'Qualifying';
    $('resultsTitle').textContent = !q.best ? 'No time set: you start from the back' : pos === 1 ? 'POLE POSITION! 🏆' : `You qualified P${pos}`;
    $('resultsTable').innerHTML = q.grid.map((g, k) => `
        <tr class="${g.me ? 'me' : ''}">
            <td>${k + 1}</td>
            <td><span class="swatch" style="background:${g.colour}"></span>${escapeHtml(g.name)}</td>
            <td class="muted">${escapeHtml(g.team)}</td>
            <td></td>
            <td class="num">${g.time ? fmtTime(g.time) : 'No time'}</td>
            <td class="num muted">${g.time && k ? '+' + ((g.time - pole) / 1000).toFixed(3) : ''}</td>
        </tr>`).join('');
    $('againBtn').textContent = '🏁 Start the race';
    $('results').hidden = false;
    state.driving = false;
}

function sessionPositions() {
    return state.cars.filter(c => !c.spectator).sort((a, b) => {
        if (a.finished && b.finished) return a.finishTime - b.finishTime;
        if (a.finished !== b.finished) return a.finished ? -1 : 1;
        if (a.retired !== b.retired) return a.retired ? 1 : -1;          // DNFs drop to the back
        return (b.progress || 0) - (a.progress || 0);
    });
}

function finishCheck(now) {
    if (state.mode !== 'race' || !state.raceStarted) return;
    for (const c of state.cars) if (!c.finished && !c.retired && c.laps >= state.laps) { c.finished = true; c.finishTime = now - state.raceStart + (c.penalty || 0); }
    const me = state.player;
    if (me.spectator) return;                     // a broadcast: the director decides when it's over
    if ((me.finished || me.retired) && state.phase !== 'finished') {
        state.phase = 'finished';
        if (me.retired) showDnf();                // terminal damage: a moment to take it in, then watch, skip or leave
        else { state.spectate = true; setTimeout(showResults, 1200); }   // the rest of the race runs on, fast, behind the results
    }
}

/** Out of the race: the car limps off, TERMINAL DAMAGE comes up, and after a few seconds the choices. */
function showDnf() {
    const panel = $('dnfPanel');
    panel.hidden = false;
    panel.classList.remove('ready');
    setTimeout(() => panel.classList.add('ready'), 2800);
}
/** Watch the rest of the race live, following one car (arrow keys or the buttons to change). */
function watchRace(step = 0) {
    const running = sessionPositions().filter(c => !c.retired && !c.isPlayer);
    if (!running.length) return skipToResults();
    const k = state.watchCar ? running.indexOf(state.watchCar) : -1;
    state.watchCar = step ? running[(k + step + running.length) % running.length] : running[0];
    $('dnfPanel').hidden = true;
    $('watchBar').hidden = false;
}
function skipToResults() {
    state.watchCar = null; state.spectate = true;
    $('dnfPanel').hidden = true; $('watchBar').hidden = true;
    showResults();
}

/**
 * Stewards: track limits for the player (collisions are everyone's: collisionVerdicts). Track limits: all four wheels past the white line (not because
 * someone pushed you there) is a strike; the third brings the black-and-white flag, each one after it
 * is 5 s. Collisions: hitting someone hard enough that they spin, go off, lose a wing (20% damage) or retire is 5 s (10 s if
 * they're out), judged a couple of seconds later when the dust has settled.
 */
function stewards(now) {
    const me = state.player, p = me.p;
    if (!p || me.retired || me.finished || me.spectator) return;
    const edge = p.lat >= 0 ? p.wl : p.wr;
    const out = !me.pit && Math.abs(p.lat) > edge + CAR_HALF.w + 0.05;
    if (out && !me.wasOut && me.v > 15 && !me.spinning && now - (me.lastTouch ?? -1e9) > 1500 && now - (me.lastStrike ?? -1e9) > 3000) {
        me.lastStrike = now;
        me.strikes = (me.strikes || 0) + 1;
        if (me.strikes < 3) callout('warn', `Track limits ${me.strikes}/3`, 'All four wheels off the track. Warning');
        else if (me.strikes === 3) callout('bw', 'Black and white flag', "Track limits: one more and it's a penalty");
        else { me.penalty = (me.penalty || 0) + 5000; callout('pen', '+5 seconds', 'Exceeding track limits'); }
    }
    me.wasOut = out;
}

/** Collisions, everyone's: hitting someone hard enough that they spin, go off, lose a wing (20% damage) or retire is 5 s (10 s if they're out). */
function collisionVerdicts(now) {
    const judged = [];
    for (const h of state.contacts || []) {
        if (now - h.t < 2000) { judged.push(h); continue; }
        const { by, o } = h, last = state.blamed && state.blamed.get(o);
        if (last != null && h.t - last < 5000) continue;
        if (by.retired || by.finished) continue;
        const hurtThem = o.retired || now - (o.spunAt ?? -1e9) < 3000 || !o.onTrack || o.damage - h.dmg0 >= 0.2;
        if (!hurtThem) continue;
        (state.blamed ||= new Map()).set(o, h.t);
        const secs = o.retired ? 10 : 5;
        by.penalty = (by.penalty || 0) + secs * 1000;
        if (by.isPlayer) callout('pen', `+${secs} seconds`, `Causing a collision with ${driverCode(o.name)}${o.retired ? ' (out of the race)' : ''}`);
        if (broadcast) fenced(() => broadcast.penalty?.(by, o, secs));
    }
    state.contacts = judged;
}

function showResults() {
    const order = sessionPositions();
    const pos = order.indexOf(state.player) + 1;
    const lead = order.find(c => !c.retired);
    $('resultsEyebrow').textContent = state.spectate && lead ? `Race result · still racing, lap ${clamp(lead.laps + 1, 1, state.laps)}/${state.laps} ⏩` : 'Race result';
    $('againBtn').textContent = 'Race again';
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
            <td class="muted">${escapeHtml(c.label)}${c.stops ? ` · ${c.stops} stop${c.stops > 1 ? 's' : ''}` : ''}</td>
            <td class="moved">${moved(c, k)}</td>
            <td class="num muted${c === fastest ? ' fastest' : ''}">${c.bestLap ? fmtTime(c.bestLap) : '—'}${c.brain && c.brain.learned ? ` <small title="corners this driver learned to take more carefully">🧠${c.brain.learned}</small>` : ''}</td>
            <td class="num">${c.retired ? 'DNF' : c.finished ? (k === 0 || !leader.finished ? fmtTime(c.finishTime) : '+' + ((c.finishTime - leader.finishTime) / 1000).toFixed(3)) : lapsDown(c, leader)}${c.penalty ? ` <small class="pen">incl. ${c.penalty / 1000} s pen</small>` : ''}</td>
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
const timed = () => state.mode === 'timetrial' || state.phase === 'quali';      // sessions where track limits count

function loadBest(track) { best = readJSON(STORAGE.best + track.id, null); }

function timingStep(track, p, now) {
    const s = p.s, prev = lap.prevS, near = track.L * 0.08;
    const crossedStart = prev > track.L - near && s < near;
    const crossedBack = s > track.L - near && prev < near;
    if (crossedStart) {
        if (lap.running && lap.valid && lap.sector === 2) finishLap(now);
        else if (lap.running) { lap.last = null; setStatus(lap.cut ? 'Lap deleted. Track limits' : 'Lap not counted — missed a sector'); }
        if (state.phase === 'quali' && lap.number >= state.quali.laps) { lap.prevS = s; endQuali(); return; }
        lap.running = true; lap.start = now; lap.number++; lap.valid = true; lap.cut = false; lap.sector = 0;
        lap.sectors = [null, null, null]; lap.sectorStart = now; lap.samples = []; lap.lastSample = 0;
    } else if (crossedBack) {
        lap.valid = false; setStatus('Wrong way!');
    } else if (lap.running) {
        // Track limits (time trial): all four wheels over the white line deletes the lap
        const edge = p.lat >= 0 ? p.wl : p.wr;
        if (timed() && lap.valid && Math.abs(p.lat) > edge + CAR_HALF.w + 0.05) {
            lap.valid = false; lap.cut = true; callout('warn', 'Lap deleted', 'Track limits');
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
    if (state.phase === 'quali') {
        const q = state.quali, better = !q.best || time < q.best;
        if (better) q.best = time;
        setStatus(better ? `⏱ ${fmtTime(time)}: provisionally P${1 + q.times.filter(t => t.time < q.best).length}` : `Lap ${fmtTime(time)}`);
        return;
    }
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

/** The big race-control message in the middle of the screen: a penalty (red), warning (amber), black-and-white flag, or all clear. */
let calloutTimer = null;
function callout(kind, big, small) {
    const el = $('callout');
    el.className = 'callout ' + kind;
    el.innerHTML = `<span class="co-tag">${kind === 'pen' ? 'Penalty' : 'Race control'}</span><strong>${escapeHtml(big)}</strong><small>${escapeHtml(small)}</small>`;
    el.hidden = false;
    void el.offsetWidth; el.classList.add('show');                  // restart the pop-in
    clearTimeout(calloutTimer);
    calloutTimer = setTimeout(() => { el.hidden = true; }, kind === 'pen' ? 4500 : 3200);
    setStatus(big + '. ' + small);
}

let statusTimer = null;
function setStatus(text) {
    $('hudStatus').textContent = text;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { $('hudStatus').textContent = ''; }, 2500);
}

// ---------- Rendering ----------
let dpr = 1, W = 0, H = 0;
let safeRight = 0;                     // a phone's notch when it's on the right (sideways): the picture in picture keeps clear
const safeProbe = TOUCH ? document.body.appendChild(Object.assign(document.createElement('div'), { hidden: true })) : null;
if (safeProbe) safeProbe.style.paddingRight = 'env(safe-area-inset-right)';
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
    if (safeProbe) safeRight = parseFloat(getComputedStyle(safeProbe).paddingRight) || 0;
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

function worldText(text, x, y, size, colour, camRot, weight = 700, outline = 0) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(-camRot); ctx.scale(1, -1);
    ctx.fillStyle = colour;
    ctx.font = `${weight} ${size}px "Titillium Web", sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (outline) { ctx.lineWidth = outline; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)'; ctx.strokeText(text, 0, 0); }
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
    const lines = visible.filter(sh => sh.l && sh.k !== 'coaster' && sh.k !== 'pier' && !sh.pit);   // (the game draws its own pit lane)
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
    // The pit lane, its limiter lines and the garage boxes, over the map's buildings: the track is drawn
    // wider than life, so the real pit building sits where the garages are
    fillPoly(track.pitLane.garages, '#2b2b38');
    fillPoly(scenery.pits.lane, '#4a4a55');
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 0.3;
    for (const ln of track.pitLane.lines) { tracePath(ln, false); ctx.stroke(); }
    for (const b of track.pitLane.boxes) {
        ctx.globalAlpha = 0.5; fillPoly(b.poly, b.colour); ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 0.2; ctx.stroke();
    }
    // Run-off areas outside corners: gravel, asphalt, or painted. Where the real gravel traps are in the map
    // data, these are tarmac and the traps show where they really are.
    const asphaltRunoff = theme.runoff === 'asphalt' || (scenery.real.gravel || 0) >= 6;
    for (const r of scenery.runoffs) {
        // (a long run-off, like the lot round the Sphere, can have both ends off screen: check along it)
        let seen = false;
        for (let i = r.a; i <= r.b + 40 && !seen; i += 40) { const k = (Math.min(i, r.b) % n + n) % n; seen = inView(x[k], y[k], 300); }
        if (!seen) continue;
        const { side } = r;
        const poly = [];
        for (let i = r.a - 4; i < r.b + 4; i++) { const k = (i + n) % n; const w = side > 0 ? wl[k] : wr[k]; poly.push([x[k] + side * nx[k] * (w - 0.5), y[k] + side * ny[k] * (w - 0.5)]); }
        for (let i = r.b + 3; i >= r.a - 4; i--) {
            const k = (i + n) % n; const w = side > 0 ? wl[k] : wr[k]; const taper = Math.min(1, Math.min(i - (r.a - 4), (r.b + 3) - i) / 4);
            // never past the barrier: on a street circuit the wall is often right on the kerb
            const room = Math.max(-0.5, (side > 0 ? track.barL[k] : track.barR[k]) - w - 0.4), d = r.zone ? room : Math.min(12 * taper, room);
            poly.push([x[k] + side * nx[k] * (w + d), y[k] + side * ny[k] * (w + d)]);
        }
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
    if (c.isSC) drawSafetyCar(ctx);
    else if (spriteReady(c.image)) ctx.drawImage(c.image, -1.2, -3.0, 2.4, 6.0);
    else drawVectorCar(ctx, c.colours);
    if (c.hitFlash > 0) { ctx.fillStyle = `rgba(255,120,60,${c.hitFlash})`; ctx.fillRect(-1.1, -2.9, 2.2, 5.8); }
    ctx.restore();
}

/** The safety car: a silver GT with its light bar going. The front is -y here, like the sprites. */
function drawSafetyCar(g) {
    g.fillStyle = '#c9ccd6'; g.strokeStyle = '#1e1e2a'; g.lineWidth = 0.12;
    g.beginPath(); g.roundRect(-1.0, -2.4, 2.0, 4.8, 0.6); g.fill(); g.stroke();
    g.fillStyle = '#2a2f3d'; g.beginPath(); g.roundRect(-0.8, -1.0, 1.6, 2.1, 0.35); g.fill();      // glasshouse
    g.fillStyle = '#c9ccd6'; g.fillRect(-0.7, -0.55, 1.4, 1.2);                                     // roof
    const on = Math.floor(performance.now() / 220) % 2;
    g.fillStyle = on ? '#ffb000' : '#6a4a00'; g.fillRect(-0.65, -0.35, 0.6, 0.32);
    g.fillStyle = on ? '#6a4a00' : '#ffb000'; g.fillRect(0.05, -0.35, 0.6, 0.32);
    g.fillStyle = '#ffffff'; g.fillRect(-0.85, -2.35, 0.45, 0.2); g.fillRect(0.4, -2.35, 0.45, 0.2);   // headlights
}

function render(track, now) {
    const me = state.player, focus = state.camFixed || state.watchCar || me;   // (TV camera spot, or watching another car)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const av = Math.abs(focus.v);
    // The camera looks up the road: at speed it zooms out and moves the car down the screen (or, in
    // the north-up view, leads it), so a braking zone comes into view a couple of seconds early.
    // Zoom is relative to the window height so a small window doesn't mean less road to see.
    const k = 1 - Math.exp(-5 * Math.min(0.1, (now - lastRender) / 1000));
    lastRender = now;
    const speedK = Math.min(1, av / 80);
    const zoomTarget = state.overview ? state.overview.zoom : baseZoom * clamp(H / 900, 0.55, 1.6) * (1 - 0.3 * speedK) * (state.camZoomK || 1);
    zoom += (zoomTarget - zoom) * k;
    const turning = rotateCam && !state.camNorthUp;                   // (the TV feed is north-up; onboards turn with the car)
    camAnchor += ((turning && !state.overview ? 0.62 + 0.16 * speedK : 0.5) - camAnchor) * k;
    const [vx, vy] = carVel(focus), lead = turning ? 0 : Math.min(av * 0.45, 0.3 * Math.min(W, H) / zoom);
    camLead[0] += ((av > 1 ? vx / av : 0) * lead - camLead[0]) * k;
    camLead[1] += ((av > 1 ? vy / av : 0) * lead - camLead[1]) * k;
    // (state.overview: a debug camera for comparing a whole circuit with a satellite photo, north up)
    // A cut between cars glides across instead of jumping (the offset dies away over a second)
    const off = state.camOff;
    if (off) { const d = Math.exp(-2 * Math.min(0.1, k ? (now - (off.t ?? now)) / 1000 : 0)); off.t = now; off.x *= d; off.y *= d; off.h = wrapAngle(off.h) * d; if (Math.abs(off.x) + Math.abs(off.y) < 0.2) state.camOff = null; }
    const camX = state.overview ? state.overview.x : focus.x + camLead[0] + (off ? off.x : 0), camY = state.overview ? state.overview.y : focus.y + camLead[1] + (off ? off.y : 0);
    const camRot = turning && !state.overview ? Math.PI / 2 - focus.h - (off ? off.h : 0) : 0;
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
    for (const c of state.cars) if (!c.isPlayer && !c.cleared) drawCar(c, c.out ? 0.55 : 1);
    if (state.scCar) drawCar(state.scCar, 1);
    if (!me.spectator) drawCar(me, 1);
    drawBlimpOver(track, camX, camY, viewRadius, now);
    // Name tags over AI cars
    for (const c of state.cars) if (!c.isPlayer && !c.cleared && Math.hypot(c.x - camX, c.y - camY) < viewRadius) worldText(driverCode(c.name), c.x, c.y, 2.2, '#fff', camRot, 900);
    const sc = state.scCar;
    if (sc && Math.hypot(sc.x - camX, sc.y - camY) < viewRadius) worldText('SC', sc.x, sc.y, 2.2, '#ffcc00', camRot, 900);
    ctx.restore();
    // Paper grain and a soft vignette over the whole drawing
    ctx.globalAlpha = 0.07; ctx.fillStyle = grainFill; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.hypot(W, H) * 0.6);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    if (state.pip) fenced(() => drawPip(track, now));   // (it stays on the clean feed too: a tap hides the graphics, not the second camera)
    if (broadcast) fenced(() => drawReplay(track));
    drawMinimap(track);
}

/** Where the picture in picture goes: [x, y, w, h]. On a phone it's tucked into the top right corner, as big as the
 *  graphics round it allow (race-mobile.css lays them out around it with the same sizes: 28vw sideways, 44vw upright). */
function pipRect() {
    const w = TOUCH ? clamp(W * (W > H ? 0.28 : 0.44), 150, 270) : clamp(W * 0.34, 300, 560), h = Math.round(w * 0.6);
    return [W - w - (TOUCH ? Math.max(8, safeRight) : 16), TOUCH ? (W > H ? 8 : 84) : 16, w, h];
}
const PIP_ZOOM = TOUCH ? 1.8 : 1;   // a phone's mini player is a few inches wide: closer in, so the cars read

/**
 * The replay window, just under the PiP and the same width: [x, y, w, h, bar], bar being the height of its buttons
 * underneath. Shorter where the screen is (a phone on its side), and never down into the map and camera bar. With
 * no PiP on screen it glides up into the PiP's place (replayTop: where it is on the way).
 */
let replayTop = null;
function replayRect() {
    const [x, py, w, ph] = pipRect(), side = TOUCH && W > H;
    const gap = TOUCH ? 6 : 10, bar = TOUCH ? (side ? 40 : 44) : 40, below = py + ph + gap;
    const room = H - below - bar - (TOUCH ? (side ? 52 : 150) : 210);
    return [x, replayTop ?? below, w, Math.round(Math.max(64, Math.min(w * (side ? 0.5 : 0.6), room))), bar, state.pip ? below : py];
}

/** The broadcast's replay (race-replay.js keeps the clip): the cars as they were, drawn like the PiP, labelled REPLAY. */
let replayBox = '', replayZoom = 0;
function drawReplay(track) {
    const v = broadcast.replay.view(performance.now()), panel = $('bcReplay');
    if (!v) { replayTop = null; return; }
    let [x0, y0, w, h, bar, to] = replayRect();
    y0 = replayTop = replayTop == null || Math.abs(to - replayTop) < 0.5 ? to : replayTop + (to - replayTop) * 0.15;
    const box = `${x0},${Math.round(y0 + h)},${w},${bar}`;
    if (box !== replayBox) { replayBox = box; Object.assign(panel.style, { left: x0 + 'px', top: y0 + h + 'px', width: w + 'px', height: bar + 'px' }); }
    // In close, but out far enough for all the cars in it (span: how far they are from the middle), easing between
    const zt = Math.min(5 * PIP_ZOOM, Math.max(1, h * 0.42 / (v.span + 7)));
    const z = replayZoom = v.snap || !replayZoom ? zt : replayZoom + (zt - replayZoom) * 0.06;
    const vr = Math.hypot(w, h) / 2 / z;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x0, y0, w, h, 10); ctx.clip();
    ctx.fillStyle = '#5aa84a'; ctx.fillRect(x0, y0, w, h);
    ctx.translate(x0 + w / 2, y0 + h / 2);
    ctx.scale(1, -1);
    ctx.scale(z, z);
    ctx.translate(-v.x, -v.y);
    drawTrack(track, v.x, v.y, 0, vr);
    for (const o of v.cars) if (o.seen && Math.hypot(o.x - v.x, o.y - v.y) < vr + 10) drawCar(o, o.out ? 0.55 : 1);
    for (const o of v.cars) if (o.seen && !o.isSC && Math.hypot(o.x - v.x, o.y - v.y) < vr) worldText(driverCode(o.name), o.x, o.y + (TOUCH ? 2 + 4 / z : 0), (TOUCH ? 5 : 9) / z, '#fff', 0, TOUCH ? 800 : 900, TOUCH ? 1.5 / z : 0);
    ctx.restore();
    ctx.save();
    // A touch of the old film: darker edges, so it reads as not live
    const vg = ctx.createRadialGradient(x0 + w / 2, y0 + h / 2, h * 0.35, x0 + w / 2, y0 + h / 2, w * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.beginPath(); ctx.roundRect(x0, y0, w, h, 10); ctx.fillStyle = vg; ctx.fill();
    ctx.strokeStyle = '#ffcc00'; ctx.lineWidth = 2; ctx.stroke();
    // The progress along the bottom
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(x0 + 6, y0 + h - 7, w - 12, 3);
    ctx.fillStyle = '#ffcc00'; ctx.fillRect(x0 + 6, y0 + h - 7, (w - 12) * Math.min(1, v.progress), 3);
    // REPLAY, what it is, and the speed when it's slowed down
    const [fs, pad, bh] = TOUCH ? [10, 6, 17] : [13, 10, 22];
    ctx.font = `900 ${fs}px "Titillium Web", sans-serif`; ctx.textBaseline = 'middle';
    const slow = v.speed < 1 ? (v.speed === 0.5 ? '½×' : '¼×') : '';
    const tagW = ctx.measureText('REPLAY').width + 14;
    ctx.fillStyle = '#ffcc00'; ctx.fillRect(x0 + pad, y0 + pad, tagW, bh);
    ctx.fillStyle = '#111'; ctx.fillText('REPLAY', x0 + pad + 7, y0 + pad + bh / 2);
    if (slow) {
        const sw = ctx.measureText(slow).width + 12;
        ctx.fillStyle = '#e10600'; ctx.fillRect(x0 + w - pad - sw, y0 + pad, sw, bh);
        ctx.fillStyle = '#fff'; ctx.fillText(slow, x0 + w - pad - sw + 6, y0 + pad + bh / 2);
    }
    ctx.font = `800 ${fs - 1}px "Titillium Web", sans-serif`;
    let label = (v.tag + ' · ' + v.title).toUpperCase();
    const room = w - pad * 2 - 14;
    while (label.length > 4 && ctx.measureText(label).width > room) label = label.slice(0, -2) + '…';
    const lw = ctx.measureText(label).width + 14, ly = y0 + h - pad - bh - 6;
    ctx.fillStyle = 'rgba(13,13,20,0.82)'; ctx.fillRect(x0 + pad, ly, lw, bh);
    ctx.fillStyle = '#fff'; ctx.fillText(label, x0 + pad + 7, ly + bh / 2);
    ctx.restore();
}

/** Picture in picture (the broadcast's mini player): a small window following one car, top right. */
function drawPip(track, now) {
    const p = state.pip, [x0, y0, w, h] = pipRect();
    const c = p.car || p, z = (p.z || 5.5) * PIP_ZOOM;   // (a car, or a spot with its own zoom)
    const vr = Math.hypot(w, h) / 2 / z;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x0, y0, w, h, 10); ctx.clip();
    ctx.fillStyle = '#5aa84a'; ctx.fillRect(x0, y0, w, h);
    ctx.translate(x0 + w / 2, y0 + h / 2);
    ctx.scale(1, -1);
    ctx.scale(z, z);
    ctx.translate(-c.x, -c.y);
    drawTrack(track, c.x, c.y, 0, vr);
    for (const o of state.cars) if (!o.spectator && !o.cleared && Math.hypot(o.x - c.x, o.y - c.y) < vr + 10) drawCar(o, o.out ? 0.55 : 1);
    if (state.scCar) drawCar(state.scCar, 1);
    // Names a readable size whatever the zoom. On a phone: small, outlined so they still read, and just above the car, not over it
    for (const o of state.cars) if (!o.spectator && !o.cleared && Math.hypot(o.x - c.x, o.y - c.y) < vr) worldText(driverCode(o.name), o.x, o.y + (TOUCH ? 2 + 4 / z : 0), (TOUCH ? 5 : 10) / z, '#fff', 0, TOUCH ? 800 : 900, TOUCH ? 1.5 / z : 0);   // (small: the cars show)
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(x0, y0, w, h, 10); ctx.stroke();
    // the label: a smaller tag on a phone, so it doesn't hide the picture
    const [fs, pad, bh] = TOUCH ? [10, 6, 17] : [13, 10, 22];
    ctx.font = `900 ${fs}px "Titillium Web", sans-serif`; ctx.textBaseline = 'middle';
    let label = state.pip.label.toUpperCase();
    if (TOUCH) while (label.length > 4 && ctx.measureText(label).width > w - 34) label = label.slice(0, -2) + '…';
    ctx.fillStyle = '#e10600'; ctx.fillRect(x0 + pad, y0 + pad, ctx.measureText(label).width + 14, bh);
    ctx.fillStyle = '#fff';
    ctx.fillText(label, x0 + pad + 7, y0 + pad + bh / 2);
    ctx.restore();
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
    // The circuit: a bright line on a dark casing, so it reads on the night tracks too
    g.lineJoin = 'round';
    g.beginPath();
    for (let i = 0; i < track.n; i += 2) { const [px, py] = map(track.x[i], track.y[i]); i ? g.lineTo(px, py) : g.moveTo(px, py); }
    g.closePath();
    g.lineWidth = 13; g.strokeStyle = 'rgba(0,0,0,0.65)'; g.stroke();
    g.lineWidth = 8; g.strokeStyle = '#e6e6ef'; g.stroke();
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
    for (const c of state.cars) if (!c.isPlayer && !c.cleared) dot(c.x, c.y, c.colours[0], 3);
    if (state.scCar) dot(state.scCar.x, state.scCar.y, '#ffb000', 3.5);
    if (!state.player.spectator) dot(state.player.x, state.player.y, '#e10600', 4.5);
    else if (state.watchCar) dot(state.watchCar.x, state.watchCar.y, '#fff', 4.5);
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
    const racing = state.mode === 'race' && state.phase !== 'quali' && state.phase !== 'qualiDone';
    $('hudTime').classList.toggle('invalid', timed() && lap.running && !lap.valid);
    $('hudSpeed').textContent = Math.round(Math.abs((state.watchCar || me).v) * 3.6);   // (watching after a DNF: that car's speed)
    $('hudLast').textContent = fmtTime(lap.last);
    $('hudBest').textContent = state.mode === 'timetrial' ? fmtTime(best && best.time) : fmtTime(state.phase === 'quali' ? state.quali.best : me.bestLap);
    $('hudTarget').textContent = state.mode === 'timetrial' && best ? (best.car === playerSpecKey ? 'this car' : (CAR_SPECS[best.car]?.name || 'another car')) : '—';
    if (state.watchCar) { const w = state.watchCar; $('watchName').textContent = w.name; $('watchPos').textContent = `P${sessionPositions().indexOf(w) + 1}`; }
    $('hudTow').hidden = !(me.tow > 0.08);
    $('hudBoost').hidden = !me.boost;
    if (racing && !me.retired && !me.spectator && now - (blueShown || 0) > 2600 && lapperBehind(me, state.cars, track, 90)) {
        blueShown = now;
        setStatus('🔵 Blue flag: a leader is lapping you, let them by');
    }
    const dmg = $('hudDamage');
    dmg.textContent = me.damage > 0.005 ? `Damage ${Math.round(me.damage * 100)}%` : '';
    dmg.className = 'hud-damage' + (me.damage > 0.5 ? ' bad' : me.damage > 0.2 ? ' warn' : '');
    // Tyres and the pit call
    const ty = $('hudTyre');
    const tyreHtml = racing && me.tyre ? `<span class="tyre-dot" style="--c:${COMPOUNDS[me.tyre].colour}">${me.tyre}</span>`
        + (state.tyreWear ? `<span>${Math.max(0, Math.round((1 - me.wear) * 100))}%</span>` : '')
        + (me.pit ? '<b class="box">PIT LANE</b>' : me.boxPlan ? `<b class="box">BOX · ${COMPOUNDS[me.boxFit].name}</b>` : '') : '';
    if (ty.dataset.html !== tyreHtml) { ty.innerHTML = tyreHtml; ty.dataset.html = tyreHtml; }
    // Flags: safety car, red, and a moment of green when it's over
    const flag = $('flag');
    const yellow = (state.yellows || [])[0];
    const flagNow = !racing ? null : state.red ? ['red', 'Red flag'] : state.sc
        ? ['sc', state.sc.phase === 'out' ? (state.sc.reason === 'debris' ? 'Safety car · debris' : 'Safety car') : state.sc.phase === 'in' ? 'Safety car in this lap' : 'Restart: no overtaking till the line']
        : state.vsc ? ['sc', state.vsc.phase === 'ending' ? 'VSC ending' : 'Virtual safety car']
        : now < state.greenUntil ? ['green', 'Green flag']
        : yellow ? ['sc', 'Yellow flag · ' + yellow.label] : null;
    flag.hidden = !flagNow;
    if (flagNow && flag.textContent !== flagNow[1]) { flag.className = 'flag-banner ' + flagNow[0]; flag.textContent = flagNow[1]; }
    // Just under the lap timer, however tall that is just now (sector times, a penalty line): never behind it.
    // (The broadcast has its own place for it, in its CSS)
    if (flagNow && !broadcast) {
        const box = document.querySelector('.hud-top-centre'), host = flag.offsetParent;
        if (box && host) {
            const top = Math.round(box.getBoundingClientRect().bottom - host.getBoundingClientRect().top + 8) + 'px';
            if (flag.style.top !== top) flag.style.top = top;
        }
    } else if (flag.style.top) flag.style.top = '';
    if (racing) {
        const order = sessionPositions();
        $('hudLap').textContent = `${clamp(me.laps + 1, 1, state.laps)}/${state.laps}`;
        $('hudPos').textContent = `P${order.indexOf(me) + 1}/${order.length}`;
        $('hudPos').hidden = false;
        const pen = $('hudPen'), penText = me.penalty ? `⚠ ${me.penalty / 1000} s penalty` : '';
        if (pen.textContent !== penText) { pen.textContent = penText; pen.hidden = !penText; }
    } else if (state.phase === 'quali') {
        const q = state.quali;
        $('hudLap').textContent = lap.number ? `Q${Math.min(lap.number, q.laps)}/${q.laps}` : 'OUT';
        $('hudPos').textContent = q.best ? `P${1 + q.times.filter(t => t.time < q.best).length}/${q.times.length + 1}` : 'NO TIME';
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
    } else if (state.phase === 'running' && now - state.goAt < 900 && state.mode === 'race') {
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
    return '+' + (Math.max(0, tB - tA) / 1000).toFixed(3);       // (never negative: pit stops and the safety car shuffle the order)
}

function updateTower(now) {
    const tower = $('tower');
    if (state.phase === 'quali' || state.phase === 'qualiDone') {
        const q = state.quali;
        const rows = [...q.times, { code: 'YOU', colour: playerColours[0], time: q.best, me: true }].sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity));
        const pole = rows[0].time;
        $('towerTitle').textContent = 'Qualifying';
        $('towerSub').textContent = lap.number ? `Lap ${Math.min(lap.number, q.laps)} of ${q.laps}` : 'Out lap';
        $('towerList').innerHTML = rows.map((r, k) => `<li class="${r.me ? 'me' : ''}">
                <span class="t-pos">${k + 1}</span><span class="t-bar" style="background:${r.colour}"></span>
                <span class="t-code">${r.code}</span><span class="t-tyre"></span>
                <span class="t-gap">${r.time == null ? '—' : k === 0 ? fmtTime(r.time) : '+' + ((r.time - pole) / 1000).toFixed(3)}</span>
                <span class="t-lap"></span>
            </li>`).join('');
    } else if (state.mode === 'race') {
        const order = sessionPositions();
        const fastest = order.reduce((b, c) => (c.bestLap && (!b || c.bestLap < b.bestLap)) ? c : b, null);
        $('towerTitle').textContent = 'Race';
        $('towerSub').textContent = `Lap ${clamp((state.player.spectator ? (order[0] || state.player) : state.player).laps + 1, 1, state.laps)} of ${state.laps}`;
        $('towerList').innerHTML = order.map((c, k) => {
            const gap = c.retired ? 'OUT' : c.pit ? 'PIT' : k === 0 ? (c.finished ? 'WINNER' : 'LEADER') : c.finished ? '+' + ((c.finishTime - order[0].finishTime) / 1000).toFixed(3) : gapBetween(c, order[k - 1], state.track);
            return `<li class="${c.isPlayer ? 'me' : ''}${c === state.watchCar && state.player.spectator ? ' focus' : ''}${c === fastest ? ' fastest' : ''}${c.pit ? ' pit' : ''}">
                <span class="t-pos">${k + 1}</span><span class="t-bar" style="background:${c.colours[0]}"></span>
                <span class="t-code">${driverCode(c.name)}${c.penalty ? `<b class="t-pen">+${c.penalty / 1000}s</b>` : ''}</span><span class="t-tyre" style="--c:${c.tyre ? COMPOUNDS[c.tyre].colour : 'transparent'}">${c.tyre || ''}</span>
                <span class="t-gap">${gap}</span>
                <span class="t-lap">${c.lastLap ? fmtTime(c.lastLap).slice(0, -1) : ''}</span>
            </li>`;
        }).join('');
    } else {
        $('towerTitle').textContent = 'Laps';
        $('towerSub').textContent = best ? `Best ${fmtTime(best.time)}` : 'No best yet';
        const logs = state.lapLog.slice(-12).reverse();
        const bestT = Math.min(...state.lapLog.map(l => l.time), Infinity);
        $('towerList').innerHTML = (lap.running ? `<li class="live"><span class="t-pos">L${lap.number}</span><span class="t-code">live</span><span class="t-tyre"></span><span class="t-gap">${fmtTime(lap.elapsed)}</span><span class="t-lap"></span></li>` : '')
            + logs.map(l => `<li class="${l.time === bestT ? 'fastest' : ''}">
                <span class="t-pos">L${l.n}</span><span class="t-code"></span><span class="t-tyre"></span>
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
    command(e.key, e.repeat);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));

/** One key press, from the keyboard or a touch button standing in for it (holding the pedals and the wheel is readInput's). */
function command(key, repeat = false) {
    const e = { key, repeat };
    if (e.key === 'Escape') toggleMenu();
    if (state.watchCar && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) watchRace(e.key === 'ArrowLeft' ? -1 : 1);
    if (e.key.toLowerCase() === 'r' && !e.repeat && state.track && state.driving && timed()) {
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
    // Pit calls: P to box this lap (or call it off), 1/2/3 for which tyres; Q ends qualifying
    const racingNow = state.driving && state.mode === 'race' && state.phase === 'running' && !state.player.retired && !state.player.finished;
    if (e.key.toLowerCase() === 'p' && !e.repeat && racingNow && !state.player.pit && state.track.pitLane) {
        const me = state.player;
        me.boxPlan = !me.boxPlan;
        if (me.boxPlan) {
            me.boxFit = state.tyreWear ? pickCompound(state.laps - (me.laps + me.p.s / state.track.L)) : me.tyre;
            setStatus(`📻 Box, box! ${COMPOUNDS[me.boxFit].name}s ready${state.tyreWear ? (TOUCH ? ' (S/M/H to change)' : ' (1/2/3 to change)') : ''}`);
        } else setStatus('📻 Stay out, stay out');
    }
    if (['1', '2', '3'].includes(e.key) && state.player && state.player.boxPlan && state.tyreWear) {
        state.player.boxFit = 'SMH'[+e.key - 1];
        setStatus(`📻 Copy. ${COMPOUNDS[state.player.boxFit].name}s`);
    }
    if (e.key.toLowerCase() === 'q' && !e.repeat && state.driving && state.phase === 'quali') endQuali();
    if (e.key === '+' || e.key === '=') baseZoom = clamp(baseZoom * 1.15, 4, 18);
    if (e.key === '-') baseZoom = clamp(baseZoom / 1.15, 4, 18);
}

// ---------- Touch: phones and tablets (a mouse-and-keyboard screen never sees any of this) ----------
const touchUI = $('touch');
const tilt = { on: false, steer: 0, live: false };     // tilt-to-steer: the phone is the wheel
let gfxOff = false;                                    // the broadcast's clean feed: a tap on the track hides the graphics
if (TOUCH) setupTouch();

function setupTouch() {
    touchUI.hidden = false;
    document.body.classList.add('has-touch');
    // The wheel and the pedals: a pad holds its key while a finger is on it, and a finger can slide
    // from one pad to its neighbour (left to right, brake to gas) without lifting
    for (const zone of touchUI.querySelectorAll('.tc-zone')) {
        const pads = [...zone.querySelectorAll('[data-key]')], fingers = new Map();
        const nearest = (x, y) => {
            let best = null, bd = Infinity;
            for (const b of pads) {
                const r = b.getBoundingClientRect(), d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
                if (d < bd) { bd = d; best = b; }
            }
            return best;
        };
        const sync = () => {
            const on = new Set(fingers.values());
            for (const b of pads) { b.classList.toggle('held', on.has(b)); if (on.has(b)) keys.add(b.dataset.key); else keys.delete(b.dataset.key); }
        };
        zone.addEventListener('pointerdown', e => { if (!e.target.closest('[data-key]')) return; e.preventDefault(); fingers.set(e.pointerId, nearest(e.clientX, e.clientY)); sync(); });
        zone.addEventListener('pointermove', e => { if (fingers.has(e.pointerId)) { fingers.set(e.pointerId, nearest(e.clientX, e.clientY)); sync(); } });
        for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(ev, e => { if (fingers.delete(e.pointerId)) sync(); });
    }
    // The other keys as buttons: menu, reset (or a push back on in a race), box, tyres, end qualifying, camera
    touchUI.addEventListener('click', e => {
        const b = e.target.closest('[data-cmd]');
        if (!b) return;
        command(b.dataset.cmd);
        if (b.dataset.cmd === 'c') setStatus(rotateCam ? 'Camera: turns with the car' : 'Camera: north up');
    });
    touchUI.addEventListener('contextmenu', e => e.preventDefault());
    // Two fingers on the track: zoom
    const pts = new Map();
    let pinch = null;
    const spread = () => { const [a, b] = [...pts.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; };
    canvas.addEventListener('pointerdown', e => { if (state.building) return; pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) pinch = { d: spread(), z: baseZoom }; });
    canvas.addEventListener('pointermove', e => {
        if (!pts.has(e.pointerId)) return;
        pts.set(e.pointerId, [e.clientX, e.clientY]);
        if (pinch && pts.size === 2) baseZoom = clamp(pinch.z * spread() / pinch.d, 4, 18);
    });
    for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; });
    // One quick tap on the track while watching the broadcast: the graphics go (a clean feed), another brings them back
    let tap = null, armed = false;                     // (armed: the next tap is for full screen, below)
    // Left alone for a few seconds, the broadcast's camera bar slides away (body.bc-idle); the next touch anywhere
    // brings it back, and that touch does nothing else
    let idleTimer = 0, woke = false;
    const wake = () => {
        woke = document.body.classList.contains('bc-idle');
        document.body.classList.remove('bc-idle');
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => { if (broadcast && $('bcStand').hidden) document.body.classList.add('bc-idle'); else wake(); }, 4500);
    };
    window.addEventListener('pointerdown', wake, true);
    wake();
    canvas.addEventListener('pointerdown', e => { tap = pts.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; });
    canvas.addEventListener('pointerup', e => {
        const ok = tap && performance.now() - tap.t < 350 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 12;
        tap = null;
        if (!ok || armed || woke || !broadcast || !document.body.classList.contains('playing')) return;
        gfxOff = !gfxOff;
        document.body.classList.toggle('gfx-off', gfxOff);
        $('bcTip').hidden = true;
    });
    // The timing tower shows the top three and the cars that matter (yours, the one on camera); a tap lists them all
    $('tower').addEventListener('click', () => $('tower').classList.toggle('full'));
    // Full screen when the lights go out: no browser bars in the way (where the phone allows it; not iPhone Safari)
    const full = () => { if (document.fullscreenEnabled && !document.fullscreenElement) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); };
    // On a phone, turning it sideways makes the game the whole screen and upright again puts it back. A page may only
    // go full screen from a tap, so turning arms it and the next tap on the game does it. iPhone Safari has no full
    // screen at all: there the page fills the viewport itself (body.fake-full). Leaving full screen by hand while
    // still sideways is respected until the phone is next turned. (On the click: that's the touch event a browser
    // counts as the user's say-so.)
    // A hint says so: "tap for full screen" while armed; on an iPhone (no full screen in Safari) how to get the real
    // thing, from the Home Screen, once per visit.
    const sideways = matchMedia('(orientation: landscape)'), hint = $('fsHint');
    const homeApp = navigator.standalone || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
    let iosHinted = false;
    const showHint = () => {
        if (armed) { hint.className = 'fs-hint'; hint.textContent = '⛶ Tap for full screen'; hint.hidden = false; }
        else if (sideways.matches && !document.fullscreenEnabled && !homeApp && !iosHinted) {
            iosHinted = true;
            hint.className = 'fs-hint ios'; hint.textContent = 'Full screen on iPhone: Share ⬆ → Add to Home Screen'; hint.hidden = false;
        } else if (!hint.classList.contains('ios') || !sideways.matches) hint.hidden = true;
    };
    const turned = () => {
        const wide = sideways.matches;
        armed = wide && document.fullscreenEnabled && !document.fullscreenElement;
        document.body.classList.toggle('fake-full', wide && !document.fullscreenEnabled);
        if (wide && !document.fullscreenEnabled) scrollTo(0, 0);
        if (!wide && document.fullscreenElement) document.exitFullscreen().catch(() => {});
        showHint();
    };
    if (Math.min(screen.width, screen.height) <= 540) {          // a phone (not a tablet)
        sideways.addEventListener('change', turned);
        turned();
        window.addEventListener('click', () => {
            if (!armed || !sideways.matches || !document.body.classList.contains('playing')) return;
            armed = false;
            full();
            showHint();
        }, true);
        document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) armed = false; showHint(); });
    }
    for (const id of ['driveBtn', 'againBtn']) $(id).addEventListener('click', full);
    if (document.fullscreenEnabled) {
        const fs = $('bcFull');
        fs.hidden = false;
        fs.addEventListener('click', () => document.fullscreenElement ? document.exitFullscreen().catch(() => {}) : full());
    }
    $('bcPauseBtn').hidden = false;
    $('bcPauseBtn').addEventListener('click', () => toggleMenu());
    for (const el of document.querySelectorAll('[data-touch-text]')) el.textContent = el.dataset.touchText;
    // Steering: the buttons, or tilt the phone like a wheel
    const seg = $('steerSeg');
    $('steerOpt').hidden = false;
    let probe = null;
    const setSteer = async mode => {
        const ask = window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission;      // iOS asks first
        if (mode === 'tilt' && ask) { try { if (await DeviceOrientationEvent.requestPermission() !== 'granted') mode = 'buttons'; } catch { mode = 'buttons'; } }
        tilt.on = mode === 'tilt';
        touchUI.classList.toggle('tilt', tilt.on);
        seg.querySelectorAll('[data-steer]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.steer === mode)));
        writeJSON('f1hub.steer', mode);
        clearTimeout(probe);
        if (tilt.on && !tilt.live) probe = setTimeout(() => { if (!tilt.live) { setSteer('buttons'); $('menuHint').textContent = 'No tilt sensor on this device: steering with the buttons'; } }, 1500);
    };
    seg.addEventListener('click', e => { const b = e.target.closest('[data-steer]'); if (b) setSteer(b.dataset.steer); });
    window.addEventListener('deviceorientation', e => {
        if (e.beta == null || e.gamma == null) return;
        tilt.live = true;
        // Which way is up, in the plane of the screen: how far the screen leans off level is the steering angle
        const b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180, a = (screen.orientation ? screen.orientation.angle : window.orientation || 0) * Math.PI / 180;
        const ux = -Math.sin(g) * Math.cos(b), uy = Math.sin(b);
        const roll = Math.asin(clamp(ux * Math.cos(a) - uy * Math.sin(a), -1, 1)) * 180 / Math.PI;
        tilt.steer = Math.abs(roll) < 2 ? 0 : clamp((roll - Math.sign(roll) * 2) / 20, -1, 1);   // full lock at 22°
    });
    if (readJSON('f1hub.steer', 'buttons') === 'tilt' && !(window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission)) setSteer('tilt');
}

/** Touch buttons that only make sense some of the time, and the page chrome out of the way while driving. */
function syncTouch() {
    const me = state.player, live = state.driving && me && !me.spectator;
    const racing = live && state.mode === 'race' && state.phase === 'running' && !me.retired && !me.finished;
    const show = (sel, on) => { const el = touchUI.querySelector(sel); if (el.hidden === on) el.hidden = !on; };
    show('[data-cmd="r"]', !!live && (timed() || racing));
    show('[data-cmd="p"]', racing && !me.pit && !!state.track.pitLane);
    show('.tc-tyres', racing && !!me.boxPlan && state.tyreWear);
    show('[data-cmd="q"]', !!live && state.phase === 'quali');
    if (me) {
        touchUI.querySelector('[data-cmd="p"]').classList.toggle('on', !!me.boxPlan);
        for (const t of touchUI.querySelectorAll('.tc-tyres [data-cmd]')) t.classList.toggle('on', 'SMH'[+t.dataset.cmd - 1] === me.boxFit);
    }
    touchUI.classList.toggle('off', !live || !!state.watchCar || !!state.spectate || !!(me && (me.retired || me.finished)));
    document.body.classList.toggle('playing', !hud.hidden && menu.hidden && $('results').hidden && !state.building);
}
window.addEventListener('blur', () => keys.clear());
canvas.addEventListener('wheel', e => { if (!state.building) { baseZoom = clamp(baseZoom * (e.deltaY < 0 ? 1.1 : 0.9), 4, 18); e.preventDefault(); } }, { passive: false });

const STEER_RATE = 7;          // full lock per second from the keyboard; the same feel at 60 Hz or 144 Hz
function readInput(dt) {
    const locked = state.phase === 'countdown';
    input.throttle = !locked && (keys.has('w') || keys.has('arrowup')) ? 1 : 0;
    input.brake = !locked && (keys.has('s') || keys.has('arrowdown')) ? 1 : 0;
    const left = keys.has('a') || keys.has('arrowleft'), right = keys.has('d') || keys.has('arrowright');
    const target = tilt.on ? tilt.steer : left && !right ? 1 : right && !left ? -1 : 0;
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
    try { state.index = await (await fetch('/tracks/index.json?v=3')).json(); } catch { state.index = []; }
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

/** A circuit's centreline and scenery, fetched together (the boot starts this alongside the menu's own data). */
function fetchTrack(id) {
    return Promise.all([
        fetch(`/tracks/${id}.json?v=2`).then(r => r.json()),
        fetch(`/tracks/scenery/${id}.json?v=4`).then(r => r.ok ? r.json() : null).catch(() => null),
    ]);
}

async function selectTrackById(id, fetching) {
    const mine = readJSON(STORAGE.tracks, []).find(t => t.id === id);
    if (mine) return selectTrack({ ...mine, custom: true });
    // A change of circuit from the menu: the loading screen only if it's slow (no flash on a quick one)
    const slow = loader.up ? 0 : setTimeout(() => { loader.show('Loading the circuit…'); loaderCircuit(id); }, 300);
    try {
        const [def, scenery] = await (fetching || fetchTrack(id));
        def.scenery = scenery;
        loader.step(3, 'Building the track…');
        if (loader.up) await nextPaint();              // (let that show before the heavy lifting)
        selectTrack(def);
        loader.step(4);
        loaderCircuit(def.id, minimapBase && minimapBase.canvas.toDataURL());
        if (slow) { clearTimeout(slow); if (loader.up) loader.done(); }
    }
    catch (e) {
        $('menuHint').textContent = 'Could not load that circuit.';
        if (slow) { clearTimeout(slow); if (loader.up) loader.fail("Couldn't load that circuit. Check your connection and try again.", ['Pick another circuit', () => loader.hide()]); }
        else if (fetching) throw e;
    }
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
$('lapsSel').addEventListener('change', e => { state.laps = +e.target.value; syncGridUI(); });
// Grid: shuffled, set in qualifying, or the championship order. The player's slot only matters when it isn't qualifying.
state.gridOrder = readJSON('f1hub.gridOrder', 'shuffle');
$('orderSel').value = state.gridOrder;
$('orderSel').addEventListener('change', e => { state.gridOrder = e.target.value; writeJSON('f1hub.gridOrder', state.gridOrder); syncGridUI(); });
state.startTyre = readJSON('f1hub.startTyre', 'M');
$('tyreSel').value = state.startTyre;
$('tyreSel').addEventListener('change', e => { state.startTyre = e.target.value; writeJSON('f1hub.startTyre', state.startTyre); });
function syncGridUI() {
    $('gridLabel').hidden = state.gridOrder === 'quali';
    $('tyreLabel').hidden = state.laps < PIT.minLaps;
}
$('aiSel').addEventListener('change', e => { state.ai = e.target.value; });
state.grid = readJSON('f1hub.grid', 'back');
$('gridSel').value = state.grid;
$('gridSel').addEventListener('change', e => { state.grid = e.target.value; writeJSON('f1hub.grid', state.grid); });
syncGridUI();
$('driveBtn').addEventListener('click', () => { if (state.track) { state.quali = null; setupSession(); startDriving(); } });
$('drawBtn').addEventListener('click', () => {
    state.building = true; state.driving = false;
    menu.hidden = true; hud.hidden = true; builderPanel.hidden = false; $('tower').hidden = true;
    builder.stroke = []; builder.preview = null; builder.def = null; builder.reversed = false;
    rebuildPreview();
});
$('againBtn').addEventListener('click', () => {
    $('results').hidden = true;
    if (!(state.quali && state.quali.done && !state.quali.used)) state.quali = null;     // after qualifying: the race; after a race: a new weekend
    setupSession(); startDriving();
});
$('watchBtn').addEventListener('click', () => watchRace());
$('skipBtn').addEventListener('click', skipToResults);
$('watchSkip').addEventListener('click', skipToResults);
document.querySelectorAll('[data-watch]').forEach(b => b.addEventListener('click', () => watchRace(+b.dataset.watch)));
for (const id of ['dnfMenuBtn', 'watchMenu']) $(id).addEventListener('click', () => {
    state.watchCar = null; $('dnfPanel').hidden = true; $('watchBar').hidden = true;
    menu.hidden = false; state.driving = false; state.quali = null; renderTrackLists();
});
$('bcResume').addEventListener('click', () => toggleMenu());
$('bcSkip').addEventListener('click', () => skipBroadcast());
$('bcRestart').addEventListener('click', () => location.reload());
$('bcLeave').addEventListener('click', () => { location.href = '/season'; });
$('resultsMenuBtn').addEventListener('click', () => { $('results').hidden = true; menu.hidden = false; state.driving = false; state.quali = null; renderTrackLists(); });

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
    if (broadcast) {                                   // a broadcast has its own pause screen, not the race menu
        const p = $('bcPause');
        if (p.hidden) { p.hidden = false; state.driving = false; $('bcPauseSub').textContent = `${$('bcLap').textContent} · ${state.track.name}`; }
        else { p.hidden = true; startDriving(); }
        return;
    }
    if (menu.hidden) { menu.hidden = false; state.driving = false; renderTrackLists(); }
    else if (state.track) startDriving();
}

/** Broadcast: simulate the rest of the race flat out (the graphics catch up as it goes), then the podium. */
async function skipBroadcast() {
    $('bcPause').hidden = true;
    state.driving = false;
    $('bcSkipping').hidden = false;
    for (let guard = 0; guard < 4000 && !state.cars.every(c => c.spectator || c.finished || c.retired); guard++) {
        for (let k = 0; k < 60; k++) { timeWarp += 1000 / 60; tick(1 / 60, performance.now() + timeWarp, false); }
        broadcast.tick(performance.now() + timeWarp);
        if (guard % 10 === 9) await new Promise(r => requestAnimationFrame(r));     // let the page breathe
    }
    broadcast.tick(performance.now() + timeWarp);
    $('bcSkipping').hidden = true;
    state.driving = true;
}

// ---------- Main loop ----------
let lastFrame = performance.now();
let timeWarp = 0;                  // debug: __race.fastForward() runs the race ahead of the clock
/** One frame of driving: race control, the physics in 120 Hz sub-steps, timing. */
function tick(dt, now, hud = true) {
    if (state.phase === 'countdown' && now >= state.countdownEnd) {
        state.phase = 'running';
        state.goAt = now;                                       // (a restart after a red flag goes again from here)
        if (!state.raceStarted) { state.raceStart = now; state.raceStarted = true; }
    }
    readInput(dt);
    const track = state.track, racing = state.mode === 'race' && (state.phase === 'running' || state.phase === 'finished');
    if (racing) { state.order = sessionPositions(); for (const c of state.cars) { if (c.isAI) aiStrategy(c, track); updateBoost(c, track); } }
    if (state.mode === 'race' && state.phase === 'running') { raceControl(now); stewards(now); collisionVerdicts(now); }
    const field = state.scCar ? [...state.cars, state.scCar] : state.cars;
    const steps = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / steps;
    let p = null;
    for (let k = 0; k < steps; k++) {
        for (const c of field) { c.px = c.x; c.py = c.y; c.ph = c.h; }
        for (const c of field) {
            if (c.spectator) continue;
            if (racing) maybeEnterPit(c, track);
            if (c.pit) { const q = pitStep(c, track, h, now, field); if (c.isPlayer) p = q; continue; }
            if (c.isSC) scControl(c, track);
            else if (c.isAI && !c.retired) { if (state.phase !== 'countdown') aiControl(c, track, field, h, now); else c.ctrl.throttle = c.ctrl.brake = 0; }
            const q = stepVehicle(c, track, h, now);
            if (c.isPlayer) p = q;
        }
        resolveCollisions(field, now);
    }
    updateTow(state.cars, track);
    if (p && state.phase !== 'countdown' && state.phase !== 'qualiDone') timingStep(track, p, now);
    if (broadcast && hud) fenced(() => broadcast.tick(now));
    finishCheck(now);
    if (hud) updateHud(track, p, now);
    // After the player's race is over the rest of the field finishes theirs; keep the results up to date
    if (state.watchCar && !state.player.spectator) {                   // (after the player's DNF; a broadcast has its own)
        if (state.watchCar.retired) watchRace(1);
        if (state.cars.every(c => !c.isAI || c.finished || c.retired)) skipToResults();
    }
    if (state.spectate) {
        if (state.cars.every(c => !c.isAI || c.finished || c.retired)) { state.spectate = false; if (!$('results').hidden) showResults(); }
        else if (hud && !$('results').hidden && now - (state.resultsAt || 0) > 500) { state.resultsAt = now; showResults(); }
    }
}

/**
 * Something threw in a frame. The loop carries on regardless (one broken overlay mustn't freeze the race on the
 * loading screen, as it did on iPhone), and the first error of each kind shows in a small box, so a screenshot
 * says exactly what and where.
 */
const frameErrors = new Set();
/** Run one of the extras (the broadcast's director and graphics, the PiP, the replay): if it throws, the race goes on. */
function fenced(fn) { try { return fn(); } catch (e) { reportFrameError(e); } }
function reportFrameError(e) {
    const where = String(e && e.stack || '').split('\n').find(l => /\.js/.test(l)) || '';
    const msg = (e && e.message || String(e)) + (where ? ' @ ' + where.replace(/^.*\/js\//, '').replace(/[()]/g, '').trim() : '');
    if (frameErrors.has(msg)) return;
    frameErrors.add(msg);
    console.error('race: frame error', e);
    let box = document.getElementById('frameErr');
    if (!box) {
        box = Object.assign(document.createElement('div'), { id: 'frameErr' });
        box.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:99;padding:8px 10px;border-radius:8px;background:rgba(160,10,0,0.92);color:#fff;font:12px/1.35 monospace;white-space:pre-wrap;pointer-events:auto';
        box.addEventListener('click', () => box.remove());
        document.body.appendChild(box);
    }
    box.textContent = 'Something broke (tap to hide). Send this to the dev:\n' + [...frameErrors].slice(0, 4).join('\n');
}

function frame(now) {
    requestAnimationFrame(frame);                         // first: whatever happens below, the next frame comes
    try { frameBody(now); } catch (e) { reportFrameError(e); if (loader.up && state.driving) loader.done(); }
}
function frameBody(now) {
    if (TOUCH) syncTouch();
    now += timeWarp;
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    if (state.building) renderBuilder();
    else if (state.track && state.cars.length) {
        if (state.driving) {
            tick(dt, now);
            if (state.spectate) for (let k = 0; k < 11; k++) { timeWarp += dt * 1000; tick(dt, performance.now() + timeWarp, false); }   // 12x speed
            if (broadcast) for (let k = 1; k < (state.bcSpeed || 1); k++) { timeWarp += dt * 1000; tick(dt, performance.now() + timeWarp, false); }
        }
        render(state.track, now);
        if (loader.up && state.driving) loader.done();      // the race is on screen: away goes the loading screen
    }
}

loadPlayerCar();
// A season Grand Prix sent over from the season page: straight onto the grid, on TV
const broadcastGp = params.get('broadcast') ? readJSON('f1hub_live_gp', null) : null;
let broadcast = null;
/** The loading screen's circuit card: the name, country and length (and the map once it's built). */
function loaderCircuit(id, map) {
    const t = state.index.find(x => x.id === id) || (state.trackDef && state.trackDef.id === id && state.trackDef);
    if (!t) return;
    const built = state.track && state.trackDef && state.trackDef.id === id ? state.track : null;
    const meta = [t.country, built ? `${(built.L / 1000).toFixed(2)} km · ${built.corners.length} corners` : t.length ? `${(t.length / 1000).toFixed(2)} km` : ''].filter(Boolean).join(' · ');
    if (broadcastGp && id === broadcastGp.trackId) loader.circuit(broadcastGp.raceName, `${t.name} · ${meta}`, `📺 Live · Round ${broadcastGp.round}`, map);
    else loader.circuit(t.name, meta, 'Race', map);
}
const bootId = (broadcastGp && broadcastGp.trackId) || params.get('track') || 'silverstone';
// The circuit's files come down alongside the menu's (one wait on a phone's connection, not two)
const bootFetch = readJSON(STORAGE.tracks, []).some(t => t.id === bootId) ? null : fetchTrack(bootId);
bootFetch?.catch(() => {});
Promise.all([loadIndex().then(() => loaderCircuit(bootId)), loadDrivers()]).then(() => {
    loader.step(2, 'Loading the circuit…');
    return selectTrackById(bootId, bootFetch);
}).then(async () => {
    if (!state.track) throw new Error('no circuit');
    if (!broadcastGp) { loader.done(); return; }                // the menu's up: nothing else to wait for
    // (a season saved while the server was waking up had no teams: no cars, and a race that "finished" at once)
    if (!broadcastGp.entries || !broadcastGp.entries.length) {
        loader.fail('This Grand Prix has no cars on the grid. Open your season again: it will sort the line-up out.', ['← Back to my season', '/season']);
        return;
    }
    loader.step(4, 'Lining up the grid…');
    await nextPaint();
    document.body.classList.add('broadcast');
    state.mode = 'race'; state.laps = broadcastGp.laps; state.ai = 'hard'; state.bcSpeed = 1;
    broadcast = createBroadcast(broadcastGp, { state, sessionPositions, driverCode, fmtTime, escapeHtml, COMPOUNDS, $ });
    $('bcRound').textContent = `Round ${broadcastGp.round}`;
    $('bcName').textContent = broadcastGp.raceName;
    setupSession();
    startDriving();
    if (TOUCH) { $('bcTip').hidden = false; setTimeout(() => { $('bcTip').hidden = true; }, 6000); }
}).catch(e => {
    console.error('race: loading failed', e);
    if (state.driving) { loader.done(); return; }                // (whatever it was, the race is running)
    const msg = state.track ? "Couldn't start the race." : "Couldn't load the circuit. Check your connection and try again.";
    loader.fail(msg, broadcastGp ? ['← Back to my season', '/season'] : state.index.length ? ['Pick another circuit', () => loader.hide()] : ['← Home', '/']);
});
requestAnimationFrame(frame);

// Debug handle for poking at the game from the console
window.__race = { state, lap, builder, CAR_SPECS, PHYS, CORNERS, COMPOUNDS, showResults, placeVehicle, buildTrack, spriteFor, profileLapTime, deploySafetyCar, endQuali, speedProfile, indexAt, racingLine,
    fastForward(seconds) { for (let k = 0; k < seconds * 60; k++) { timeWarp += 1000 / 60; tick(1 / 60, performance.now() + timeWarp, false); } },
    get now() { return performance.now() + timeWarp; }, get best() { return best; }, get zoom() { return zoom; }, pipRect, replayRect, get broadcast() { return broadcast; } };
