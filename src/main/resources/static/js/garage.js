// Garage: 3D car viewer with team liveries, a smoke-rake wind tunnel and a surface pressure map.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { MeshBVH } from 'three-mesh-bvh';
import { LiveryDesigner } from './livery.js';

const CAR_LENGTH = 5.6;                    // metres — every model is scaled to a real car's length
const FLOW = new THREE.Vector3(1, 0, 0);   // oncoming air travels nose (−X) → tail (+X)
const INLET_X = -5.6;                      // where the tunnel's honeycomb screen sits
const REFERENCE_KMH = 250;                 // wind speed at which the visual flow rate is tuned

// yaw is an optional extra turn; normalise() already points every nose at −X (into the airflow)
const CARS = [
    { id: 'mercedes', name: 'Mercedes W17',    team: 'Mercedes', file: '/models/mercedes.glb', color: '#27F4D2', yaw: 0 },
    { id: 'ferrari',  name: 'Ferrari SF-26',   team: 'Ferrari',  file: '/models/ferrari.glb',  color: '#E8002D', yaw: 0 },
    { id: 'redbull',  name: 'Red Bull RB22',   team: 'Red Bull', file: '/models/redbull.glb',  color: '#3671C6', yaw: 0 },
    { id: 'mclaren',  name: 'McLaren MCL40',   team: 'McLaren',  file: '/models/mclaren.glb',  color: '#FF8000', yaw: 0 },
    { id: 'audi',     name: 'Audi R26',        team: 'Audi',     file: '/models/audi.glb',     color: '#9A9A9A', yaw: 0 },
    { id: 'astonmartin', name: 'Aston Martin AMR26', team: 'Aston Martin', file: '/models/astonmartin.glb', color: '#229971', yaw: 0 },
    { id: 'cadillac', name: 'Cadillac MAC-26', team: 'Cadillac', file: '/models/cadillac.glb', color: '#1F3A60', yaw: 0 },
    { id: 'concept',  name: 'Blank 2026 car',  team: 'Design your own livery', file: '/models/concept.glb', color: '#9a9aa8', yaw: 0, blank: true },
];

// ---------- Scene ----------
const viewport = document.getElementById('viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true;   // for the cutaway view
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d0d14);
scene.fog = new THREE.Fog(0x0d0d14, 14, 30);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
camera.position.set(5.8, 2.3, 6.4);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.45, 0);
controls.enableDamping = true;
controls.minDistance = 3;
controls.maxDistance = 14;
controls.maxPolarAngle = Math.PI * 0.49;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.6;

scene.add(new THREE.HemisphereLight(0xffffff, 0x1a1a24, 0.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(4, 9, 5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 25 });
sun.shadow.bias = -0.0004;
scene.add(sun);

const floor = new THREE.Mesh(
    new THREE.CircleGeometry(40, 64),
    new THREE.MeshStandardMaterial({ color: 0x15151e, roughness: 0.9, metalness: 0 })
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

// ---------- Wind tunnel set dressing (shown with the aero views) ----------
function canvasTexture(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

const tunnel = new THREE.Group();
tunnel.visible = false;
scene.add(tunnel);

// Rolling road: the belt under the car runs at wind speed, as in a real tunnel
const beltTexture = canvasTexture(1024, 128, (ctx, w, h) => {
    ctx.fillStyle = '#1b1b25'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#262633';
    for (let x = 0; x < w; x += 128) ctx.fillRect(x, 0, 5, h);          // belt seams
    ctx.fillStyle = '#30303e'; ctx.fillRect(0, h / 2 - 1, w, 2);        // centre line
});
beltTexture.wrapS = beltTexture.wrapT = THREE.RepeatWrapping;
beltTexture.repeat.set(4, 1);
const belt = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 4.6),
    new THREE.MeshStandardMaterial({ map: beltTexture, roughness: 0.95, metalness: 0 })
);
belt.rotation.x = -Math.PI / 2;
belt.position.y = 0.003;
belt.receiveShadow = true;
tunnel.add(belt);

// LED guide strips along the belt edges
const stripMaterial = new THREE.MeshBasicMaterial({ color: 0x8fd3ff });
for (const z of [-2.4, 2.4]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(18, 0.02, 0.04), stripMaterial);
    strip.position.set(0, 0.012, z);
    tunnel.add(strip);
}

// Honeycomb flow straightener at the inlet — the smoke appears to come out of it
const honeycomb = canvasTexture(1024, 512, (ctx, w, h) => {
    ctx.fillStyle = '#0b0b12'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(120, 190, 230, 0.5)';
    ctx.lineWidth = 1.5;
    const r = 13, dx = r * Math.sqrt(3), dy = r * 1.5;
    for (let row = 0, y = 0; y < h + r; y += dy, row++) {
        for (let x = row % 2 ? dx / 2 : 0; x < w + r; x += dx) {
            ctx.beginPath();
            for (let i = 0; i < 6; i++) {
                const a = Math.PI / 3 * i + Math.PI / 6;
                ctx[i ? 'lineTo' : 'moveTo'](x + r * Math.cos(a), y + r * Math.sin(a));
            }
            ctx.closePath();
            ctx.stroke();
        }
    }
});
const inlet = new THREE.Mesh(
    new THREE.PlaneGeometry(7, 3.4),
    new THREE.MeshBasicMaterial({ map: honeycomb, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
);
inlet.rotation.y = Math.PI / 2;
inlet.position.set(INLET_X, 1.7, 0);
tunnel.add(inlet);
const frameMaterial = new THREE.MeshStandardMaterial({ color: 0x2a2a38, roughness: 0.6, metalness: 0.4 });
for (const [w, h, y, z] of [[7.3, 0.12, 3.46, 0], [7.3, 0.12, -0.06, 0], [0.12, 3.6, 1.7, 3.6], [0.12, 3.6, 1.7, -3.6]]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.15, h, w), frameMaterial);
    bar.position.set(INLET_X, y, z);
    tunnel.add(bar);
}

