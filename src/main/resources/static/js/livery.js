// Livery designer for the blank car: per-zone colours, accent patterns, race-number decals,
// saved designs in localStorage, and a top-down sprite for the racer.
import * as THREE from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';

export const ZONES = [
    { id: 'body',        label: 'Body',         color: '#d9dbe0' },
    { id: 'nose',        label: 'Nose',         color: '#d9dbe0' },
    { id: 'sidepods',    label: 'Sidepods',     color: '#d9dbe0' },
    { id: 'engineCover', label: 'Engine cover', color: '#d9dbe0' },
    { id: 'frontWing',   label: 'Front wing',   color: '#1c1c22' },
    { id: 'rearWing',    label: 'Rear wing',    color: '#1c1c22' },
    { id: 'halo',        label: 'Halo',         color: '#1c1c22' },
    { id: 'floor',       label: 'Floor',        color: '#111116' },
    { id: 'rims',        label: 'Rims',         color: '#2a2a30' },
];
const ZONE_INDEX = Object.fromEntries(ZONES.map((z, i) => [z.id, i]));
const TYRE = -1;
const PAINTED = new Set(['body', 'nose', 'sidepods', 'engineCover'].map(id => ZONE_INDEX[id]));

export const PATTERNS = [
    { id: 'solid',  label: 'Solid' },
    { id: 'stripe', label: 'Centre stripe' },
    { id: 'twin',   label: 'Twin stripes' },
    { id: 'fade',   label: 'Nose-to-tail fade' },
    { id: 'top',    label: 'Two-tone top' },
    { id: 'slash',  label: 'Sidepod slashes' },
];

const STORAGE_KEY = 'f1hub.liveries';
const TYRE_COLOUR = new THREE.Color('#141417');

export function defaultLivery() {
    return {
        name: 'My livery',
        zones: Object.fromEntries(ZONES.map(z => [z.id, z.color])),
        pattern: 'stripe',
        accent: '#e10600',
        number: 1,
        numberColor: '#111116',
    };
}

/** Which part of the car a point on the blank model belongs to. Tuned to this model's proportions. */
function zoneOf(x, y, z, box) {
    const t = (x - box.min.x) / (box.max.x - box.min.x), w = Math.abs(z);
    if (t > 0.80 && y > 0.55) return ZONE_INDEX.rearWing;
    if (t < 0.17 && y < 0.33) return ZONE_INDEX.frontWing;
    if (y < 0.11) return ZONE_INDEX.floor;
    if (t > 0.34 && t < 0.58 && y > 0.76) return ZONE_INDEX.halo;
    if (t >= 0.48 && t < 0.88 && w < 0.30 && y > 0.42) return ZONE_INDEX.engineCover;
    if (t >= 0.40 && t < 0.88 && w >= 0.30) return ZONE_INDEX.sidepods;
    if (t < 0.44 && w < 0.32) return ZONE_INDEX.nose;
    return ZONE_INDEX.body;
}

/** 0..1 blend towards the accent colour for a painted vertex under the chosen pattern. */
function accentAmount(pattern, t, y, w, ny, x, zone) {
    switch (pattern) {
        case 'stripe': return w < 0.07 && y > 0.3 ? 1 : 0;
        case 'twin':   return w > 0.09 && w < 0.15 && y > 0.3 ? 1 : 0;
        case 'fade':   return THREE.MathUtils.smoothstep(t, 0.2, 0.9);
        case 'top':    return ny > 0.45 ? 1 : 0;
        case 'slash':  return zone === ZONE_INDEX.sidepods && Math.sin((x * 3 + y * 4) * 4) > 0.3 ? 1 : 0;
        default:       return 0;
    }
}

export function loadLiveries() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; } catch { return []; }
}

function storeLiveries(list) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); } catch (e) { console.warn('Could not save liveries', e); }
}

export class LiveryDesigner {
    /**
     * @param {object} opts
     * @param {(entry) => string} opts.renderSprite  top-down PNG data URL of the current car
     * @param {() => void} opts.onChange             called after the car is repainted
     */
    constructor(opts) {
        this.opts = opts;
        this.entry = null;
        this.livery = defaultLivery();
        this.liveryId = null;
        this.decals = new THREE.Group();
        this.decals.name = 'decals';
        this.decalMaterials = [];
        this.numberTimer = null;
        this.bindUI();
    }

