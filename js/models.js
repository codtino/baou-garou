// Modèles 3D générés par code, dans le style encré des cartes (aplats + contour noir).
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from '../vendor/three/addons/BufferGeometryUtils.js';
import { HOUSE } from './world.js';

const C = h => new THREE.Color(h);
const ramp = new THREE.DataTexture(new Uint8Array([80, 135, 200, 255]), 4, 1, THREE.RedFormat); ramp.needsUpdate = true; ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
export const toon = (o = {}) => new THREE.MeshToonMaterial({ gradientMap: ramp, vertexColors: true, shadowSide: THREE.DoubleSide, ...o });
export const glow = (c, o = {}) => new THREE.MeshBasicMaterial({ color: c, ...o });
export const outlineMat = (t, color = 0x050f1a) => { const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide }); m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normal * ${t.toFixed(4)};`); }; m.customProgramCacheKey = () => 'ol' + t; return m; };
export const MAT = { toon: toon(), toon2: toon({ side: THREE.DoubleSide, emissive: '#0d3d4a' }), olS: outlineMat(0.018), olB: outlineMat(0.024), olM: outlineMat(0.035), olL: outlineMat(0.06) };

/** Assemble des primitives colorées en une seule géométrie (et sa coque de contour). */
export class Builder {
  constructor() { this.g = []; this.o = []; }
  add(geo, color, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], flat = false, ol = true, q = null, fn = null } = {}) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), q || new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...(typeof s === 'number' ? [s, s, s] : s)));
    let g = geo.index ? geo.toNonIndexed() : geo.clone(); g.deleteAttribute('uv'); if (flat) g.computeVertexNormals();
    const n = g.attributes.position.count, col = new Float32Array(n * 3), c = C(color), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) { let k = c; if (fn) { v.fromBufferAttribute(g.attributes.position, i); k = fn(v, c) || c; } col.set([k.r, k.g, k.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.applyMatrix4(m); this.g.push(g);
    if (ol) { let h = g.clone(); h.deleteAttribute('normal'); h.deleteAttribute('color'); h = mergeVertices(h, 1e-3); h.computeVertexNormals(); h = h.toNonIndexed(); this.o.push(h); }
    return this;
  }
  box(w, h, d, x, y, z, c, o = {}) { return this.add(new THREE.BoxGeometry(w, h, d), c, { p: [x, y, z], ...o }); }
  cyl(a, b, h, x, y, z, c, o = {}) { return this.add(new THREE.CylinderGeometry(a, b, h, o.n || 10), c, { p: [x, y, z], ...o }); }
  ball(r, x, y, z, c, o = {}) { return this.add(new THREE.SphereGeometry(r, o.n || 12, o.n2 || 9), c, { p: [x, y, z], ...o }); }
  cone(r, h, x, y, z, c, o = {}) { return this.add(new THREE.ConeGeometry(r, h, o.n || 7), c, { p: [x, y, z], ...o }); }
  rock(r, x, y, z, c, o = {}) {
    const g = new THREE.IcosahedronGeometry(r, 1), a = g.attributes.position, seed = x * 7 + z * 3;
    for (let i = 0; i < a.count; i++) { const X = a.getX(i), Y = a.getY(i), Z = a.getZ(i), k = 0.82 + 0.3 * Math.abs(Math.sin(X * 5 / r + seed) * Math.cos(Z * 4 / r + Y * 3 / r + seed)); a.setXYZ(i, X * k, Y * k, Z * k); }
    return this.add(g, c, { p: [x, y, z], flat: true, ...o });
  }
  geo() { return this._g ||= mergeGeometries(this.g); }
  ogeo() { return this._o ||= mergeGeometries(this.o); }
  mesh(mat = MAT.toon, ol = MAT.olS, shadow = true) {
    const m = new THREE.Mesh(this.geo(), mat); m.castShadow = m.receiveShadow = shadow;
    if (ol && this.o.length) { const k = new THREE.Mesh(this.ogeo(), ol); k.raycast = () => {}; m.add(k); m.userData.ol = k; } return m;
  }
}

// ---------- maison ----------
let houseGeo;
export function makeHouse(color) {
  const { w, d, h, t, door, win } = HOUSE, X = w / 2, Z = d / 2;
  if (!houseGeo) {
    const wall = '#7f95a0', wood = '#3b3432', dark = '#28333d', stone = '#56707d', B = new Builder(), T = t;
    const W = (x0, x1, y0, y1, z) => B.box(x1 - x0, y1 - y0, T, (x0 + x1) / 2, (y0 + y1) / 2, z, wall, { ol: false });
    const f = Z - T / 2, dl = door.x - door.w / 2, dr = door.x + door.w / 2, wl = win.x - win.w / 2, wr = win.x + win.w / 2;
    W(-X, dl, 0, h, f); W(dl, dr, door.h, h, f); W(dr, wl, 0, h, f); W(wl, wr, 0, win.y0, f); W(wl, wr, win.y1, h, f); W(wr, X, 0, h, f);
    W(-X, X, 0, h, -f); B.box(T, h, d, -X + T / 2, h / 2, 0, wall, { ol: false }); B.box(T, h, d, X - T / 2, h / 2, 0, wall, { ol: false });
    B.box(w + 0.16, 0.45, d + 0.16, 0, 0.04, 0, stone); // soubassement (masqué dedans par le plancher)
    for (const x of [-X, X]) for (const z of [-Z, Z]) B.box(0.3, h + 0.1, 0.3, x, h / 2, z, wood);
    for (const z of [-Z - 0.02, Z + 0.02]) B.box(w, 0.22, 0.2, 0, h - 0.05, z, wood);
    B.box(0.14, door.h, 0.4, dl - 0.02, door.h / 2, f, wood); B.box(0.14, door.h, 0.4, dr + 0.02, door.h / 2, f, wood); B.box(door.w + 0.3, 0.16, 0.42, door.x, door.h + 0.06, f, wood);
    B.box(win.w + 0.3, 0.14, 0.46, win.x, win.y0 - 0.03, f, wood); B.box(win.w + 0.3, 0.14, 0.42, win.x, win.y1 + 0.05, f, wood);
    for (const x of [wl - 0.02, wr + 0.02]) B.box(0.12, win.y1 - win.y0, 0.4, x, (win.y0 + win.y1) / 2, f, wood);
    B.box(0.06, win.y1 - win.y0, 0.07, win.x, (win.y0 + win.y1) / 2, f, wood, { ol: false }); B.box(win.w, 0.05, 0.07, win.x, (win.y0 + win.y1) / 2 + 0.1, f, wood, { ol: false });
    for (const [x, s] of [[wl - 0.42, 1], [wr + 0.42, -1]]) { B.box(0.72, 1.3, 0.07, x, (win.y0 + win.y1) / 2, Z + 0.06, '#1f6f86'); for (const y of [1.15, 1.95]) B.box(0.72, 0.08, 0.1, x, y, Z + 0.08, '#174f63', { ol: false }); }
    // pignons
    const gab = new THREE.Shape([new THREE.Vector2(-Z, 0), new THREE.Vector2(Z, 0), new THREE.Vector2(0, 2.5)]);
    const gg = new THREE.ExtrudeGeometry(gab, { depth: T, bevelEnabled: false });
    B.add(gg, wall, { p: [-X + T, h, 0], r: [0, -Math.PI / 2, 0], ol: false }); B.add(gg, wall, { p: [X, h, 0], r: [0, -Math.PI / 2, 0], ol: false });
    for (const x of [-X, X]) { B.cyl(0.42, 0.42, 0.08, x, h + 0.95, 0, wood, { r: [0, 0, Math.PI / 2], n: 12 }); B.cyl(0.3, 0.3, 0.1, x, h + 0.95, 0, '#8fdfe8', { r: [0, 0, Math.PI / 2], n: 12, ol: false }); }
    B.box(0.95, 2.6, 0.9, 0.2, h + 1.6, -2.55, stone); B.box(1.15, 0.2, 1.1, 0.2, h + 2.95, -2.55, dark);
    // marche + tonneau + filet dehors
    B.box(1.7, 0.16, 0.8, door.x, 0.08, Z + 0.4, stone); B.cyl(0.34, 0.3, 0.85, 3.3, 0.43, Z + 0.6, '#5a4632', { n: 12 }); for (const y of [0.2, 0.66]) B.cyl(0.36, 0.36, 0.06, 3.3, y, Z + 0.6, dark, { n: 12, ol: false });
    const shell = B;
    const R = new Builder(), rl = 4.45;
    for (const s of [-1, 1]) { R.box(w + 0.9, 0.16, rl, 0, h + 1.22, s * 1.88, '#ffffff', { r: [s * 0.62, 0, 0] }); for (let k = 0; k < 5; k++) { const u = (k - 2) * 0.86; R.box(w + 0.94, 0.07, 0.1, 0, h + 1.33 - u * Math.sin(0.62), s * (1.94 + u * Math.cos(0.62)), '#9aa7b0', { r: [s * 0.62, 0, 0], ol: false }); } }
    R.box(w + 1, 0.2, 0.34, 0, h + 2.56, 0, '#c9d2d6');
    // intérieur
    const I = new Builder(), wd = '#6b4d35', wd2 = '#825f40', N = { ol: false };
    for (let k = 0; k < 10; k++) I.box(0.78, 0.06, d - T * 2, -3.52 + k * 0.782, 0.25, 0, k % 2 ? '#5c4534' : '#674e3a', N);
    for (const x of [-2.6, 0, 2.6]) I.box(0.22, 0.24, d - T * 2, x, h - 0.12, 0, wood, N); I.box(w - 0.3, 0.06, d - 0.3, 0, h + 0.03, 0, '#4a3c34', N);
    I.box(3, 0.02, 2.2, 0.2, 0.29, -0.6, '#1c5870', N); I.box(2.7, 0.025, 1.9, 0.2, 0.291, -0.6, '#2f8ba3', N); I.box(2.3, 0.03, 1.5, 0.2, 0.292, -0.6, '#123a52', N);
    // lit
    I.box(1.7, 0.35, 2.2, -2.9, 0.5, -2.25, wd); I.box(1.6, 0.2, 2.1, -2.9, 0.75, -2.25, '#dfe6e2'); I.box(1.66, 0.22, 1.45, -2.9, 0.79, -1.9, '#2a7f98'); I.box(1.66, 0.23, 0.14, -2.9, 0.795, -2.55, '#f5ecd7', N); I.box(1.1, 0.2, 0.45, -2.9, 0.92, -3, '#f5ecd7'); I.box(1.8, 1.2, 0.14, -2.9, 0.85, -3.2, wd2);
    // cheminée
    I.box(0.45, 1.5, 0.75, -0.55, 1, -3, stone); I.box(0.45, 1.5, 0.75, 0.95, 1, -3, stone); I.box(2.1, 0.3, 0.9, 0.2, 1.75, -2.95, wd2); I.box(1.4, 1.3, 0.7, 0.2, 2.5, -3.05, stone); I.box(1.2, 0.12, 0.7, 0.2, 0.32, -3, dark, N); I.box(1.1, 1.4, 0.06, 0.2, 1, -3.22, '#0d141a', N);
    for (const [x, r] of [[0, 0.5], [0.4, -0.4], [0.2, 0.1]]) I.cyl(0.07, 0.07, 0.75, x, 0.45, -2.95, '#4b3425', { r: [0, r, Math.PI / 2], n: 6 });
    I.ball(0.12, -0.5, 2.02, -2.85, '#f2d6b8'); I.cone(0.1, 0.3, 0.9, 2.05, -2.85, '#cfe9ee');
    // autel du rôle
    I.box(1.15, 0.12, 1.0, 2.7, 1.12, -2.65, '#16405a'); I.box(0.8, 0.85, 0.7, 2.7, 0.68, -2.65, '#0f2c42'); I.box(1, 0.12, 0.85, 2.7, 0.34, -2.65, '#16405a');
    // table des cartes marines
    I.box(1.15, 0.1, 1.5, 3.25, 1.05, -0.5, wd2); for (const x of [2.8, 3.7]) for (const z of [-1.1, 0.1]) I.box(0.1, 0.8, 0.1, x, 0.65, z, wd); I.box(0.85, 0.02, 1.15, 3.25, 1.115, -0.5, '#f0e3c4', N); I.cyl(0.28, 0.28, 0.03, 3.25, 1.13, -0.5, '#2f8ba3', { n: 20, ol: false }); I.cyl(0.14, 0.14, 0.04, 3.25, 1.14, -0.5, '#f5ecd7', { n: 20, ol: false });
    // étagère aux coquillages
    I.box(0.4, 0.07, 1, -3.65, 1.25, 1.75, wd2); I.box(0.4, 0.07, 1, -3.65, 1.75, 1.75, wd2); I.box(0.35, 0.9, 0.95, -3.65, 0.75, 1.75, wd); for (let k = 0; k < 4; k++) I.cone(0.11, 0.26, -3.6, 1.4, 1.4 + k * 0.23, ['#f2b8a0', '#f5ecd7', '#8fdfe8', '#e8b23a'][k], { r: [0.4 * (k % 2 ? 1 : -1), 0, 0] }); I.ball(0.11, -3.62, 1.9, 1.5, '#e3dccb'); I.ball(0.09, -3.62, 1.88, 1.9, '#c97f6a');
    // filet au mur
    for (let k = 0; k < 7; k++) { I.box(0.03, 0.03, 1.8, -3.71, 1 + k * 0.22, -0.1, '#d8c79a', { r: [k % 2 ? 0.05 : -0.05, 0, 0], ol: false }); I.box(0.03, 1.4, 0.03, -3.71, 1.65, -0.9 + k * 0.27, '#d8c79a', N); } for (const z of [-0.95, -0.4, 0.2, 0.75]) I.ball(0.09, -3.66, 2.35, z, '#c9503f');
    // coffre
    I.box(0.8, 0.5, 0.9, 3.42, 0.53, 1.7, wd2); I.cyl(0.42, 0.42, 0.88, 3.42, 0.78, 1.7, wd, { r: [Math.PI / 2, 0, 0], n: 12, s: [1, 1, 0.7] }); for (const z of [1.4, 2]) I.box(0.86, 0.6, 0.08, 3.42, 0.6, z, '#d9b25a', N); I.box(0.06, 0.16, 0.16, 3, 0.75, 1.7, '#f2d27a');
    // trappe
    I.box(1.3, 0.05, 0.12, 0.7, 0.3, 0.3, wd2); I.box(1.3, 0.05, 0.12, 0.7, 0.3, 1.5, wd2); I.box(0.12, 0.05, 1.3, 0.08, 0.3, 0.9, wd2); I.box(0.12, 0.05, 1.3, 1.32, 0.3, 0.9, wd2); I.box(1.2, 0.06, 1.2, 1.3, 0.75, 0.9, wd, { r: [0, 0, 1.25] });
    I.cyl(0.02, 0.02, 0.55, 2, h - 0.4, -1.2, dark, { ol: false, n: 5 }); I.cyl(0.16, 0.2, 0.06, 2, 2.48, -1.2, '#d9b25a', { n: 8 }); I.cyl(0.2, 0.14, 0.05, 2, 2.1, -1.2, '#d9b25a', { n: 8 });
    houseGeo = { shell, roof: R, int: I };
  }
  const G = new THREE.Group(), shell = houseGeo.shell.mesh(MAT.toon, MAT.olM), int = houseGeo.int.mesh(MAT.toon, MAT.olS);
  const roofC = C('#2b4a5e').lerp(C(color), 0.45), roof = houseGeo.roof.mesh(toon({ color: roofC }), MAT.olM); G.add(shell, int, roof); int.castShadow = false;
  const piv = new THREE.Group(); piv.position.set(door.x - door.w / 2, 0, Z - T0); const D = doorGeo().mesh(toon({ color: C('#ffffff').lerp(C(color), 0.35) }), MAT.olS); piv.add(D); G.add(piv);
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(win.w, win.y1 - win.y0), new THREE.MeshBasicMaterial({ color: '#ffb84d', transparent: true, opacity: 0.85, side: THREE.DoubleSide })); pane.position.set(win.x, (win.y0 + win.y1) / 2, Z - 0.14); G.add(pane);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), glow('#1f9db5')); water.rotation.x = -Math.PI / 2; water.position.set(0.7, 0.287, 0.9); G.add(water);
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.32, 8), glow('#ffd27a')); lamp.position.set(2, 2.29, -1.2); G.add(lamp);
  const fire = makeFire(0.8); fire.position.set(0.2, 0.42, -2.92); G.add(fire);
  return { G, door: piv, pane, lamp, fire, roof, water };
}
const T0 = HOUSE.t / 2; let dg;
function doorGeo() { if (dg) return dg; const { door } = HOUSE, B = dg = new Builder(); for (let k = 0; k < 4; k++) B.box(door.w / 4 - 0.01, door.h - 0.05, 0.09, door.w / 8 + k * door.w / 4, door.h / 2, 0, k % 2 ? '#5f7f8c' : '#6d8f9b', { ol: k === 0 }); for (const y of [0.5, 1.8]) B.box(door.w, 0.12, 0.13, door.w / 2, y, 0, '#22303a', { ol: false }); B.ball(0.06, door.w - 0.18, 1.1, 0.09, '#e5c36a'); B.ball(0.06, door.w - 0.18, 1.1, -0.09, '#e5c36a'); return B; }

export function makeFire(s = 1) {
  const g = new THREE.Group(); [['#ff7a2a', 0.26, 0.75], ['#ffb03a', 0.18, 0.55], ['#fff0b0', 0.1, 0.34]].forEach(([c, r, h], i) => { for (let k = 0; k < 3 - i; k++) { const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), glow(c, { transparent: true, opacity: 0.92 })); m.position.set((k - (2 - i) / 2) * 0.22, h / 2, i * 0.04); m.userData.k = Math.random() * 9; g.add(m); } });
  g.scale.setScalar(s); g.userData.tick = t => g.children.forEach(m => { m.scale.y = 1 + Math.sin(t * 9 + m.userData.k) * 0.2 + Math.sin(t * 17 + m.userData.k) * 0.1; m.rotation.y = t * 2 + m.userData.k; }); return g;
}

// ---------- villageois ----------
export function makeVillager(look) {
  const c = look.c, G = new THREE.Group(), B = new Builder(), skin = '#e7b48f', dark = '#22313d', cd = '#' + C(c).multiplyScalar(0.62).getHexString();
  B.cyl(0.25, 0.42, 0.95, 0, 0.95, 0, c, { n: 12 }); B.cyl(0.43, 0.45, 0.08, 0, 0.5, 0, cd, { n: 12, ol: false }); B.cyl(0.34, 0.35, 0.1, 0, 0.92, 0, '#3b2c22', { n: 12, ol: false }); B.box(0.12, 0.1, 0.05, 0, 0.92, 0.35, '#e5c36a', { ol: false });
  B.cyl(0.2, 0.27, 0.14, 0, 1.44, 0, '#f5ecd7', { n: 10 }); B.box(0.03, 0.5, 0.02, 0, 1.15, 0.315, cd, { ol: false, r: [-0.16, 0, 0] });
  B.ball(0.27, 0, 1.72, 0, skin, { s: [0.95, 1.05, 0.95] }); B.ball(0.055, 0, 1.68, 0.27, '#d9997a'); for (const x of [-0.1, 0.1]) { B.ball(0.036, x, 1.76, 0.235, '#0b1420', { ol: false }); B.box(0.11, 0.028, 0.03, x, 1.835, 0.235, '#2c211b', { ol: false, r: [0, 0, x * 1.6] }); }
  const h = look.hat;
  if (h === 0) { B.cyl(0.4, 0.46, 0.05, 0, 1.87, -0.03, c, { r: [-0.14, 0, 0], n: 14 }); B.ball(0.28, 0, 1.89, -0.01, c, { s: [1, 0.8, 1] }); B.ball(0.2, 0, 1.58, 0.1, '#8a6a4c', { s: [1, 0.8, 0.9] }); }
  if (h === 1) { B.ball(0.29, 0, 1.87, -0.02, cd, { s: [1, 0.85, 1] }); B.cyl(0.295, 0.295, 0.1, 0, 1.87, -0.01, '#f5ecd7', { n: 14 }); B.ball(0.08, 0, 2.14, -0.02, '#f5ecd7'); }
  if (h === 2) { B.cyl(0.34, 0.27, 0.14, 0, 1.97, -0.02, '#f5ecd7', { n: 14 }); B.cyl(0.28, 0.28, 0.08, 0, 1.89, 0, dark, { n: 14 }); B.box(0.36, 0.03, 0.2, 0, 1.86, 0.27, dark); B.ball(0.05, 0, 1.96, 0.3, '#4fc3dc', { ol: false }); B.ball(0.14, 0, 1.62, 0.2, '#3a2a20', { s: [1.2, 0.35, 0.5] }); }
  if (h === 3) { B.ball(0.34, 0, 1.77, -0.07, cd, { s: [1, 1.08, 0.95] }); B.cone(0.16, 0.3, 0, 2.08, -0.2, cd, { r: [-0.8, 0, 0] }); B.ball(0.255, 0, 1.72, 0.06, skin); B.ball(0.05, 0, 1.68, 0.31, '#d9997a'); for (const x of [-0.1, 0.1]) B.ball(0.036, x, 1.76, 0.295, '#0b1420', { ol: false }); }
  if (h === 4) { B.ball(0.3, 0, 1.78, -0.05, '#f5ecd7', { s: [1, 0.95, 0.95] }); B.ball(0.11, 0, 1.6, -0.3, '#f5ecd7'); B.ball(0.25, 0, 1.72, 0.06, skin); for (const x of [-0.1, 0.1]) B.ball(0.036, x, 1.76, 0.285, '#0b1420', { ol: false }); B.box(0.5, 0.06, 0.1, 0, 1.94, 0.18, c, { ol: false, r: [0.5, 0, 0] }); B.box(0.36, 0.5, 0.05, 0, 0.75, 0.39, '#f5ecd7', { r: [-0.16, 0, 0], ol: false }); }
  const body = B.mesh(MAT.toon, MAT.olS); G.add(body);
  const limb = (x, y, len, col, tip, w) => { const L = new Builder(); L.cyl(w, w * 1.1, len, 0, -len / 2, 0, col, { n: 8 }); L.ball(w * 1.15, 0, -len, tip === dark ? 0.05 : 0, tip, { s: tip === dark ? [1, 0.8, 1.5] : 1 }); const m = L.mesh(MAT.toon, MAT.olS); m.position.set(x, y, 0); G.add(m); return m; };
  const legL = limb(-0.15, 0.55, 0.46, '#3a4a57', dark, 0.11), legR = limb(0.15, 0.55, 0.46, '#3a4a57', dark, 0.11), armL = limb(-0.31, 1.36, 0.52, c, skin, 0.09), armR = limb(0.31, 1.36, 0.52, c, skin, 0.09); armL.rotation.z = -0.22; armR.rotation.z = 0.22;
  const lan = makeLantern(); lan.position.set(0, -0.78, 0.02); armR.add(lan); lan.visible = false;
  let ph = Math.random() * 9;
  return { G, lan, body, kind: 'h', anim(dt, speed) { ph += dt * (2 + speed * 3.2); const a = Math.min(1, speed / 2.5) * 0.75; legL.rotation.x = Math.sin(ph) * a; legR.rotation.x = -Math.sin(ph) * a; armL.rotation.x = -Math.sin(ph) * a * 0.8; armR.rotation.x = lan.visible ? -0.9 : Math.sin(ph) * a * 0.8; lan.rotation.x = -armR.rotation.x; body.position.y = Math.abs(Math.sin(ph)) * 0.05 * a + Math.sin(ph * 0.5) * 0.006; } };
}
export function makeLantern() {
  const B = new Builder(); B.cyl(0.1, 0.12, 0.05, 0, 0, 0, '#8a6a34', { n: 8 }); B.cyl(0.03, 0.11, 0.09, 0, 0.27, 0, '#8a6a34', { n: 8 }); for (let k = 0; k < 4; k++) B.box(0.015, 0.22, 0.015, Math.cos(k * 1.57) * 0.09, 0.13, Math.sin(k * 1.57) * 0.09, '#5c4520', { ol: false });
  const m = B.mesh(MAT.toon, MAT.olS, false), l = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.18, 8), glow('#ffcf6b')); l.position.y = 0.13; m.add(l);
  const tor = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.01, 4, 12, Math.PI), glow('#8a6a34')); tor.position.y = 0.3; m.add(tor); return m;
}

// ---------- le Baou : hippocampe monstre ----------
const PAL = {
  baou: { back: '#2c7ba3', belly: '#a9e0df', spike: '#7fd6dd', fin: '#3fa4c0', eye: '#bffcff' },
  blanc: { back: '#b9d9e8', belly: '#ffffff', spike: '#66e0f5', fin: '#4fd0ee', eye: '#7ff4ff' },
  infect: { back: '#22505c', belly: '#79ad94', spike: '#4ff0a0', fin: '#35c98c', eye: '#9dffcb' },
};
const baouCache = {}, baouMat = {};
export function makeBaou(kind = 'baou') {
  const P = PAL[kind]; let g = baouCache[kind];
  if (!g) {
    const B = new Builder(), back = C(P.back), belly = C(P.belly), ink = '#143a52';
    // [z, y, rayon]
    const pts = [[0.02, 2.36, 0.2], [-0.2, 2.12, 0.25], [-0.2, 1.8, 0.3], [0.0, 1.46, 0.4], [0.06, 1.12, 0.42], [-0.08, 0.78, 0.33], [-0.24, 0.48, 0.23], [-0.2, 0.22, 0.17], [0.04, 0.08, 0.135], [0.3, 0.16, 0.11], [0.36, 0.38, 0.085], [0.2, 0.48, 0.065], [0.1, 0.36, 0.05], [0.19, 0.28, 0.035]];
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(0, p[1], p[0]))), N = 30, up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N, p = curve.getPoint(u), tg = curve.getTangent(u).negate(), f = u * (pts.length - 1), k = Math.floor(f), r = THREE.MathUtils.lerp(pts[k][2], pts[Math.min(k + 1, pts.length - 1)][2], f - k), q = new THREE.Quaternion().setFromUnitVectors(up, tg), len = curve.getLength() / N * 1.3;
      const nrm = new THREE.Vector3(0, 0, 1).applyQuaternion(q); // côté ventre = +z local
      B.add(new THREE.CylinderGeometry(r * 0.93, r * 1.09, len, 12), P.back, { p: [0, p.y, p.z], q, flat: r < 0.15, fn: v => v.z > r * 0.25 ? belly : v.y < -len * 0.3 ? back.clone().multiplyScalar(0.72) : back });
      if (u < 0.82 && i % 2 === 0) { const s = 0.1 + r * 0.55, qs = new THREE.Quaternion().setFromUnitVectors(up, nrm.clone().negate().addScaledVector(tg, 0.5).normalize()); B.add(new THREE.ConeGeometry(r * 0.22, s, 5), P.spike, { p: [0, p.y - nrm.y * (r + s * 0.3), p.z - nrm.z * (r + s * 0.3)], q: qs }); for (const x of [-1, 1]) B.add(new THREE.ConeGeometry(r * 0.13, r * 0.4, 4), P.spike, { p: [x * r * 0.98, p.y, p.z - nrm.z * r * 0.25], r: [0, 0, -x * 1.45], ol: false }); }
    }
    // tête
    B.ball(0.31, 0, 2.52, 0.12, P.back, { s: [0.8, 0.9, 1.1] }); B.cyl(0.11, 0.2, 0.62, 0, 2.43, 0.58, P.back, { r: [1.75, 0, 0] }); B.ball(0.13, 0, 2.37, 0.88, P.back, { s: [1, 0.8, 0.9] }); B.cyl(0.05, 0.12, 0.5, 0, 2.2, 0.5, P.belly, { r: [2.15, 0, 0], s: [1.1, 1, 0.5] }); B.ball(0.07, 0, 2.05, 0.69, P.belly);
    for (const x of [-1, 1]) {
      for (let k = 0; k < 5; k++) { B.cone(0.022, 0.1, x * 0.085, 2.3 - k * 0.004, 0.45 + k * 0.1, '#f7fbf5', { r: [Math.PI, 0, 0], n: 4, ol: false }); if (k < 4) B.cone(0.018, 0.08, x * 0.065, 2.24 - k * 0.045, 0.42 + k * 0.075, '#f7fbf5', { n: 4, ol: false }); }
      B.box(0.16, 0.05, 0.24, x * 0.17, 2.69, 0.27, ink, { r: [0.35, x * 0.35, x * 0.45], ol: false }); B.ball(0.03, x * 0.08, 2.43, 0.98, ink, { ol: false });
      for (let k = 0; k < 4; k++) B.cone(0.075, 0.36, x * (0.26 + k * 0.015), 2.5 - k * 0.12, -0.1 - k * 0.05, P.spike, { r: [-1.2 - k * 0.22, 0, -x * 0.55], s: [0.5, 1, 1] });
    }
    for (let k = 0; k < 6; k++) { const a = -0.45 + k * 0.42, L = 0.46 - Math.abs(k - 2) * 0.05; B.cone(0.09, L, 0, 2.55 + Math.cos(a) * 0.4, 0.06 - Math.sin(a) * 0.4, P.spike, { r: [-a, 0, 0], s: [0.45, 1, 1], n: 5 }); }
    // nageoires (éventails)
    const fan = (n, L, spread) => { const s = []; for (let i = 0; i < n; i++) { const a = -spread / 2 + spread * i / (n - 1), b = a + spread / (n - 1) / 2, l = L * (0.75 + 0.25 * Math.sin((i + 1) / n * Math.PI)); s.push([Math.cos(a) * l, Math.sin(a) * l]); if (i < n - 1) s.push([Math.cos(b) * l * 0.72, Math.sin(b) * l * 0.72]); } const v = [], c = [], a1 = C(P.fin).multiplyScalar(0.55), a2 = C(P.spike); for (let i = 0; i < s.length - 1; i++) { v.push(0, 0, 0, 0, s[i][1], -s[i][0], 0, s[i + 1][1], -s[i + 1][0]); c.push(a1.r, a1.g, a1.b, a2.r, a2.g, a2.b, a2.r, a2.g, a2.b); } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); q.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); q.computeVertexNormals(); return q; };
    g = baouCache[kind] = { B, dorsal: fan(6, 0.95, 1.5), side: fan(5, 0.6, 1.2) };
  }
  const G = new THREE.Group(), K = new THREE.Group(), m = g.B.mesh(baouMat[kind] ||= toon({ emissive: C(P.back).multiplyScalar(0.28) }), MAT.olB); K.add(m); G.add(K);
  const eyes = []; for (const x of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 6), glow(P.eye)); e.position.set(x * 0.2, 2.585, 0.3); e.scale.set(0.7, 0.75, 1.25); K.add(e); eyes.push(e); }
  const fm = MAT.toon2, dor = new THREE.Mesh(g.dorsal, fm); dor.position.set(0, 1.15, -0.28); K.add(dor); const sd = [-1, 1].map(x => { const s = new THREE.Mesh(g.side, fm); s.position.set(x * 0.36, 1.5, 0.05); s.rotation.y = x * -0.9; K.add(s); return s; });
  K.scale.setScalar(1.12); let ph = Math.random() * 9;
  return { G, K, kind: 'b', anim(dt, speed) { ph += dt; K.position.y = 0.22 + Math.sin(ph * 2.2) * 0.09; K.rotation.x = Math.min(0.28, speed * 0.06) + Math.sin(ph * 1.6) * 0.03; K.rotation.z = Math.sin(ph * 1.9) * 0.05; dor.rotation.y = Math.sin(ph * 9) * 0.35; sd[0].rotation.y = 0.9 + Math.sin(ph * 11) * 0.3; sd[1].rotation.y = -0.9 - Math.sin(ph * 11) * 0.3; } };
}
export function makeGhost() {
  const b = makeBaou('blanc'), mat = new THREE.MeshBasicMaterial({ color: '#8ff0ff', transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  b.G.traverse(o => { if (o.isMesh) { if (o.material.side === THREE.BackSide) o.visible = false; else o.material = mat; o.castShadow = false; } }); b.K.scale.setScalar(0.5); b.kind = 'g'; return b;
}

// ---------- décor ----------
export function makePhare() {
  const G = new THREE.Group(), B = new Builder(); B.rock(7, 0, -2.6, 0, '#33495a', { s: [1.2, 0.8, 1.1] }); B.rock(3.4, 5.5, -1.2, 2.5, '#2b3f4f'); B.rock(2.6, -5, -1, 3, '#2b3f4f'); B.rock(3, 1, -1, -6, '#33495a');
  for (let k = 0; k < 6; k++) B.cyl(2.2 - k * 0.2 - 0.2, 2.2 - k * 0.2, 2.4, 0, 3.4 + k * 2.4, 0, k % 2 ? '#1d5f7a' : '#e9eee8', { n: 16 });
  B.cyl(1.9, 1.5, 0.4, 0, 17, 0, '#22303a', { n: 16 }); B.cyl(0.2, 1.5, 1.4, 0, 20.2, 0, '#1d5f7a', { n: 12 }); B.ball(0.25, 0, 21, 0, '#e5c36a'); for (let k = 0; k < 6; k++) B.box(0.12, 2.2, 0.12, Math.cos(k * 1.047) * 1.15, 18.3, Math.sin(k * 1.047) * 1.15, '#22303a', { ol: false });
  G.add(B.mesh(MAT.toon, MAT.olL)); const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 8), glow('#31556a')); bulb.position.y = 18.3; G.add(bulb);
  const rings = []; for (let k = 0; k < 6; k++) { const r = new THREE.Mesh(new THREE.TorusGeometry(2.22 - k * 0.2, 0.1, 6, 24), glow('#17384a')); r.rotation.x = Math.PI / 2; r.position.y = 2.4 + k * 2.4; G.add(r); rings.push(r); }
  const cg = new THREE.CylinderGeometry(0.5, 7, 70, 20, 1, true); cg.translate(0, -35, 0); cg.rotateX(-Math.PI / 2);
  const bm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { o: { value: 0 } }, vertexShader: 'varying float d; void main(){ d=length(position)/70.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float o; varying float d; void main(){ gl_FragColor=vec4(vec3(1.,.9,.6)*o*pow(max(0.,1.-d),1.6)*.45,1.);\n#include <colorspace_fragment>\n}' });
  const beam = new THREE.Group(); for (const s of [0, Math.PI]) { const m = new THREE.Mesh(cg, bm); m.rotation.y = s; beam.add(m); } beam.position.y = 18.3; G.add(beam); return { G, bulb, rings, beam, bm };
}
export function makeMenhir(logo) {
  const G = new THREE.Group(), B = new Builder(), g = new THREE.CylinderGeometry(0.55, 1.45, 4.6, 9, 7), a = g.attributes.position;
  for (let i = 0; i < a.count; i++) { const y = a.getY(i), th = Math.atan2(a.getZ(i), a.getX(i)), k = 1 + 0.1 * Math.sin(th * 3 + y * 1.7) + 0.07 * Math.sin(y * 4 + th * 2); a.setXYZ(i, a.getX(i) * k + y * 0.05, y, a.getZ(i) * k * 0.82); }
  B.add(g, '#7d8f97', { p: [0, 2.2, 0], flat: true, fn: v => C(v.y < -1.6 ? '#4d6a5c' : v.y > 1.7 ? '#93a5ab' : '#7d8f97') }); for (let k = 0; k < 9; k++) { const t = k / 9 * 6.283; B.rock(0.34 + (k % 3) * 0.1, Math.cos(t) * 1.75, 0.05, Math.sin(t) * 1.6, k % 2 ? '#5d727d' : '#6d828b'); }
  G.add(B.mesh(MAT.toon, MAT.olM)); const mat = new THREE.MeshBasicMaterial({ map: logo, transparent: true, color: '#7fe8f5', depthWrite: false });
  for (const s of [0, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.6), mat); p.position.set(0.05, 2.35, (s ? -1 : 1) * 1.04); p.rotation.set(s ? 0.16 : -0.16, s ? Math.PI : 0, 0, 'YXZ'); G.add(p); }
  return { G, mat };
}
export function makeProps(L) {
  const G = new THREE.Group(), B = new Builder(), wd = '#6b4d35', wd2 = '#86623f', P = L.pier, rs = k => { const x = Math.sin(k * 127.1) * 43758.5; return x - Math.floor(x); };
  for (let x = P.x0, k = 0; x < P.x1 - 3; x += 0.62, k++) B.box(0.56, 0.12, P.w * 2 + 0.3, x, 0.12, (rs(k) - 0.5) * 0.12, k % 2 ? wd : wd2, { ol: false });
  for (let x = L.island + 1; x < P.x1 - 3; x += 4) for (const s of [-1, 1]) { B.cyl(0.16, 0.18, 4.2, x, -0.9, s * (P.w + 0.1), '#4a3728', { n: 8 }); B.cyl(0.2, 0.2, 0.12, x, 1.2, s * (P.w + 0.1), '#f5ecd7', { n: 8 }); }
  B.box(3.6, 0.1, 0.85, P.x1 - 1.6, 0.2, 0, '#a37a4e'); // la planche
  // barque
  for (const [bx, bz, r] of [[L.island + 7, 5.5, 0.4], [L.island + 12, -6, -0.3]]) { B.add(new THREE.SphereGeometry(1.3, 12, 8, 0, 6.283, Math.PI / 2, Math.PI / 2), '#1d5f7a', { p: [bx, -0.55, bz], r: [0, r, 0], s: [1.9, 0.62, 0.8] }); B.box(0.3, 0.08, 1.7, bx, -0.62, bz, wd2, { r: [0, r, 0] }); B.cyl(0.05, 0.06, 3.4, bx, 1, bz, wd, { n: 6 }); B.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1.5, 0, 0.1, 0, 2.5, 0, 0, 2.5, 0, 1.5, 0, 0.1, 0, 0, 0], 3)).setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1], 3)).setAttribute('uv', new THREE.Float32BufferAttribute(new Array(12).fill(0), 2)), '#f0e6cf', { p: [bx, 0, bz], ol: false }); }
  // étal du marchand
  const S = L.stall; B.box(2.6, 0.95, 1, S.x, 0.48, S.z, wd2); B.box(2.8, 0.1, 1.2, S.x, 1, S.z, wd); for (const x of [-1.25, 1.25]) for (const z of [-0.5, 0.5]) B.cyl(0.05, 0.05, 2.5, S.x + x, 1.25, S.z + z, wd, { n: 6 }); for (let k = 0; k < 6; k++) B.box(0.48, 0.07, 1.7, S.x - 1.2 + k * 0.48, 2.55, S.z, k % 2 ? '#f5ecd7' : '#1f7f98', { r: [0.2, 0, 0], ol: k === 0 });
  for (let k = 0; k < 7; k++) B.ball(0.08, S.x - 1 + k * 0.17, 1.12, S.z + 0.2 - (k % 2) * 0.15, '#eef6f2', { ol: false }); B.cyl(0.09, 0.12, 0.34, S.x + 0.6, 1.22, S.z, '#3fb88a', { n: 8 }); B.cyl(0.04, 0.05, 0.14, S.x + 0.6, 1.45, S.z, '#8a5a3c', { n: 6 }); B.box(0.34, 0.1, 0.26, S.x + 0.98, 1.1, S.z + 0.1, '#8a3f3a'); B.cyl(0.35, 0.3, 0.8, S.x - 1.7, 0.4, S.z + 0.3, '#5a4632', { n: 12 }); B.box(0.6, 0.5, 0.6, S.x + 1.75, 0.25, S.z - 0.2, wd);
  // foyer
  for (let k = 0; k < 9; k++) B.rock(0.2, 2.9 + Math.cos(k * 0.7) * 0.68, 0.08, 2.1 + Math.sin(k * 0.7) * 0.68, '#5d727d'); for (let k = 0; k < 4; k++) B.cyl(0.08, 0.09, 0.95, 2.9, 0.22, 2.1, '#4b3425', { r: [0.3, k * 0.8, Math.PI / 2 - 0.2], n: 6 });
  // pavés du cercle, rochers, herbes, réverbères
  for (let k = 0; k < 70; k++) { const a = rs(k) * 6.283, r = L.island + (rs(k + 99) - 0.4) * 3; if (Math.abs(Math.sin(a) * r) < 3.4 && Math.cos(a) > 0) continue; B.rock(0.5 + rs(k + 7) * 1.3, Math.cos(a) * r, -0.5 + rs(k + 3) * 0.4, Math.sin(a) * r, ['#3c5262', '#465f6e', '#334655'][k % 3]); }
  for (let k = 0; k < 240; k++) { const a = rs(k + 300) * 6.283, r = 10 + rs(k + 500) * (L.island - 12), x = Math.cos(a) * r, z = Math.sin(a) * r; if (L.houses.some(h => Math.hypot(h.x - x, h.z - z) < 6 || Math.abs(Math.atan2(Math.sin(a - h.a), Math.cos(a - h.a))) * r < 1.6) || Math.abs(z) < 2.6 && x > 0) continue; const s = 0.25 + rs(k) * 0.35; for (let j = 0; j < 3; j++) B.cone(0.05, s, x + (j - 1) * 0.09, s / 2, z + (j % 2) * 0.08, j % 2 ? '#5b8f76' : '#437a68', { r: [(j - 1) * 0.2, 0, (1 - j) * 0.35], n: 3, ol: false }); }
  const lamps = []; L.houses.forEach((h, i) => { if (i % 2) return; const a = h.a + Math.PI / (L.n + 1), r = L.R - 7, x = Math.cos(a) * r, z = Math.sin(a) * r; B.cyl(0.05, 0.09, 2.7, x, 1.35, z, '#22303a', { n: 6 }); B.cyl(0.02, 0.2, 0.16, x, 2.98, z, '#22303a', { n: 6 }); lamps.push([x, 2.78, z]); });
  // les restes d'un navire échoué
  const wa = -1.9, wr = L.island + 5, wx = Math.cos(wa) * wr, wz = Math.sin(wa) * wr; for (let k = 0; k < 6; k++) for (const s of [-1, 1]) B.box(0.22, 3.6 - Math.abs(k - 2.5) * 0.5, 0.2, wx + k * 1.1 - 3, 0.2, wz + s * (1.5 - Math.abs(k - 2.5) * 0.25), '#4a3728', { r: [s * 0.35, 0, 0.15] }); B.cyl(0.12, 0.16, 8, wx, 2.5, wz, '#4a3728', { r: [0.2, 0, 0.5], n: 8 });
  G.add(B.mesh(MAT.toon, MAT.olM)); const lm = glow('#ffd27a'); const lg = []; for (const p of lamps) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), lm); m.position.set(...p); G.add(m); lg.push(m); }
  const fire = makeFire(1.5); fire.position.set(2.9, 0.15, 2.1); G.add(fire); return { G, fire, lm };
}

/** Objet posé sur l'autel selon le rôle. */
export function makeRelic(role) {
  const G = new THREE.Group(), B = new Builder(); let gl = null; const orb = (r, c, y = 0.3, o = {}) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), glow(c, o)); m.position.y = y; G.add(m); return m; };
  const gold = '#d9b25a', st = '#b9cbd3';
  switch (role) {
    case 'voyante': B.cyl(0.16, 0.22, 0.12, 0, 0.06, 0, gold, { n: 10 }); gl = orb(0.22, '#7ff0f0', 0.32, { transparent: true, opacity: 0.85 }); break;
    case 'sorciere': B.ball(0.3, 0, 0.26, 0, '#1b2730', { s: [1, 0.8, 1] }); B.cyl(0.3, 0.26, 0.08, 0, 0.44, 0, '#2b3b46', { n: 14 }); gl = orb(0.24, '#7dffd2', 0.44); gl.scale.y = 0.25; B.cyl(0.05, 0.08, 0.2, 0.42, 0.1, 0.2, '#8fe36b', { n: 8 }); B.cyl(0.05, 0.08, 0.2, -0.42, 0.1, 0.2, '#b574c9', { n: 8 }); break;
    case 'salvateur': B.cyl(0.36, 0.3, 0.07, 0, 0.42, 0, '#1d4f78', { r: [1.25, 0, 0], n: 6 }); B.cyl(0.28, 0.24, 0.09, 0, 0.42, 0.01, st, { r: [1.25, 0, 0], n: 6 }); gl = orb(0.07, '#bfefff', 0.44); gl.position.z = 0.08; break;
    case 'chasseur': B.cyl(0.025, 0.03, 1, 0, 0.3, 0, '#8a5a3c', { r: [0, 0, 1.2], n: 6 }); B.cone(0.07, 0.24, 0.52, 0.5, 0, st, { r: [0, 0, -1.94 + 3.14 - 1.57] }); gl = orb(0.05, '#ffcf6b', 0.14); break;
    case 'petitefille': { const l = makeLantern(); l.scale.setScalar(1.7); G.add(l); gl = l; break; }
    case 'cupidon': B.add(new THREE.TorusGeometry(0.34, 0.03, 6, 18, Math.PI), gold, { p: [0, 0.35, 0], r: [0, 0, -1.57] }); B.cyl(0.015, 0.015, 0.7, 0.02, 0.35, 0, '#7df0e0', { r: [0, 0, 1.57], n: 5 }); gl = orb(0.07, '#7df0e0', 0.35); gl.position.x = 0.4; break;
    case 'flute': B.cyl(0.04, 0.045, 0.85, 0, 0.25, 0, '#c9a15a', { r: [0, 0.3, 1.45], n: 8 }); for (let k = 0; k < 4; k++) B.ball(0.02, -0.15 + k * 0.1, 0.29 - k * 0.012, 0.03, '#22303a', { ol: false }); gl = orb(0.06, '#c38be8', 0.5); break;
    case 'comedien': case 'voleur': B.box(0.55, 0.25, 0.36, 0, 0.13, 0, '#6b4d35'); B.box(0.57, 0.1, 0.38, 0, 0.32, 0, '#86623f'); B.box(0.08, 0.14, 0.04, 0, 0.26, 0.19, gold); gl = orb(0.06, '#7fd0ff', 0.48); break;
    case 'ange': B.cyl(0.02, 0.03, 0.9, 0, 0.45, 0, gold, { n: 6 }); for (const x of [-0.12, 0, 0.12]) B.cone(0.035, 0.22, x, 0.95, 0, gold, { n: 5 }); B.box(0.28, 0.03, 0.03, 0, 0.85, 0, gold); gl = orb(0.07, '#a8f4ff', 0.7); break;
    case 'ancien': B.cyl(0.025, 0.035, 0.95, 0, 0.47, 0, '#8a5a3c', { n: 6 }); B.ball(0.09, 0, 0.98, 0, gold); gl = orb(0.05, '#bfefff', 1.1); break;
    case 'idiot': B.cone(0.17, 0.5, 0, 0.2, 0, '#f2d6b8', { r: [1.2, 0.4, 0], n: 10 }); B.ball(0.18, 0, 0.2, 0.15, '#f2b8a0', { s: [1, 0.8, 0.7] }); gl = orb(0.05, '#f2c14e', 0.5); break;
    case 'bouc': B.cyl(0.1, 0.22, 0.6, 0, 0.3, 0, '#8b979c', { n: 7, flat: true }); gl = orb(0.05, '#7fe8f5', 0.35); gl.position.z = 0.17; break;
    case 'baou': case 'baou2': case 'infect': case 'blanc': B.cyl(0.3, 0.36, 0.1, 0, 0.05, 0, '#123247', { n: 8 }); { const b = makeBaou(role === 'baou2' ? 'baou' : role); b.G.scale.setScalar(0.3); b.G.position.y = 0.05; G.add(b.G); gl = orb(0.05, role === 'infect' ? '#58e6a0' : '#7ff4ff', 0.14); gl.position.z = 0.28; } break;
    default: B.cyl(0.3, 0.24, 0.06, 0, 0.36, 0, '#16405a', { r: [1.3, 0, 0], n: 6 }); B.cyl(0.2, 0.16, 0.08, 0, 0.36, 0.01, '#8fdfe8', { r: [1.3, 0, 0], n: 6 }); gl = orb(0.04, '#ffd27a', 0.65);
  }
  if (B.g.length) G.add(B.mesh(MAT.toon, MAT.olS)); G.userData.glow = gl; return G;
}