// ---------- Colour map shared by both aero views (blue = low → red = high) ----------
const RAMP = ['#1d3cff', '#00c8ff', '#22e06b', '#ffe600', '#ff2a00'].map(c => new THREE.Color(c));
function ramp(t, out = new THREE.Color()) {
    const x = THREE.MathUtils.clamp(t, 0, 1) * (RAMP.length - 1);
    const i = Math.min(Math.floor(x), RAMP.length - 2);
    return out.copy(RAMP[i]).lerp(RAMP[i + 1], x - i);
}
const speedColour = (speed, out) => ramp((speed - 0.35) / 1.3, out);

// ---------- Loading ----------
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();   // car id → entry (see loadCar)
let current = null;
let loadToken = 0;

const loadingEl = document.getElementById('loading');
const loadingText = document.getElementById('loadingText');

function loadCar(car) {
    if (cache.has(car.id)) return Promise.resolve(cache.get(car.id));
    return new Promise((resolve, reject) => {
        loader.load(car.file, gltf => {
            const root = gltf.scene;
            root.traverse(o => {
                if (!o.isMesh) return;
                o.castShadow = true;
                o.receiveShadow = true;
                if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
                if (car.blank) {
                    o.material = new THREE.MeshPhysicalMaterial({
                        color: 0xd9dbe0, metalness: 0.1, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.08,
                    });
                }
            });
            const box = normalise(root, car.yaw);
            // Wheels become their own pivots so they can spin with the rolling road
            const carGroup = new THREE.Group();
            carGroup.add(root);
            const wheels = splitWheels(root, box, car.blank ? 'geometric' : 'material');
            for (const w of wheels) carGroup.add(w.pivot);
            carGroup.updateMatrixWorld(true);
            const entry = {
                root: carGroup, box, wheels,
                collider: null, aero: null,          // built on first aero use
                fieldLines: null, rakeLines: new Map(), flow: null,
                pressureReady: false,
            };
            cache.set(car.id, entry);
            resolve(entry);
        }, xhr => {
            if (xhr.total) loadingText.textContent = `Loading car… ${Math.round(xhr.loaded / xhr.total * 100)}%`;
        }, reject);
    });
}

/** Scale to real length, lay the long axis along X with the nose at −X, wheels on the floor, centred. */
function normalise(root, yaw) {
    let box = new THREE.Box3().setFromObject(root);
    let size = box.getSize(new THREE.Vector3());
    if (size.z > size.x) root.rotation.y += Math.PI / 2;
    root.rotation.y += yaw;
    root.updateMatrixWorld(true);
    box.setFromObject(root);
    size = box.getSize(size);
    root.scale.multiplyScalar(CAR_LENGTH / size.x);
    centre(root);
    // The rear wing is the tallest part of an F1 car, so the high points sit at the back:
    // if they're on the −X side the car is facing backwards — turn it around.
    if (topVertexStats(root).x < 0) {
        root.rotation.y += Math.PI;
        centre(root);
    }
    return new THREE.Box3().setFromObject(root);
}

function centre(root) {
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const c = box.getCenter(new THREE.Vector3());
    root.position.x -= c.x;
    root.position.z -= c.z;
    root.position.y -= box.min.y;
    root.updateMatrixWorld(true);
}

/** Visit every third vertex of the car in world space (plenty for statistics, cheap). */
function sampleVertices(root, visit) {
    const v = new THREE.Vector3();
    root.traverse(o => {
        if (!o.isMesh) return;
        const pos = o.geometry.attributes.position;
        for (let i = 0; i < pos.count; i += 3) visit(v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld));
    });
}

/** Mean position and max |z| of vertices in the top 12% of the car's height — i.e. the rear wing. */
function topVertexStats(root) {
    const box = new THREE.Box3().setFromObject(root);
    const cutoff = box.max.y - (box.max.y - box.min.y) * 0.12;
    let x = 0, y = 0, zTip = 0, n = 0;
    sampleVertices(root, v => {
        if (v.y <= cutoff) return;
        x += v.x; y += v.y; zTip = Math.max(zTip, Math.abs(v.z)); n++;
    });
    return n ? { x: x / n, y: y / n, zTip } : { x: 0, y: 1, zTip: 0.5 };
}

// ---------- Wheels: carved out of the body so they can rotate about their own axles ----------
const WHEEL_MATERIAL = /tread|tyre|tire|sidewall|wheel_hub|rim|(^|_)wheel$/i;   // "…_wheel" is a rim, "steeringwheel" isn't

/**
 * Finds the four wheels and moves their triangles into pivot groups centred on each axle.
 * 'material' mode uses the tyre/rim materials (team cars); 'geometric' mode (the blank, single-
 * material car) takes whatever sits inside a tyre-sized cylinder at each corner.
 */