    // ---------- Model preparation ----------

    /** Precompute, per mesh, which zone each vertex falls in plus the numbers the patterns need. */
    prepare(entry) {
        const { box } = entry;
        const v = new THREE.Vector3(), n = new THREE.Vector3();
        const normalMatrix = new THREE.Matrix3();
        entry.root.traverse(o => {
            if (!o.isMesh || o.userData.decal || o.userData.zones) return;
            const pos = o.geometry.attributes.position, nor = o.geometry.attributes.normal;
            const count = pos.count;
            const zones = new Int8Array(count), t = new Float32Array(count), y = new Float32Array(count);
            const w = new Float32Array(count), ny = new Float32Array(count), x = new Float32Array(count);
            const pivot = o.parent && entry.wheels.some(wh => wh.pivot === o.parent) ? o.parent : null;
            normalMatrix.getNormalMatrix(o.matrixWorld);
            for (let i = 0; i < count; i++) {
                v.fromBufferAttribute(pos, i);
                if (pivot) {
                    // Wheel pieces are pivot-relative with the axle along Z: rim inside ~23 cm, tyre outside
                    zones[i] = Math.hypot(v.x, v.y) < 0.235 ? ZONE_INDEX.rims : TYRE;
                    continue;
                }
                v.applyMatrix4(o.matrixWorld);
                n.fromBufferAttribute(nor, i).applyMatrix3(normalMatrix).normalize();
                zones[i] = zoneOf(v.x, v.y, v.z, box);
                t[i] = (v.x - box.min.x) / (box.max.x - box.min.x);
                x[i] = v.x; y[i] = v.y; w[i] = Math.abs(v.z); ny[i] = n.y;
            }
            o.userData.zones = { zones, t, x, y, w, ny };
            o.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
            o.material = new THREE.MeshPhysicalMaterial({
                color: 0xffffff, vertexColors: true, metalness: 0.15, roughness: 0.35,
                clearcoat: 1, clearcoatRoughness: 0.08,
            });
        });
        entry.body = largestMesh(entry);
    }

    attach(entry) {
        if (this.entry === entry) return;
        this.detach();
        this.entry = entry;
        if (!entry.liveryPrepared) { this.prepare(entry); entry.liveryPrepared = true; }
        entry.root.add(this.decals);
        this.paint();
        this.renderNumber();
        this.syncUI();
        this.renderList();
    }

    detach() {
        if (!this.entry) return;
        this.entry.root.remove(this.decals);
        this.entry = null;
    }

    // ---------- Painting ----------

    paint() {
        if (!this.entry) return;
        const { zones: zoneColours, pattern, accent } = this.livery;
        const palette = ZONES.map(z => new THREE.Color(zoneColours[z.id] || z.color));
        const accentColour = new THREE.Color(accent);
        const c = new THREE.Color();
        this.entry.root.traverse(o => {
            if (!o.isMesh || !o.userData.zones) return;
            const { zones, t, x, y, w, ny } = o.userData.zones;
            const colour = o.geometry.attributes.color.array;
            for (let i = 0; i < zones.length; i++) {
                const zone = zones[i];
                if (zone === TYRE) c.copy(TYRE_COLOUR);
                else {
                    c.copy(palette[zone]);
                    if (PAINTED.has(zone)) {
                        const a = accentAmount(pattern, t[i], y[i], w[i], ny[i], x[i], zone);
                        if (a > 0) c.lerp(accentColour, a);
                    }
                }
                colour[i * 3] = c.r; colour[i * 3 + 1] = c.g; colour[i * 3 + 2] = c.b;
            }
            o.geometry.attributes.color.needsUpdate = true;
        });
        for (const m of this.decalMaterials) m.map && m.map.dispose();
        this.opts.onChange && this.opts.onChange();
    }

