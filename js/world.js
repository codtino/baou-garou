// Plan de l'île, partagé par le moteur (bots) et l'affichage 3D (collisions).
export const HOUSE = { w: 8, d: 7, h: 3.1, t: 0.24, door: { x: -1.8, w: 1.4, h: 2.3 }, win: { x: 1.6, w: 2.1, y0: 0.95, y1: 2.15 } };
export const STATIONS = {
  filet: { x: -3.5, z: -0.1 }, feu: { x: 0.2, z: -2.9 }, peche: { x: 0.7, z: 0.9 }, coquille: { x: -3.6, z: 1.75 }, carte: { x: 3.2, z: -0.5 },
  role: { x: 2.7, z: -2.6 }, coffre: { x: 3.4, z: 1.7 }, lit: { x: -2.9, z: -2.3 },
};
// Boîtes de collision du mobilier, en repère maison [x0,z0,x1,z1]
const FURN = [[-3.9, -3.4, -1.9, -1.35], [-0.75, -3.4, 1.15, -2.75], [2.1, -3.2, 3.3, -2.1], [2.65, -1.3, 3.9, 0.3], [3.0, 1.25, 3.9, 2.15], [-3.9, 1.3, -3.45, 2.2]];
const WALLS = (() => {
  const { w, d, t, door } = HOUSE, X = w / 2, Z = d / 2;
  return [[-X, -Z, X, -Z + t], [-X, -Z, -X + t, Z], [X - t, -Z, X, Z], [-X, Z - t, door.x - door.w / 2, Z], [door.x + door.w / 2, Z - t, X, Z]];
})();
const DOOR = [HOUSE.door.x - 0.7, HOUSE.d / 2 - HOUSE.t, HOUSE.door.x + 0.7, HOUSE.d / 2];

export function makeLayout(n) {
  const slots = n + 1, R = Math.max(19, slots * 2.0), houses = [];
  for (let i = 0; i < n; i++) {
    const a = ((i + 1) / slots) * Math.PI * 2, x = Math.cos(a) * R, z = Math.sin(a) * R;
    houses.push({ i, a, x, z, rot: Math.atan2(-Math.cos(a), -Math.sin(a)) });
  }
  return { n, R, island: R + 11, houses, pier: { x0: R + 3, x1: R + 30, w: 1.7 }, stall: { x: R * 0.5, z: -3.6 }, phare: { x: -(R + 34), z: 12 } };
}
export function toWorld(h, lx, lz) { const c = Math.cos(h.rot), s = Math.sin(h.rot); return { x: h.x + lx * c + lz * s, z: h.z - lx * s + lz * c }; }
export function toLocal(h, x, z) { const c = Math.cos(h.rot), s = Math.sin(h.rot), dx = x - h.x, dz = z - h.z; return { x: dx * c - dz * s, z: dx * s + dz * c }; }
export function houseAt(L, x, z) { for (const h of L.houses) { const l = toLocal(h, x, z); if (Math.abs(l.x) < HOUSE.w / 2 && Math.abs(l.z) < HOUSE.d / 2) return h.i; } return -1; }
export function circleSpot(L, i, r = 6.4) { const h = L.houses[i]; return { x: Math.cos(h.a) * r, z: Math.sin(h.a) * r }; }

function pushBox(p, b, r) {
  const cx = Math.max(b[0], Math.min(p.x, b[2])), cz = Math.max(b[1], Math.min(p.z, b[3])), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
  if (d >= r) return;
  if (d > 1e-5) { p.x = cx + dx / d * r; p.z = cz + dz / d * r; return; }
  const o = [p.x - b[0], b[2] - p.x, p.z - b[1], b[3] - p.z], m = o.indexOf(Math.min(...o));
  if (m === 0) p.x = b[0] - r; else if (m === 1) p.x = b[2] + r; else if (m === 2) p.z = b[1] - r; else p.z = b[3] + r;
}
function pushCircle(p, x, z, R) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (d < R && d > 1e-5) { p.x = x + dx / d * R; p.z = z + dz / d * R; } }
/** Corrige la position du joueur. openDoor(i) indique si la porte i se franchit. */
export function collide(L, p, openDoor, r = 0.32) {
  for (const h of L.houses) {
    if (Math.hypot(p.x - h.x, p.z - h.z) > 7) continue;
    const l = toLocal(h, p.x, p.z);
    for (const b of WALLS) pushBox(l, b, r);
    if (!openDoor(h.i)) pushBox(l, DOOR, r);
    if (Math.abs(l.x) < 4 && Math.abs(l.z) < 3.5) for (const b of FURN) pushBox(l, b, r);
    const w = toWorld(h, l.x, l.z); p.x = w.x; p.z = w.z;
  }
  pushCircle(p, 0, 0, 1.7 + r); pushCircle(p, 2.9, 2.1, 0.85 + r);
  pushCircle(p, L.stall.x, L.stall.z, 1.5 + r);
  if (p.x > L.island - 2.5 && Math.abs(p.z) < L.pier.w + 0.5) {
    p.x = Math.min(p.x, L.pier.x1 - 0.5); p.z = Math.max(-L.pier.w + 0.2, Math.min(L.pier.w - 0.2, p.z));
  } else { const d = Math.hypot(p.x, p.z), M = L.island - 1.5; if (d > M) { p.x *= M / d; p.z *= M / d; } }
  return p;
}