function splitWheels(root, box, mode) {
    const midX = (box.min.x + box.max.x) / 2;
    const quadrant = (x, z) => (x < midX ? 0 : 2) + (z < 0 ? 0 : 1);
    const v = new THREE.Vector3();
    const meshes = [];
    root.traverse(o => { if (o.isMesh) meshes.push(o); });
    const candidates = meshes.filter(o => mode === 'geometric' || WHEEL_MATERIAL.test(o.material.name));

    // Pass 1: where is each wheel? Tyre vertices in material mode, ground-contact vertices otherwise.
    const bounds = [0, 1, 2, 3].map(() => new THREE.Box3());
    for (const o of candidates) {
        const pos = o.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
            // Contact patches only: on the ground and out at the car's full width (the front wing's
            // lowest elements also skim the ground but sit further inboard)
            if (mode === 'geometric' && (v.y > 0.03 || Math.abs(v.z) < 0.5)) continue;
            bounds[quadrant(v.x, v.z)].expandByPoint(v);
        }
    }
    const wheels = bounds.map(b => {
        if (b.isEmpty()) return null;
        const centre = b.getCenter(new THREE.Vector3());
        let radius = (b.max.y - b.min.y) / 2;
        if (mode === 'geometric') {
            // Only the contact patch is known: the tyre's top is the highest vertex in the outer column above it
            let top = 0;
            const outward = Math.sign(centre.z);
            for (const o of candidates) {
                const pos = o.geometry.attributes.position;
                for (let i = 0; i < pos.count; i++) {
                    v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
                    const side = (v.z - centre.z) * outward;
                    if (Math.abs(v.x - centre.x) < 0.25 && side > 0 && side < 0.2 && v.y < 0.9) top = Math.max(top, v.y);
                }
            }
            radius = top / 2;
            if (!(radius > 0.28 && radius < 0.42)) radius = 0.36;   // sanity: a 2026 tyre is ~72 cm tall
            centre.y = radius;
        }
        return { pivot: new THREE.Group(), centre, radius };
    });

    // Pass 2: move wheel triangles into the pivots, leave the rest where it is
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (const o of candidates) {
        const g = o.geometry, pos = g.attributes.position;
        const vi = i => g.index ? g.index.getX(i) : i;
        const triCount = (g.index ? g.index.count : pos.count) / 3;
        const perWheel = [[], [], [], []], rest = [];
        for (let t = 0; t < triCount; t++) {
            a.fromBufferAttribute(pos, vi(t * 3)).applyMatrix4(o.matrixWorld);
            b.fromBufferAttribute(pos, vi(t * 3 + 1)).applyMatrix4(o.matrixWorld);
            c.fromBufferAttribute(pos, vi(t * 3 + 2)).applyMatrix4(o.matrixWorld);
            a.add(b).add(c).multiplyScalar(1 / 3);
            const q = quadrant(a.x, a.z), w = wheels[q];
            let isWheel = !!w;
            if (w && mode === 'geometric') {
                isWheel = Math.abs(a.z - w.centre.z) < 0.21
                    && Math.hypot(a.x - w.centre.x, a.y - w.centre.y) < w.radius + 0.02;
            }
            (isWheel ? perWheel[q] : rest).push(t);
        }
        if (perWheel.every(list => !list.length)) continue;
        perWheel.forEach((tris, q) => {
            if (!tris.length) return;
            const mesh = new THREE.Mesh(extractTriangles(o, tris, wheels[q].centre), o.material);
            mesh.castShadow = mesh.receiveShadow = true;
            wheels[q].pivot.add(mesh);
        });
        if (rest.length) o.geometry = subsetGeometry(g, rest);
        else o.parent.remove(o);
    }
    for (const w of wheels) if (w) w.pivot.position.copy(w.centre);
    return wheels.filter(Boolean);
}

/** A new geometry of just these triangles, in world space relative to `pivot`. */
function extractTriangles(mesh, tris, pivot) {
    const g = mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
    const vi = i => g.index ? g.index.getX(i) : i;
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    const n = tris.length * 3;
    const outPos = new Float32Array(n * 3), outNor = new Float32Array(n * 3), outUv = uv ? new Float32Array(n * 2) : null;
    const v = new THREE.Vector3();
    tris.forEach((t, k) => {
        for (let j = 0; j < 3; j++) {
            const src = vi(t * 3 + j), dst = k * 3 + j;
            v.fromBufferAttribute(pos, src).applyMatrix4(mesh.matrixWorld).sub(pivot);
            outPos.set([v.x, v.y, v.z], dst * 3);
            v.fromBufferAttribute(nor, src).applyMatrix3(normalMatrix).normalize();
            outNor.set([v.x, v.y, v.z], dst * 3);
            if (uv) outUv.set([uv.getX(src), uv.getY(src)], dst * 2);
        }
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(outNor, 3));
    if (outUv) out.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
    return out;
}

/** The same vertex data with an index covering only these triangles. */
function subsetGeometry(g, tris) {
    const vi = i => g.index ? g.index.getX(i) : i;
    const index = new Uint32Array(tris.length * 3);
    tris.forEach((t, k) => { index[k * 3] = vi(t * 3); index[k * 3 + 1] = vi(t * 3 + 1); index[k * 3 + 2] = vi(t * 3 + 2); });
    const out = new THREE.BufferGeometry();
    for (const name in g.attributes) out.setAttribute(name, g.attributes[name]);
    out.setIndex(new THREE.BufferAttribute(index, 1));
    return out;
}

// ---------- Wind tunnel: streamlines traced around the actual car surface ----------

/** One world-space triangle soup of the whole car, for fast closest-point queries. */
function buildCollider(root) {
    const parts = [];
    let total = 0;
    const v = new THREE.Vector3();
    root.traverse(o => {
        if (!o.isMesh || o.userData.decal) return;
        const pos = o.geometry.attributes.position;
        const idx = o.geometry.index;
        const n = idx ? idx.count : pos.count;
        const arr = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
            v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(o.matrixWorld);
            arr[i * 3] = v.x; arr[i * 3 + 1] = v.y; arr[i * 3 + 2] = v.z;
        }
        parts.push(arr);
        total += arr.length;
    });
    const all = new Float32Array(total);
    let offset = 0;
    for (const p of parts) { all.set(p, offset); offset += p.length; }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(all, 3));
    return new MeshBVH(geometry);
}

/**
 * Where the car disturbs the air: the rear wing and front wing tips shed vortices, and each tyre
 * drags a blunt, turbulent wake. All found from the geometry so it lines up with each model.
 */
function analyseAero(root, box, wheels) {
    const rear = topVertexStats(root);
    let fz = 0, fy = 0, fn = 0;
    sampleVertices(root, v => {
        if (v.x < box.min.x + 0.7 && v.y < 0.35) { fz = Math.max(fz, Math.abs(v.z)); fy += v.y; fn++; }
    });
    const front = { x: box.min.x + 0.45, y: fn ? fy / fn + 0.04 : 0.15, zTip: fz || 0.9 };
    const vortices = [];
    for (const side of [1, -1]) {
        // A downforce wing has high pressure on top: air spills outwards over the endplate and
        // rolls up underneath, so the tip vortex turns "over the top" on both sides.
        vortices.push({ x: rear.x + 0.1, y: rear.y - 0.08, z: side * (rear.zTip - 0.03), spin: side, radius: 0.34, strength: 0.55, reach: 6 });
        vortices.push({ x: front.x + 0.15, y: front.y + 0.02, z: side * front.zTip * 0.98, spin: side, radius: 0.2, strength: 0.4, reach: 2.5 });
    }
    const tyres = wheels.map(w => ({ x: w.centre.x, y: w.centre.y, z: w.centre.z, r: w.radius, side: Math.sign(w.centre.z) || 1 }));
    return { rear, front, vortices, tyres };
}

