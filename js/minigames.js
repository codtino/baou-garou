// Petits travaux de nuit. Chaque jeu renvoie true (réussi) ou false (abandonné).
import { play } from './audio.js';
import { TASKS } from './roles.js';

const HELP = {
  filet: 'Clique sur chaque nœud cassé pour le renouer.', feu: 'Appuie à répétition (clic ou Espace) : garde la flamme dans la zone claire.', peche: 'Clic ou Espace quand le poisson passe dans la zone. Trois prises !', coquille: 'Écoute la mélodie des coquillages, puis rejoue-la.', carte: 'Clique sur les anneaux pour reformer la carte.',
};
let current = null;
export const inGame = () => !!current;
export function abort() { current?.(false); }

export function playTask(id, title) {
  abort(); const box = document.getElementById('mini'); box.innerHTML = `<div class="panel mini"><h3>${title || TASKS[id]}</h3><p>${HELP[id]}</p><canvas width="640" height="400"></canvas><button class="btn ghost" data-x>Laisser tomber</button></div>`; box.hidden = false;
  const cv = box.querySelector('canvas'), x = cv.getContext('2d'), st = { on: true };
  return new Promise(res => {
    let raf, last = performance.now(); const keys = e => { if (e.code === 'Space' || e.code === 'KeyE') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) g.press?.(); } if (e.code === 'Escape') end(false); };
    const end = ok => { if (!st.on) return; st.on = false; cancelAnimationFrame(raf); removeEventListener('keydown', keys, true); current = null; play(ok ? 'ok' : 'click'); if (ok) { box.querySelector('.mini').classList.add('won'); setTimeout(() => { if (!current) box.hidden = true; }, 420); } else box.hidden = true; res(ok); };
    current = end; const g = GAMES[id](end); addEventListener('keydown', keys, true); box.querySelector('[data-x]').onclick = () => end(false);
    cv.onpointerdown = e => { const r = cv.getBoundingClientRect(); g.down?.((e.clientX - r.left) / r.width * 640, (e.clientY - r.top) / r.height * 400, e.button); g.press?.(); }; cv.oncontextmenu = e => e.preventDefault();
    const loop = n => { if (!st.on) return; const dt = Math.min(0.05, (n - last) / 1000); last = n; bg(x); g.draw(x, dt); raf = requestAnimationFrame(loop); }; raf = requestAnimationFrame(loop);
  });
}
const R = (a, b) => a + Math.random() * (b - a), TAU = 6.2832;
function bg(x) { const g = x.createLinearGradient(0, 0, 0, 400); g.addColorStop(0, '#0d2b42'); g.addColorStop(1, '#0a1c2d'); x.fillStyle = g; x.fillRect(0, 0, 640, 400); x.strokeStyle = '#1d5f7a'; x.lineWidth = 2; x.strokeRect(10, 10, 620, 380); x.strokeRect(16, 16, 608, 368); }
const GAMES = {
  filet(end) {
    const W = 9, H = 5, bad = new Set(); while (bad.size < 7) bad.add((Math.random() * W | 0) + (Math.random() * H | 0) * W); let t = 0, left = 7; const fix = {}; const P = i => { const a = i % W, b = i / W | 0; return [80 + a * 60 + Math.sin(t * 1.4 + b) * 7, 70 + b * 62 + Math.sin(t * 1.1 + a * 0.7) * 9]; };
    return { down(mx, my) { for (const i of bad) { const [a, b] = P(i); if (Math.hypot(a - mx, b - my) < 30) { bad.delete(i); fix[i] = 1; play('shell', left-- % 4); if (!bad.size) setTimeout(() => end(true), 250); return; } } }, draw(x, dt) {
      t += dt; x.strokeStyle = '#d8c79a'; x.lineWidth = 4; for (let i = 0; i < W * H; i++) { const [a, b] = P(i); for (const j of [i % W < W - 1 ? i + 1 : -1, i + W < W * H ? i + W : -1]) { if (j < 0) continue; const [c, d] = P(j), cut = bad.has(i) || bad.has(j); x.globalAlpha = cut ? 0.25 : 1; x.setLineDash(cut ? [8, 12] : []); x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke(); } } x.globalAlpha = 1; x.setLineDash([]);
      for (let i = 0; i < W * H; i++) { const [a, b] = P(i), k = bad.has(i); if (k) { x.fillStyle = 'rgba(79,195,220,.25)'; x.beginPath(); x.arc(a, b, 20 + Math.sin(t * 5) * 4, 0, TAU); x.fill(); } x.fillStyle = k ? '#7ff4ff' : fix[i] ? '#ffcf6b' : '#a98f5e'; x.beginPath(); x.arc(a, b, k ? 10 : 7, 0, TAU); x.fill(); } } };
  },
  feu(end) {
    let v = 0.25, hold = 0, t = 0, z = 0.62; return { press() { v = Math.min(1, v + 0.085); play('step', 0.7); }, draw(x, dt) {
      t += dt; v = Math.max(0.04, v - dt * 0.24); z = 0.62 + Math.sin(t * 0.8) * 0.13; const on = Math.abs(v - z) < 0.15; hold = Math.max(0, hold + (on ? dt : -dt * 0.5)); if (hold > 2.6) end(true);
      for (const [c, k] of [['#e8552a', 1], ['#ffa03a', 0.7], ['#fff0b0', 0.38]]) { x.fillStyle = c; x.beginPath(); const h = 290 * v * k + 20, w = 92 * k * (0.6 + v * 0.6); x.moveTo(230 - w, 340); x.quadraticCurveTo(230 - w * 1.1, 340 - h * 0.45, 230 + Math.sin(t * 9 + k) * 16, 340 - h); x.quadraticCurveTo(230 + w * 1.1, 340 - h * 0.45, 230 + w, 340); x.fill(); } x.fillStyle = '#4b3425'; x.fillRect(120, 335, 220, 22); x.fillStyle = '#5a4030'; x.fillRect(140, 352, 180, 16);
      x.fillStyle = '#071622'; x.fillRect(470, 50, 46, 300); x.fillStyle = on ? '#bff5f7' : '#3f8fa4'; x.fillRect(470, 350 - (z + 0.15) * 300, 46, 90); x.fillStyle = '#ffcf6b'; x.fillRect(460, 350 - v * 300 - 4, 66, 8); x.fillStyle = '#123a52'; x.fillRect(555, 50, 18, 300); x.fillStyle = '#ffcf6b'; x.fillRect(555, 350 - hold / 2.6 * 300, 18, hold / 2.6 * 300); } };
  },
  peche(end) {
    let a = 0, n = 0, z = R(1, 5), sp = 2.2, t = 0, miss = 0; return { press() { const d = Math.abs(Math.atan2(Math.sin(a - z), Math.cos(a - z))), w = 0.52 - n * 0.09; if (d < w) { n++; play('pearl'); sp = -Math.sign(sp) * (2.2 + n * 0.55); z = a + R(1.6, 4); if (n === 3) setTimeout(() => end(true), 250); } else { miss = 0.4; play('bad'); n = Math.max(0, n - 1); } }, draw(x, dt) {
      t += dt; if (n < 3) a += sp * dt; miss = Math.max(0, miss - dt); x.save(); x.translate(320, 200); x.fillStyle = '#0e6c84'; x.beginPath(); x.arc(0, 0, 150, 0, TAU); x.fill(); x.strokeStyle = 'rgba(150,235,245,.3)'; x.lineWidth = 3; for (let k = 0; k < 3; k++) { x.beginPath(); x.arc(0, 0, (t * 26 + k * 48) % 145, 0, TAU); x.stroke(); } x.strokeStyle = '#6b4d35'; x.lineWidth = 22; x.beginPath(); x.arc(0, 0, 158, 0, TAU); x.stroke(); const w = 0.52 - n * 0.09; x.strokeStyle = miss ? '#e8552a' : '#bff5f7'; x.lineWidth = 34; x.beginPath(); x.arc(0, 0, 112, z - w, z + w); x.stroke();
      x.save(); x.rotate(a); x.translate(112, 0); x.rotate(sp > 0 ? Math.PI / 2 : -Math.PI / 2); x.fillStyle = '#ffcf6b'; x.beginPath(); x.ellipse(0, 0, 24, 11, 0, 0, TAU); x.fill(); x.beginPath(); x.moveTo(-18, 0); x.lineTo(-38, -12 + Math.sin(t * 14) * 4); x.lineTo(-38, 12 + Math.sin(t * 14) * 4); x.fill(); x.fillStyle = '#0a1c2d'; x.beginPath(); x.arc(14, -3, 3, 0, TAU); x.fill(); x.restore(); x.restore(); for (let k = 0; k < 3; k++) { x.fillStyle = k < n ? '#ffcf6b' : '#16405a'; x.beginPath(); x.arc(560, 140 + k * 60, 17, 0, TAU); x.fill(); } } };
  },
  coquille(end) {
    const C = ['#f2b8a0', '#8fdfe8', '#ffcf6b', '#c38be8'], seq = Array.from({ length: 4 }, () => Math.random() * 4 | 0); let t = -0.5, i = 0, lit = -1, lt = 0, shown = -1, mode = 'show'; const P = k => [125 + k * 130, 210];
    return { down(mx, my) { if (mode !== 'play') return; for (let k = 0; k < 4; k++) { const [a, b] = P(k); if (Math.hypot(a - mx, b - my) < 62) { lit = k; lt = 0.3; play('shell', k); if (seq[i] === k) { if (++i === 4) { mode = 'ok'; setTimeout(() => end(true), 350); } } else { play('bad'); i = 0; mode = 'show'; t = -0.9; shown = -1; } } } }, draw(x, dt) {
      t += dt; lt -= dt; if (lt < 0) lit = -1; if (mode === 'show' && t > 0) { const k = Math.floor(t / 0.62); if (k > shown) { shown = k; if (k < 4) { lit = seq[k]; lt = 0.42; play('shell', seq[k]); } else { mode = 'play'; i = 0; } } }
      for (let k = 0; k < 4; k++) { const [a, b] = P(k), on = lit === k; x.save(); x.translate(a, b); x.scale(on ? 1.14 : 1, on ? 1.14 : 1); if (on) { x.shadowColor = C[k]; x.shadowBlur = 40; } x.fillStyle = C[k]; x.globalAlpha = on ? 1 : 0.55; x.beginPath(); x.moveTo(0, 48); for (let j = 0; j <= 10; j++) { const q = Math.PI * (1 + j / 10), r = j % 2 ? 57 : 50; x.lineTo(Math.cos(q) * r, Math.sin(q) * r); } x.closePath(); x.fill(); x.shadowBlur = 0; x.strokeStyle = '#0a1c2d'; x.lineWidth = 3; for (let j = 1; j < 10; j++) { const q = Math.PI * (1 + j / 10); x.beginPath(); x.moveTo(0, 46); x.lineTo(Math.cos(q) * 50, Math.sin(q) * 50); x.stroke(); } x.restore(); }
      x.fillStyle = '#f5ecd7'; x.font = '700 20px "Fira Sans Condensed"'; x.textAlign = 'center'; x.fillText(mode === 'show' ? 'Écoute…' : mode === 'play' ? `À toi : ${i}/4` : 'Bravo', 320, 350); } };
  },
  carte(end) {
    const im = new Image(); im.src = 'assets/cards/dos.webp'; const rot = [0, 0, 0].map(() => (1 + (Math.random() * 3 | 0)) * (Math.random() < 0.5 ? -1 : 1)), cur = [...rot], rad = [60, 115, 170]; let done = false;
    return { down(mx, my, b) { if (done) return; const d = Math.hypot(mx - 320, my - 200), k = rad.findIndex(r => d < r); if (k < 0) return; rot[k] += mx < 320 ? -1 : 1; play('step', 0.8); if (rot.every(r => r % 8 === 0)) { done = true; setTimeout(() => end(true), 500); } }, draw(x, dt) {
      for (let k = 2; k >= 0; k--) { cur[k] += (rot[k] - cur[k]) * Math.min(1, dt * 12); x.save(); x.beginPath(); x.arc(320, 200, rad[k], 0, TAU); x.clip(); x.translate(320, 200); x.rotate(cur[k] * Math.PI / 4); if (im.complete && im.naturalWidth) x.drawImage(im, -190, -190, 380, 380); x.restore(); x.strokeStyle = rot[k] % 8 === 0 ? '#ffcf6b' : '#0a1c2d'; x.lineWidth = 4; x.beginPath(); x.arc(320, 200, rad[k], 0, TAU); x.stroke(); }
      x.fillStyle = '#8fdfe8'; x.font = '700 40px "Fira Sans Condensed"'; x.textAlign = 'center'; x.fillText('⟲', 80, 212); x.fillText('⟳', 560, 212); } };
  },
};