    /** Race number decals: both flanks of the engine cover and the top of the nose. */
    renderNumber() {
        const entry = this.entry;
        if (!entry || !entry.body) return;
        this.decals.clear();
        for (const m of this.decalMaterials) { m.map.dispose(); m.dispose(); }
        this.decalMaterials = [];
        const texture = numberTexture(this.livery.number, this.livery.numberColor);
        const { box, body } = entry;
        const len = box.max.x - box.min.x;
        const raycaster = new THREE.Raycaster();
        const helper = new THREE.Object3D();
        const place = (origin, dir, up, size) => {
            raycaster.set(origin, dir);
            const hit = raycaster.intersectObject(body, false)[0];
            if (!hit) return;
            const normal = hit.face.normal.clone().transformDirection(body.matrixWorld);
            helper.position.copy(hit.point);
            helper.up.copy(up);
            helper.lookAt(hit.point.clone().add(normal));
            const material = new THREE.MeshStandardMaterial({
                map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4,
                roughness: 0.4, metalness: 0,
            });
            this.decalMaterials.push(material);
            const decal = new THREE.Mesh(new DecalGeometry(body, hit.point, helper.rotation, new THREE.Vector3(size, size, 0.4)), material);
            decal.userData.decal = true;
            // Decals are built in world space; keep them aligned with the (world-positioned) car root
            this.decals.add(decal);
        };
        const xSide = box.min.x + len * 0.66, xNose = box.min.x + len * 0.20;
        place(new THREE.Vector3(xSide, 0.6, 3), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), 0.45);
        place(new THREE.Vector3(xSide, 0.6, -3), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), 0.45);
        place(new THREE.Vector3(xNose, 3, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(-1, 0, 0), 0.24);
        this.opts.onChange && this.opts.onChange();
    }

    // ---------- Saving ----------

    save() {
        const list = loadLiveries();
        const name = (this.ui.name.value || 'My livery').trim().slice(0, 40);
        const record = {
            id: this.liveryId || 'liv_' + Date.now().toString(36),
            name, saved: Date.now(),
            ...structuredClone({ zones: this.livery.zones, pattern: this.livery.pattern, accent: this.livery.accent,
                number: this.livery.number, numberColor: this.livery.numberColor }),
            sprite: this.entry ? this.opts.renderSprite(this.entry) : null,
        };
        const i = list.findIndex(l => l.id === record.id);
        if (i >= 0) list[i] = record; else list.unshift(record);
        storeLiveries(list.slice(0, 30));
        this.liveryId = record.id;
        this.livery.name = name;
        this.renderList();
        return record;
    }

    load(id) {
        const record = loadLiveries().find(l => l.id === id);
        if (!record) return;
        this.liveryId = record.id;
        this.livery = { ...defaultLivery(), ...record, zones: { ...defaultLivery().zones, ...record.zones } };
        this.syncUI();
        this.paint();
        this.renderNumber();
        this.renderList();
    }

    remove(id) {
        storeLiveries(loadLiveries().filter(l => l.id !== id));
        if (this.liveryId === id) this.liveryId = null;
        this.renderList();
    }

    randomise() {
        const hue = Math.random() * 360, hue2 = (hue + 120 + Math.random() * 120) % 360;
        const hsl = (h, s, l) => '#' + new THREE.Color().setHSL(h / 360, s, l).getHexString();
        const dark = Math.random() < 0.5;
        const main = hsl(hue, 0.75, dark ? 0.22 : 0.5), second = hsl(hue2, 0.8, 0.5);
        const z = this.livery.zones;
        z.body = z.nose = z.engineCover = main;
        z.sidepods = Math.random() < 0.5 ? main : second;
        z.frontWing = z.rearWing = Math.random() < 0.5 ? second : '#1c1c22';
        z.halo = Math.random() < 0.5 ? main : '#1c1c22';
        z.rims = Math.random() < 0.4 ? second : '#2a2a30';
        this.livery.accent = second;
        this.livery.pattern = PATTERNS[Math.floor(Math.random() * PATTERNS.length)].id;
        this.livery.number = 1 + Math.floor(Math.random() * 99);
        this.livery.numberColor = dark ? '#ffffff' : '#111116';
        this.liveryId = null;
        this.syncUI();
        this.paint();
        this.renderNumber();
    }

    // ---------- UI ----------

    bindUI() {
        const $ = id => document.getElementById(id);
        this.ui = {
            panel: $('liveryPanel'), name: $('liveryName'), zones: $('zoneGrid'), pattern: $('patternSelect'),
            accent: $('accentColor'), number: $('raceNumber'), numberColor: $('numberColor'), list: $('liveryList'),
        };
        this.ui.zones.innerHTML = ZONES.map(z => `
            <label class="zone-row"><span>${z.label}</span><input type="color" data-zone="${z.id}" value="${z.color}"></label>`).join('');
        this.ui.pattern.innerHTML = PATTERNS.map(p => `<option value="${p.id}">${p.label}</option>`).join('');

        this.ui.zones.addEventListener('input', e => {
            const input = e.target.closest('[data-zone]');
            if (!input) return;
            this.livery.zones[input.dataset.zone] = input.value;
            this.paint();
        });
        this.ui.pattern.addEventListener('change', () => { this.livery.pattern = this.ui.pattern.value; this.paint(); });
        this.ui.accent.addEventListener('input', () => { this.livery.accent = this.ui.accent.value; this.paint(); });
        const numberChanged = () => {
            this.livery.number = Math.min(99, Math.max(0, parseInt(this.ui.number.value, 10) || 0));
            this.livery.numberColor = this.ui.numberColor.value;
            clearTimeout(this.numberTimer);
            this.numberTimer = setTimeout(() => this.renderNumber(), 150);
        };
        this.ui.number.addEventListener('input', numberChanged);
        this.ui.numberColor.addEventListener('input', numberChanged);
        this.ui.name.addEventListener('input', () => { this.livery.name = this.ui.name.value; });
        $('liveryRandom').addEventListener('click', () => this.randomise());
        $('liverySave').addEventListener('click', () => { this.save(); flash($('liverySave'), 'Saved ✓'); });
        this.ui.list.addEventListener('click', e => {
            const del = e.target.closest('[data-delete]');
            if (del) { this.remove(del.dataset.delete); return; }
            const item = e.target.closest('[data-load]');
            if (item) this.load(item.dataset.load);
        });
    }

    syncUI() {
        const { ui, livery } = this;
        ui.name.value = livery.name;
        ui.zones.querySelectorAll('[data-zone]').forEach(input => { input.value = livery.zones[input.dataset.zone]; });
        ui.pattern.value = livery.pattern;
        ui.accent.value = livery.accent;
        ui.number.value = livery.number;
        ui.numberColor.value = livery.numberColor;
    }

    renderList() {
        const list = loadLiveries();
        this.ui.list.innerHTML = list.length ? list.map(l => `
            <div class="livery-item ${l.id === this.liveryId ? 'current' : ''}" data-load="${l.id}">
                <span class="livery-swatch" style="background:linear-gradient(135deg, ${l.zones.body} 55%, ${l.accent} 55%)"></span>
                <span class="livery-item-name">${escapeHtml(l.name)} <small>#${l.number}</small></span>
                <button type="button" class="livery-delete" data-delete="${l.id}" aria-label="Delete ${escapeHtml(l.name)}">✕</button>
            </div>`).join('') : '<p class="livery-empty">No saved liveries yet.</p>';
    }
}

function largestMesh(entry) {
    let best = null, bestCount = 0;
    entry.root.traverse(o => {
        if (!o.isMesh || o.userData.decal) return;
        const inWheel = entry.wheels.some(w => w.pivot === o.parent);
        const count = o.geometry.attributes.position.count;
        if (!inWheel && count > bestCount) { best = o; bestCount = count; }
    });
    return best;
}

function numberTexture(number, colour) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const ctx = c.getContext('2d');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 190px "Titillium Web", "Segoe UI", sans-serif';
    ctx.lineWidth = 14;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.strokeText(String(number), 128, 136);
    ctx.fillStyle = colour;
    ctx.fillText(String(number), 128, 136);
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
}

function flash(button, text) {
    const old = button.textContent;
    button.textContent = text;
    setTimeout(() => { button.textContent = old; }, 1200);
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