const R_FAR = 0.6;      // metres: how far ahead of the bodywork the air starts to move aside
const SKIN = 0.03;      // minimum gap between a streamline and the surface
const STEP = 0.03;      // metres per integration step

/**
 * Marches seed points downstream through a hand-built velocity field. Everything here is a
 * function of position: the body pushes air aside and it slides along the surface, stagnates in
 * front of blunt faces, speeds up over the top and under the floor, rolls into tip vortices behind
 * the wings, lifts in the rear-wing and diffuser upwash, and tumbles slowly behind the tyres and
 * the car. Illustrative, not CFD.
 */
function traceStreamlines(entry, seeds, keepAll) {
    const { collider, box, aero } = entry;
    const hit = {};
    const p = new THREE.Vector3(), v = new THREE.Vector3(), u = new THREE.Vector3(), n = new THREE.Vector3();
    const halfWidth = (box.max.z - box.min.z) / 2;
    const lines = [];
    for (const seed of seeds) {
        p.set(seed.x, seed.y, seed.z);
        v.copy(FLOW);
        const pts = [], speeds = [], turb = [];
        const phase = seed.z * 7.3 + seed.y * 3.1;
        let contact = 0;
        while (p.x < box.max.x + 4 && pts.length < 900) {
            u.copy(FLOW);
            let speed = 1, t = 0;
            const res = collider.closestPointToPoint(p, hit, 0, R_FAR);
            if (res) {
                n.subVectors(p, res.point);
                if (n.lengthSq() < 1e-12) n.set(0, 1, 0);
                n.normalize();
                const w = (1 - res.distance / R_FAR) ** 2;   // 0 at the edge of influence, 1 at the surface
                u.addScaledVector(n, 1.1 * w);              // the body pushes the air aside, hardest close in
                const facing = Math.max(0, -n.x);           // a surface that faces the oncoming air
                speed *= 1 - 0.75 * facing * w;             // stagnates the flow in front of it,
                speed += 0.5 * w * (1 - facing);            // while air hugging the sides and top speeds up
                if (res.distance < 0.2) contact++;
                if (res.distance < SKIN) p.copy(res.point).addScaledVector(n, SKIN);
            }
            // Underfloor venturi: air below the car is squeezed and accelerates
            if (p.y < 0.14 && p.x > box.min.x + 0.9 && p.x < box.max.x - 0.2 && Math.abs(p.z) < halfWidth * 0.45) {
                speed = Math.max(speed, 1.45);
            }
            // Wing-tip vortices: solid-body spin in the core, 1/r outside, spun up over the first 60 cm and fading downstream
            for (const c of aero.vortices) {
                const dx = p.x - c.x;
                if (dx < 0 || dx > c.reach) continue;
                const dy = p.y - c.y, dz = p.z - c.z;
                const r = Math.hypot(dy, dz);
                if (r > c.radius * 2 || r < 1e-4) continue;
                const core = r < c.radius ? r / c.radius : c.radius / r;
                const s = c.strength * core * Math.min(1, dx / 0.6) * Math.exp(-1.5 * dx / c.reach);
                u.y += c.spin * (-dz / r) * s;
                u.z += c.spin * (dy / r) * s;
                t = Math.max(t, 0.35 * s);
                speed += 0.2 * s;
            }
            // Rear-wing upwash: the whole wake behind the wing is thrown upwards, settling downstream
            if (p.x > aero.rear.x - 0.15 && Math.abs(p.z) < aero.rear.zTip + 0.1 && p.y > aero.rear.y - 0.5 && p.y < aero.rear.y + 0.5) {
                u.y += 0.3 * Math.exp(-Math.max(0, p.x - aero.rear.x) / 1.6);
            }
            // Diffuser: underfloor air expands upwards as it leaves the back of the car
            if (p.x > box.max.x - 0.5 && p.y < 0.45 && Math.abs(p.z) < halfWidth * 0.5) {
                u.y += 0.35 * Math.exp(-Math.max(0, p.x - box.max.x) / 1.2);
            }
            // Tyre wakes: a tyre is a blunt body. Slow, turbulent air spills outwards behind it,
            // and the squirt off the contact patch lifts away from the ground.
            for (const w of aero.tyres) {
                const dx = p.x - w.x - w.r * 0.4;
                if (dx < 0 || dx > 2 || Math.abs(p.z - w.z) > 0.3 || p.y > w.r * 2.1) continue;
                const behind = dx / 2;
                speed *= 0.4 + 0.6 * behind;
                t = Math.max(t, 0.9 * (1 - behind));
                u.z += w.side * 0.22 * (1 - behind);
                u.y += 0.18 * (1 - behind) * Math.max(0, 1 - p.y / w.r);
            }
            // Body wake: slow, tumbling air behind the car
            if (p.x > box.max.x - 0.3 && Math.abs(p.z) < halfWidth * 0.85 && p.y < box.max.y) {
                const behind = Math.min(1, (p.x - box.max.x + 0.3) / 2.5);
                speed *= 0.4 + 0.6 * behind;
                t = Math.max(t, 1 - 0.6 * behind);
            }
            if (t > 0) {
                u.y += 0.12 * t * Math.sin(p.x * 6.5 + phase);
                u.z += 0.12 * t * Math.cos(p.x * 5.2 + phase * 1.7);
            }
            if (res) {
                // Air cannot flow into the body: keep only the component that slides along it
                const into = u.dot(n);
                if (into < 0) u.addScaledVector(n, -into);
                if (u.lengthSq() < 1e-6) u.set(0, 1, 0);   // dead-on stagnation point: go over the top
            }
            u.normalize();
            v.lerp(u, 0.45).normalize();   // a little inertia keeps each path smooth
            p.addScaledVector(v, STEP);
            if (p.y < 0.02) { p.y = 0.02; v.y = Math.max(v.y, 0); }
            pts.push(p.x, p.y, p.z);
            speeds.push(speed);
            turb.push(Math.min(1, t));
        }
        if (keepAll || contact > 6) lines.push({ pts, speeds, turb });
    }
    return lines;
}

const RAKE_X = INLET_X + 0.3;   // the nozzle tips: smoke starts here
const RAKE_NOZZLES = 15;

/** A horizontal row of smoke sources at a chosen height, one per nozzle on the rake. */
function rakeSeeds(box, height) {
    const half = (box.max.z - box.min.z) / 2 + 0.15, n = RAKE_NOZZLES;
    return Array.from({ length: n }, (_, i) => ({ x: RAKE_X, y: height, z: -half + 2 * half * i / (n - 1) }));
}

/** A grid of sources covering the whole frontal area, for the full flow field. */
function fieldSeeds(box) {
    const half = (box.max.z - box.min.z) / 2 + 0.1, rows = 11, cols = 17, out = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        out.push({ x: RAKE_X, y: 0.04 + (box.max.y + 0.1) * r / (rows - 1), z: -half + 2 * half * c / (cols - 1) });
    }
    return out;
}

function ensureAero(entry) {
    if (!entry.collider) entry.collider = buildCollider(entry.root);
    if (!entry.aero) entry.aero = analyseAero(entry.root, entry.box, entry.wheels);
}

function rakeLinesAt(entry, height) {
    const key = Math.round(height * 100);
    if (!entry.rakeLines.has(key)) entry.rakeLines.set(key, traceStreamlines(entry, rakeSeeds(entry.box, height), true));
    return entry.rakeLines.get(key);
}

function fieldLinesOf(entry) {
    if (!entry.fieldLines) entry.fieldLines = traceStreamlines(entry, fieldSeeds(entry.box), false);
    return entry.fieldLines;
}

// ---------- The smoke rake itself: a bar of nozzles on two stands, raised to the chosen height ----------
const rakeRig = new THREE.Group();
rakeRig.visible = false;
tunnel.add(rakeRig);
const rakeMaterial = new THREE.MeshStandardMaterial({ color: 0xa8adb8, roughness: 0.4, metalness: 0.85 });

function buildRakeRig(box, height) {
    rakeRig.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
    rakeRig.clear();
    const half = (box.max.z - box.min.z) / 2 + 0.15;
    const barX = RAKE_X - 0.09;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2 * half + 0.12, 12), rakeMaterial);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(barX, height, 0);
    rakeRig.add(bar);
    const nozzle = new THREE.CylinderGeometry(0.007, 0.007, 0.1, 8);
    for (let i = 0; i < RAKE_NOZZLES; i++) {
        const m = new THREE.Mesh(nozzle, rakeMaterial);
        m.rotation.z = Math.PI / 2;
        m.position.set(RAKE_X - 0.045, height, -half + 2 * half * i / (RAKE_NOZZLES - 1));
        rakeRig.add(m);
    }
    for (const z of [-half - 0.06, half + 0.06]) {
        const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, height, 10), rakeMaterial);
        stand.position.set(barX, height / 2, z);
        rakeRig.add(stand);
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, 0.12), rakeMaterial);
        foot.position.set(barX, 0.01, z);
        rakeRig.add(foot);
    }
    rakeRig.traverse(o => { if (o.isMesh) o.castShadow = true; });
}

// ---------- Smoke: filaments of particles that drift along the streamlines and diffuse ----------
const smokeSprite = canvasTexture(64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.6)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.15)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
});
// Per-particle size and alpha need a small custom points shader
const smokeMaterial = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: smokeSprite }, uScale: { value: 600 } },
    vertexShader: `
        uniform float uScale;
        attribute float aSize;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
            vColor = color;
            vAlpha = aAlpha;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = aSize * uScale / -mv.z;
            gl_Position = projectionMatrix * mv;
        }`,
    fragmentShader: `
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
            float a = texture2D(uMap, gl_PointCoord).a * vAlpha;
            if (a < 0.004) discard;
            gl_FragColor = vec4(vColor, a);
            #include <colorspace_fragment>
        }`,
    vertexColors: true, transparent: true, depthWrite: false, blending: THREE.NormalBlending,
});
const SMOKE_WHITE = new THREE.Color(0.93, 0.95, 1.0);

class FlowParticles {
    constructor(lines) {
        const SPACING = 0.022;
        this.lines = lines.map(l => {
            const pts = Float32Array.from(l.pts);
            const n = pts.length / 3;
            const cum = new Float32Array(n);
            for (let i = 1; i < n; i++) {
                cum[i] = cum[i - 1] + Math.hypot(pts[i * 3] - pts[i * 3 - 3], pts[i * 3 + 1] - pts[i * 3 - 2], pts[i * 3 + 2] - pts[i * 3 - 1]);
            }
            // Each filament wanders gently about its streamline at its own random frequencies
            const w = Array.from({ length: 6 }, () => Math.random());
            return {
                pts, speeds: l.speeds, turb: l.turb, cum, len: cum[n - 1],
                f: [1.2 + 2 * w[0], 1.2 + 2 * w[1], 1.2 + 2 * w[2]], ph: [w[3] * 6.28, w[4] * 6.28, w[5] * 6.28],
            };
        });
        let count = 0;
        for (const l of this.lines) count += Math.max(2, Math.floor(l.len / SPACING));
        this.count = count;
        this.line = new Int32Array(count);
        this.s = new Float32Array(count);
        this.seg = new Int32Array(count);
        // Each particle keeps its own fixed offset from the streamline, scaled by how far the smoke has spread
        this.off = new Float32Array(count * 3);
        let k = 0;
        this.lines.forEach((l, li) => {
            const m = Math.max(2, Math.floor(l.len / SPACING));
            for (let j = 0; j < m; j++, k++) {
                this.line[k] = li;
                this.s[k] = (j + Math.random()) / m * l.len;
                // Random direction, biased towards the centre of the filament
                const a = Math.random() * Math.PI * 2, b = Math.acos(2 * Math.random() - 1), r = Math.random() ** 1.5;
                this.off[k * 3] = r * Math.sin(b) * Math.cos(a);
                this.off[k * 3 + 1] = r * Math.sin(b) * Math.sin(a);
                this.off[k * 3 + 2] = r * Math.cos(b);
            }
        });
        const geometry = new THREE.BufferGeometry();
        const dyn = (arr, size) => new THREE.BufferAttribute(arr, size).setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute('position', dyn(new Float32Array(count * 3), 3));
        geometry.setAttribute('color', dyn(new Float32Array(count * 3), 3));
        geometry.setAttribute('aSize', dyn(new Float32Array(count), 1));
        geometry.setAttribute('aAlpha', dyn(new Float32Array(count), 1));
        this.points = new THREE.Points(geometry, smokeMaterial);
        this.points.frustumCulled = false;
        this.group = new THREE.Group();
        this.group.add(this.points);
    }

    /** Advance every particle along its streamline; wind is the speed relative to REFERENCE_KMH. */
    update(dt, wind, colourBySpeed) {
        const attrs = this.points.geometry.attributes;
        const pos = attrs.position.array, col = attrs.color.array, size = attrs.aSize.array, alpha = attrs.aAlpha.array;
        const rate = 2.4 * wind * dt;
        const colour = this._colour || (this._colour = new THREE.Color());
        for (let k = 0; k < this.count; k++) {
            const l = this.lines[this.line[k]];
            let seg = this.seg[k];
            const speed = l.speeds[seg], turb = l.turb[seg];
            let s = this.s[k] + rate * speed;
            if (s >= l.len) { s -= l.len; seg = 0; }
            while (seg < l.cum.length - 2 && l.cum[seg + 1] < s) seg++;
            this.s[k] = s;
            this.seg[k] = seg;
            const t = (s - l.cum[seg]) / Math.max(1e-6, l.cum[seg + 1] - l.cum[seg]);
            // Smoke spreads slowly in clean air (a smooth wander of the whole filament) and
            // quickly once it has been churned up (each particle scattered on its own)
            const wander = 0.004 + 0.0025 * s, scatter = 0.008 + 0.05 * turb;
            const spread = wander + scatter;
            const i0 = seg * 3;
            for (let a = 0; a < 3; a++) {
                const drift = Math.sin(l.f[a] * s + l.ph[a]) * Math.sin(l.f[(a + 1) % 3] * s * 0.6 + l.ph[(a + 2) % 3]);
                pos[k * 3 + a] = l.pts[i0 + a] + (l.pts[i0 + 3 + a] - l.pts[i0 + a]) * t
                    + drift * wander + this.off[k * 3 + a] * scatter;
            }
            size[k] = 0.04 + 1.8 * spread;
            // Thinner as it spreads; fade in at the nozzle and out before the filament restarts
            alpha[k] = 0.5 * (0.035 / (0.035 + spread)) * Math.min(1, s / 0.3, (l.len - s) / 0.8);
            if (colourBySpeed) speedColour(speed, colour).lerp(SMOKE_WHITE, 0.15);
            else colour.copy(SMOKE_WHITE);
            col[k * 3] = colour.r; col[k * 3 + 1] = colour.g; col[k * 3 + 2] = colour.b;
        }
        attrs.position.needsUpdate = true;
        attrs.color.needsUpdate = true;
        attrs.aSize.needsUpdate = true;
        attrs.aAlpha.needsUpdate = true;
    }

    dispose() {
        this.points.geometry.dispose();
    }
}

// ---------- Pressure map: per-vertex estimate from surface orientation ----------

/**
 * Rough pressure coefficient: surfaces facing the oncoming air see high pressure (stagnation),
 * air speeding along the sides and over the top gives suction, and downward-facing surfaces
 * (floor, wing undersides) get strong suction — that's where downforce comes from.
 */
function pressureAt(n, worldPos) {
    const facing = -n.x;
    let cp = facing > 0 ? facing * facing - 0.15 * (1 - facing * facing) : -0.15 - 0.3 * -facing;
    if (n.y < 0) cp -= 0.9 * -n.y * (worldPos.y < 0.35 ? 1.25 : 0.8);
    if (n.y > 0.3 && facing <= 0.2) cp -= 0.25 * n.y;
    return cp;
}

function preparePressure(entry) {
    if (entry.pressureReady) return;
    const n = new THREE.Vector3(), w = new THREE.Vector3(), color = new THREE.Color();
    const normalMatrix = new THREE.Matrix3();
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0 });
    entry.root.traverse(o => {
        if (!o.isMesh || o.userData.decal) return;
        const geometry = o.geometry.clone();
        const pos = geometry.attributes.position, nor = geometry.attributes.normal;
        normalMatrix.getNormalMatrix(o.matrixWorld);
        const colors = new Float32Array(pos.count * 3);
        for (let i = 0; i < pos.count; i++) {
            n.fromBufferAttribute(nor, i).applyMatrix3(normalMatrix).normalize();
            w.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
            ramp((pressureAt(n, w) + 1.15) / 2.15, color);
            colors[i * 3] = color.r; colors[i * 3 + 1] = color.g; colors[i * 3 + 2] = color.b;
        }
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        o.userData.livery = { geometry: o.geometry, material: o.material };
        o.userData.pressure = { geometry, material };
    });
    entry.pressureReady = true;
}

function applyPressure(entry, on) {
    if (on) preparePressure(entry);
    entry.root.traverse(o => {
        const look = on ? o.userData.pressure : o.userData.livery;
        if (o.isMesh && look) { o.geometry = look.geometry; o.material = look.material; }
    });
}

// ---------- Look inside: X-ray shell and cutaway slice ----------
// Bodywork materials in the team models; everything else (engine, suspension, cockpit…) stays solid
const SHELL = /paint|decal|carbon|number/i;

function applyXray(entry, on) {
    entry.root.traverse(o => {
        if (!o.isMesh || o.userData.decal) return;
        const m = o.material;
        if (!m.userData.solid) m.userData.solid = { transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite };
        if (on && SHELL.test(m.name)) { m.transparent = true; m.opacity = 0.14; m.depthWrite = false; }
        else Object.assign(m, m.userData.solid);
        m.needsUpdate = true;
    });
}

const cutPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);

/** Clips everything on one side of a plane that the depth slider sweeps through the car. */
function applyCutaway(entry) {
    const { box } = entry;
    const planes = state.cut ? [cutPlane] : null;
    if (state.cutAxis === 'top') {
        cutPlane.normal.set(0, -1, 0);                                        // removes y > constant
        cutPlane.constant = THREE.MathUtils.lerp(box.max.y + 0.05, 0.06, state.cutDepth);
    } else {
        cutPlane.normal.set(0, 0, -1);                                        // removes z > constant
        cutPlane.constant = THREE.MathUtils.lerp(box.max.z + 0.05, box.min.z - 0.05, state.cutDepth);
    }
    entry.root.traverse(o => {
        if (!o.isMesh) return;
        const m = o.material;
        if (m.userData.side === undefined) m.userData.side = m.side;
        m.clippingPlanes = planes;
        m.side = planes ? THREE.DoubleSide : m.userData.side;   // so the inside of cut shells is visible
        m.needsUpdate = true;
    });
}

// ---------- Top-down sprite for the racer ----------
/** Renders the current car from above (nose up) to a transparent PNG data URL. */
function renderTopDown(entry) {
    const W = 384, H = 960;
    const target = new THREE.WebGLRenderTarget(W, H);
    const cam = new THREE.OrthographicCamera(-1.2, 1.2, 3.0, -3.0, 0.1, 50);
    cam.position.set(0, 20, 0);
    cam.up.set(-1, 0, 0);
    cam.lookAt(0, 0, 0);
    const tmp = new THREE.Scene();
    tmp.environment = scene.environment;
    tmp.add(new THREE.HemisphereLight(0xffffff, 0x555566, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 1.3);
    key.position.set(2, 10, 3);
    tmp.add(key);
    const parent = entry.root.parent;
    tmp.add(entry.root);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(tmp, cam);
    const px = new Uint8Array(W * H * 4);
    renderer.readRenderTargetPixels(target, 0, 0, W, H, px);
    renderer.setRenderTarget(null);
    renderer.setClearColor(scene.background, 1);
    (parent || scene).add(entry.root);
    target.dispose();
    // Render targets are linear; convert to sRGB and flip rows while copying into a canvas
    const srgb = new Uint8ClampedArray(256);
    for (let i = 0; i < 256; i++) {
        const c = i / 255;
        srgb[i] = Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055));
    }
    const big = document.createElement('canvas');
    big.width = W; big.height = H;
    const img = big.getContext('2d').createImageData(W, H);
    for (let y = 0; y < H; y++) {
        const src = y * W * 4, dst = (H - 1 - y) * W * 4;
        for (let i = 0; i < W * 4; i += 4) {
            img.data[dst + i] = srgb[px[src + i]];
            img.data[dst + i + 1] = srgb[px[src + i + 1]];
            img.data[dst + i + 2] = srgb[px[src + i + 2]];
            img.data[dst + i + 3] = px[src + i + 3];
        }
    }
    big.getContext('2d').putImageData(img, 0, 0);
    const out = document.createElement('canvas');
    out.width = W / 2; out.height = H / 2;
    out.getContext('2d').drawImage(big, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
}

/** The car as it looks in plain showroom mode, whatever views are on, for the sprite. */
function renderLiverySprite(entry) {
    applyPressure(entry, false);
    applyXray(entry, false);
    const cut = state.cut;
    state.cut = false; applyCutaway(entry);
    const sprite = renderTopDown(entry);
    state.cut = cut; applyCutaway(entry);
    applyXray(entry, state.xray);
    applyPressure(entry, state.pressure);
    return sprite;
}

const designer = new LiveryDesigner({ renderSprite: renderLiverySprite });

/** Renders a top-down sprite for every team car that doesn't have one yet, so the racer's AI gets the real cars. */
async function prepareSprites() {
    let sprites = {};
    try { sprites = JSON.parse(localStorage.getItem('f1hub.carSprites')) || {}; } catch {}
    for (const car of CARS) {
        if (car.blank || sprites[car.id]) continue;
        try {
            const entry = await loadCar(car);
            if (current && current.id === car.id) continue;        // the shown car is rendered when you click Race
            sprites[car.id] = renderTopDown(entry);
            localStorage.setItem('f1hub.carSprites', JSON.stringify(sprites));
        } catch (err) { console.warn('sprite for', car.id, err); }
        await new Promise(r => setTimeout(r, 200));
    }
    return Object.keys(sprites);
}

// ---------- State & UI ----------
const state = {
    airflow: false, pressure: false, spin: true, wind: REFERENCE_KMH, rake: 0.35, fullField: false, speedColour: false,
    xray: false, cut: false, cutAxis: 'side', cutDepth: 0.5,
};
const carList = document.getElementById('carList');
const panel = document.getElementById('tunnelPanel');
const cutPanel = document.getElementById('cutPanel');
const panelTabs = document.getElementById('panelTabs');
const liveryPanel = document.getElementById('liveryPanel');
const raceBtn = document.getElementById('raceBtn');

panelTabs.addEventListener('click', e => {
    const btn = e.target.closest('[data-tab]');
    if (btn) showTab(btn.dataset.tab);
});
function showTab(tab) {
    panelTabs.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === tab));
    carList.hidden = tab !== 'cars';
    liveryPanel.hidden = tab !== 'livery';
}

cutPanel.querySelectorAll('[data-axis]').forEach(btn => btn.addEventListener('click', () => {
    state.cutAxis = btn.dataset.axis;
    cutPanel.querySelectorAll('[data-axis]').forEach(b => b.setAttribute('aria-selected', b === btn));
    if (current) applyCutaway(cache.get(current.id));
}));
document.getElementById('cutDepth').addEventListener('input', e => {
    state.cutDepth = e.target.value / 100;
    document.getElementById('cutOut').textContent = `${e.target.value}%`;
    if (current) applyCutaway(cache.get(current.id));
});

raceBtn.addEventListener('click', e => {
    e.preventDefault();
    if (!current) return;
    const entry = cache.get(current.id);
    if (current.blank) {
        const record = designer.save();
        location.href = `/race?livery=${record.id}`;
        return;
    }
    let sprites = {};
    try { sprites = JSON.parse(localStorage.getItem('f1hub.carSprites')) || {}; } catch {}
    sprites[current.id] = renderLiverySprite(entry);
    try { localStorage.setItem('f1hub.carSprites', JSON.stringify(sprites)); } catch (err) { console.warn(err); }
    location.href = `/race?car=${current.id}`;
});
const windInput = document.getElementById('windSpeed');
const rakeInput = document.getElementById('rakeHeight');
const fullFieldInput = document.getElementById('fullField');
const speedColourInput = document.getElementById('speedColour');

function renderCarList() {
    carList.innerHTML = CARS.map(car => `
        <button type="button" class="car-option" role="radio" data-car="${car.id}" style="--team:${car.color}"
                aria-checked="${current && current.id === car.id}">
            <span>${car.name}<small>${car.blank ? 'Blank canvas' : car.team}</small></span>
        </button>`).join('');
}

carList.addEventListener('click', e => {
    const btn = e.target.closest('[data-car]');
    if (btn) selectCar(btn.dataset.car);
});

document.querySelectorAll('[data-toggle]').forEach(btn => {
    btn.addEventListener('click', () => {
        const key = btn.dataset.toggle;
        state[key] = !state[key];
        btn.setAttribute('aria-pressed', state[key]);
        applyState();
    });
});

windInput.addEventListener('input', () => {
    state.wind = +windInput.value;
    document.getElementById('windOut').textContent = `${state.wind} km/h`;
});
let rakePending = false;
rakeInput.addEventListener('input', () => {
    state.rake = rakeInput.value / 100;
    document.getElementById('rakeOut').textContent = `${state.rake.toFixed(2)} m`;
    if (rakePending) return;        // retrace at most once per frame while dragging
    rakePending = true;
    requestAnimationFrame(() => { rakePending = false; rebuildFlow(); });
});
fullFieldInput.addEventListener('change', () => {
    state.fullField = fullFieldInput.checked;
    applyState();
});
speedColourInput.addEventListener('change', () => {
    state.speedColour = speedColourInput.checked;
    applyState();
});

/** Rebuild the particle system for the current car from the rake (and the full field if asked). */
function rebuildFlow() {
    if (!current) return;
    const entry = cache.get(current.id);
    if (entry.flow) {
        scene.remove(entry.flow.group);
        entry.flow.dispose();
        entry.flow = null;
    }
    if (!state.airflow) return;
    const lines = rakeLinesAt(entry, state.rake).slice();
    if (state.fullField) lines.push(...fieldLinesOf(entry));
    entry.flow = new FlowParticles(lines);
    scene.add(entry.flow.group);
    buildRakeRig(entry.box, state.rake);
}

function applyState() {
    controls.autoRotate = state.spin;
    const aero = state.airflow || state.pressure;
    tunnel.visible = aero;
    panel.hidden = !aero;
    panel.querySelectorAll('[data-for="airflow"]').forEach(el => { el.hidden = !state.airflow; });
    panel.querySelector('[data-legend="pressure"]').hidden = !state.pressure;
    panel.querySelector('[data-legend="speed"]').hidden = !(state.airflow && state.speedColour);
    rakeRig.visible = state.airflow;
    cutPanel.hidden = !state.cut;
    if (!current) return;
    const entry = cache.get(current.id);
    applyPressure(entry, state.pressure);
    applyXray(entry, state.xray);
    applyCutaway(entry);
    if (state.airflow && !entry.collider) {
        showLoading('Preparing wind tunnel…');
        // Let the message paint before the (synchronous) build runs
        requestAnimationFrame(() => setTimeout(() => {
            ensureAero(entry);
            hideLoading();
            if (current && cache.get(current.id) === entry) rebuildFlow();
        }, 30));
        return;
    }
    rebuildFlow();
}

function showLoading(text) { loadingText.textContent = text; loadingEl.hidden = false; }
function hideLoading() { loadingEl.hidden = true; }

async function selectCar(id) {
    const car = CARS.find(c => c.id === id) || CARS[0];
    const token = ++loadToken;
    showLoading('Loading car…');
    let entry;
    try {
        entry = await loadCar(car);
    } catch (err) {
        console.error(err);
        showLoading('Couldn’t load this car.');
        return;
    }
    if (token !== loadToken) return;   // a newer selection won
    if (current) {
        const old = cache.get(current.id);
        scene.remove(old.root);
        if (old.flow) { scene.remove(old.flow.group); old.flow.dispose(); old.flow = null; }
    }
    current = car;
    scene.add(entry.root);
    if (car.blank) designer.attach(entry); else designer.detach();
    panelTabs.hidden = !car.blank;
    showTab(car.blank ? 'livery' : 'cars');
    document.getElementById('xrayBtn').disabled = !!car.blank;   // the blank model is solid — nothing inside
    document.getElementById('carName').textContent = car.name;
    document.getElementById('carTeam').textContent = car.blank ? 'Design your own livery, then race it' : car.team;
    history.replaceState(null, '', `?car=${car.id}`);
    renderCarList();
    hideLoading();
    applyState();
}

// Team colours from the site's own data, so chips match the standings pages
fetch('/api/teams').then(r => r.json()).then(teams => {
    for (const car of CARS) {
        const t = teams.find(x => x.name === car.team);
        if (t && t.primaryColor) car.color = t.primaryColor;
    }
    renderCarList();
}).catch(() => {});

// ---------- Resize & render loop ----------
function resize() {
    const { clientWidth: w, clientHeight: h } = viewport;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // World-space smoke sizes to pixels: viewport height in device pixels over the visible height at distance 1
    smokeMaterial.uniforms.uScale.value = h * renderer.getPixelRatio() / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
}
new ResizeObserver(resize).observe(viewport);
resize();

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1);
    const wind = state.wind / REFERENCE_KMH;
    if (tunnel.visible) beltTexture.offset.x -= dt * wind * 0.53;   // belt runs at the same visual speed as the air
    const entry = current && cache.get(current.id);
    if (entry && entry.flow) entry.flow.update(dt, wind, state.speedColour);
    // Wheels roll with the belt: the contact patch moves downstream, so the top turns towards the nose
    if (entry && tunnel.visible) for (const w of entry.wheels) w.pivot.rotation.z += 2.4 * wind / w.radius * dt;
    controls.update();
    renderer.render(scene, camera);
});

renderCarList();
selectCar(new URLSearchParams(location.search).get('car') || 'mercedes').then(() => setTimeout(prepareSprites, 1500));

// Debug handle for poking at the scene from the console
window.__garage = { scene, cache, designer, state, prepareSprites, get current() { return current; } };
