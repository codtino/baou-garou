// Les cartes du jeu en 3D : profondeur dans l'illustration, reflets, retournements et mises en scène.
import * as THREE from 'three';
import { CARD_IDS, roleOf } from './roles.js';
import { makeBaou } from './models.js';

const ease = { out: k => 1 - Math.pow(1 - k, 3), io: k => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2, back: k => 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2), in: k => k * k * k };
const isWolfCard = r => ['baou', 'baou2', 'infect', 'blanc'].includes(r);
const FRAG = `uniform sampler2D map; uniform vec3 uC; uniform float uT,uGlow,uBack,uDim; varying vec2 vUv; varying vec3 vV;
void main(){ vec2 p=(vUv-.5)*2.; float m=smoothstep(.80,.62,abs(p.x))*smoothstep(.60,.40,abs(p.y-.02)); m*=smoothstep(1.25,1.0,abs(p.x)+abs(p.y)); m*=(1.-uBack);
  float pop=1.-1.9*smoothstep(.05,.75,length(p*vec2(1.,.95))); vec2 o=clamp(vV.xy/max(.35,vV.z),-.9,.9); vec2 uv=vUv+o*.035*m*pop; vec3 c=texture2D(map,uv).rgb;
  float lum=dot(c,vec3(.3,.6,.1)); float band=p.x*.75+p.y*.5+o.x*2.4+o.y*1.6; float s=exp(-pow(fract(band*.28+.5)-.5,2.)*190.); vec3 holo=.5+.5*cos(6.283*(band*.35+vec3(0.,.33,.6))); c+=s*mix(vec3(.7,.95,1.),holo,.45)*(.10+.28*lum);
  float e=max(abs(p.x),abs(p.y)); c+=uC*uGlow*(smoothstep(.80,1.,e)*.9+.12); c*=uDim; gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`;
const VERT = 'varying vec2 vUv; varying vec3 vV; void main(){ vUv=uv; vec3 lc=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz; vV=normalize(lc-position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }';

export class Cards {
  constructor(sound) {
    this.snd = sound || (() => {}); this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(34, 1, 0.1, 60); this.cam.position.z = 8; this.list = []; this.tw = []; this.mouse = { x: 0, y: 0 }; this.t = 0; this.dimT = 0; this.dim = 0; this.queue = Promise.resolve(); this.pick = null; this.hover = null;
    this.scene.add(new THREE.HemisphereLight('#bfefff', '#123', 1.6)); const l = new THREE.DirectionalLight('#fff', 2.4); l.position.set(2, 3, 5); this.scene.add(l);
    this.veil = new THREE.Mesh(new THREE.PlaneGeometry(80, 60), new THREE.MeshBasicMaterial({ color: '#020b14', transparent: true, opacity: 0, depthWrite: false })); this.veil.position.z = -14; this.veil.renderOrder = -10; this.scene.add(this.veil);
    const R = 0.11, s = new THREE.Shape(), a = 1, b = 1 - R * 2; s.moveTo(-a + R * 2, -a); s.lineTo(b, -a); s.absarc(b, -b, R * 2, -Math.PI / 2, 0); s.lineTo(a, b); s.absarc(b, b, R * 2, 0, Math.PI / 2); s.lineTo(-b, a); s.absarc(-b, b, R * 2, Math.PI / 2, Math.PI); s.lineTo(-a, -b); s.absarc(-b, -b, R * 2, Math.PI, Math.PI * 1.5);
    // coins : rayon proche de celui des cartes imprimées
    this.face = new THREE.ShapeGeometry(s, 10); const p = this.face.attributes.position, u = this.face.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 2 + 0.5, p.getY(i) / 2 + 0.5);
    this.edge = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false, curveSegments: 10 }); this.edge.translate(0, 0, -0.025);
    this.tex = {}; this.loader = new THREE.TextureLoader(); this.halo = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 8, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(0.35, 'rgba(255,255,255,.32)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
    const N = this.N = 500, g = this.pg = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); this.ps = Array.from({ length: N }, () => ({ l: 0 })); this.pi = 0;
    const pm = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.11, map: this.halo, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); pm.frustumCulled = false; this.scene.add(pm);
  }
  load(id) { if (!this.tex[id]) { const t = this.tex[id] = this.loader.load(`assets/cards/${id}.webp`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; } return this.tex[id]; }
  preload(onp) { let n = 0; const ids = CARD_IDS; return Promise.all(ids.map(id => new Promise(r => { this.tex[id] = this.loader.load(`assets/cards/${id}.webp`, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; onp?.(++n / ids.length); r(); }, undefined, r); }))); }
  mat(id, back) { return new THREE.ShaderMaterial({ uniforms: { map: { value: this.load(id) }, uC: { value: new THREE.Color(back ? '#3fb8d0' : roleOf(id).color) }, uT: { value: 0 }, uGlow: { value: 0 }, uBack: { value: back ? 1 : 0 }, uDim: { value: 1 } }, vertexShader: VERT, fragmentShader: FRAG }); }
  make(id) {
    const G = new THREE.Group(), B = new THREE.Group(), col = id === 'dos' ? '#3fb8d0' : roleOf(id).color, f = new THREE.Mesh(this.face, this.mat(id, id === 'dos')), b = new THREE.Mesh(this.face, this.mat('dos', true)), e = new THREE.Mesh(this.edge, new THREE.MeshBasicMaterial({ color: id === 'blanc' ? '#dfeef2' : '#14304a' }));
    f.position.z = 0.027; b.position.z = -0.027; b.rotation.y = Math.PI; B.add(f, b, e); const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.halo, color: col, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); h.scale.setScalar(5); h.position.z = -0.5; h.renderOrder = -1; G.add(h, B);
    const c = { G, B, f, b, h, id, col, flip: Math.PI, tilt: 1, float: 1, glow: 0, ph: Math.random() * 9, x: 0, y: 0, z: 0, s: 1, rz: 0, rx: 0 }; this.scene.add(G); this.list.push(c); return c;
  }
  setFace(c, id) { c.f.material.dispose(); c.f.material = this.mat(id, false); c.id = id; c.col = roleOf(id).color; c.h.material.color.set(c.col); }
  kill(c) { this.scene.remove(c.G); c.f.material.dispose(); c.b.material.dispose(); this.list = this.list.filter(o => o !== c); }
  to(c, o, dur = 0.8, e = 'out', delay = 0) { return new Promise(r => { const w = { c, to: o, from: null, t: -delay, dur, e: ease[e], r }; this.tw.push(w); }); }
  wait(s) { return new Promise(r => this.tw.push({ c: {}, to: {}, from: {}, t: 0, dur: s, e: ease.out, r })); }
  burst(x, y, color, n = 90, sp = 3) { const c = new THREE.Color(color); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = sp * (0.25 + Math.random()); this.ps[this.pi = (this.pi + 1) % this.N] = { x: x + Math.cos(a) * 0.8, y: y + Math.sin(a) * 0.8, z: 0.2, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 0.6, vz: Math.random() * 2, l: 0.7 + Math.random() * 1.1, c }; } }
  get busy() { return this.list.length > 0; }
  /** Les mises en scène passent l'une après l'autre. */
  seq(f) { const r = this.queue.then(() => f()).catch(e => console.error(e)); this.queue = r; return r; }

  resize(aspect) { this.cam.aspect = aspect; this.cam.position.z = aspect < 1 ? 8 / Math.max(0.5, aspect * 0.95) : 8; this.cam.updateProjectionMatrix(); this.portrait = aspect < 0.8; }
  point(x, y) { this.mouse.x = x / innerWidth * 2 - 1; this.mouse.y = -(y / innerHeight * 2 - 1); if (this.pick) { const h = this.hit(); this.hover = h; document.body.style.cursor = h ? 'pointer' : ''; } }
  hit() { const r = this._r ||= new THREE.Raycaster(); r.setFromCamera(this.mouse, this.cam); const h = r.intersectObjects(this.pick.map(c => c.e = c.B.children[2]), false)[0]; return h ? this.pick.find(c => c.e === h.object) : null; }
  click(x, y) { this.point(x, y); if (!this.pick) return false; const h = this.hit(); if (h) { const f = this.onPick; f?.(h); } return true; }

  /** Découverte de son rôle : la pioche tourbillonne, une carte sort, le joueur la retourne. */
  async reveal(role, ui) {
    this.dimT = 0.82; const deck = [], N = 16; for (let i = 0; i < N; i++) { const c = this.make('dos'); c.tilt = 0.2; c.float = 0; c.s = 0.42; c.z = -2; c.flip = 0; deck.push(c); const a = i / N * 6.283; c.x = Math.cos(a) * 9; c.y = Math.sin(a) * 9; this.to(c, { x: Math.cos(a + 1.2) * 2.1, y: Math.sin(a + 1.2) * 1.8, rz: a + 1.2 - Math.PI / 2 }, 1.1, 'out', i * 0.03); }
    this.snd('shuffle'); await this.wait(1.5); for (const [i, c] of deck.entries()) { const a = i / N * 6.283 + 1.2; this.to(c, { x: Math.cos(a + 2.6) * 0.15, y: Math.sin(a + 2.6) * 0.15, rz: a + 6.28, s: 0.7 }, 0.9, 'io', i * 0.015); } await this.wait(1.2); this.snd('whoosh');
    const me = this.make(role); me.flip = Math.PI; me.s = 0.7; me.z = -1.5; for (const c of deck) this.to(c, { y: -9, x: (Math.random() - 0.5) * 8, rz: Math.random() * 6 }, 0.9, 'in').then(() => this.kill(c));
    await this.to(me, { s: 1.22, z: 0.4, glow: 0.25, y: 0.3 }, 0.9, 'back'); ui.ask?.(); await Promise.race([this.waitPick([me]), ui.until]); this.pick = null; document.body.style.cursor = '';
    ui.flip?.(); this.snd('flip'); this.to(me, { z: 1.6 }, 0.35, 'out').then(() => this.to(me, { z: 0.4 }, 0.6, 'io')); this.to(me, { glow: 1 }, 0.5); await this.to(me, { flip: 0 }, 1.0, 'io'); this.burst(me.x, me.y, me.col, 160, 4); this.snd(isWolfCard(role) ? 'howl' : 'chime'); this.to(me, { glow: 0.35 }, 1.4); ui.done?.();
    let beast; if (isWolfCard(role)) beast = this.beast(role, me); await ui.until; if (beast) beast.stop(); this.snd('whoosh'); this.dimT = 0; await this.to(me, { x: this.portrait ? -1 : -4.6, y: this.portrait ? 4 : 2.6, s: 0.12, z: 0, flip: -Math.PI * 2 }, 0.8, 'in'); this.kill(me);
  }
  /** Le Baou sort littéralement de sa carte. */
  beast(role, card) { const kind = role === 'baou2' ? 'baou' : role, b = makeBaou(kind), H = new THREE.Group(); H.add(b.G); b.G.position.y = -1.6; this.scene.add(H); let on = true, t = 0; this.anim = dt => { t += dt; const k = ease.back(Math.min(1, t / 1.1)) * (on ? 1 : 0); H.scale.setScalar(Math.max(0.001, 0.92 * k)); H.position.set((this.portrait ? 0.5 : 2.7) * ease.out(Math.min(1, t / 1.4)), (this.portrait ? -2 : -0.1), 0.8); H.rotation.y = -1.05 + Math.sin(t * 0.9) * 0.4; b.anim(dt, 1); }; this.to(card, { x: this.portrait ? 0 : -1.25, y: this.portrait ? 1.1 : 0.3 }, 1, 'io'); return { stop: () => { on = false; this.anim = null; this.scene.remove(H); } }; }
  waitPick(cards) { return new Promise(r => { this.pick = cards; this.onPick = c => { this.pick = null; this.hover = null; document.body.style.cursor = ''; r(c); }; }); }
  /** Une carte tombe du ciel, se retourne, puis s'en va. */
  show(role, { hold = 2.6, from = 'sky', sound = 'flip', dim = 0.5, faceUp = false, onflip, y = 0.45, color } = {}) {
    return this.seq(async () => {
      this.dimT = dim; const c = this.make(role); if (color) { c.col = color; c.h.material.color.set(color); c.f.material.uniforms.uC.value.set(color); } c.flip = faceUp ? 0 : Math.PI; if (from === 'sky') { c.y = 8; c.z = -6; c.rx = 5; c.rz = 1.2; } else { c.y = -6; c.s = 0.4; c.rz = -0.8; }
      this.snd('whoosh'); await this.to(c, { y, z: 0, rx: 0, rz: 0, s: 1.1, glow: 0.3 }, 0.95, 'out'); if (!faceUp) { await this.wait(0.3); this.snd(sound); await this.to(c, { flip: 0, glow: 1 }, 0.75, 'io'); } this.burst(0, y, c.col, 110, 3.4); onflip?.(); this.to(c, { glow: 0.3 }, 1); await this.wait(hold); this.dimT = 0; await this.to(c, from === 'sky' ? { y: -7, rx: -2, rz: -0.6 } : { s: 0.1, y: 5, flip: -6.28 }, 0.6, 'in'); this.kill(c);
    });
  }
  /** Métamorphose d'une carte en une autre (infection, voleur…). */
  morph(a, b, { hold = 2.6, onflip } = {}) {
    return this.seq(async () => { this.dimT = 0.75; const c = this.make(a); c.flip = 0; c.s = 0.5; c.y = -5; this.snd('whoosh'); await this.to(c, { s: 1.2, y: 0.4 }, 0.8, 'back'); await this.wait(0.5); this.snd('growl'); this.to(c, { glow: 1.6 }, 1.2, 'in'); this.shake = 1.2; await this.to(c, { flip: Math.PI }, 0.6, 'in'); this.setFace(c, b); c.glow = 1.6; await this.to(c, { flip: Math.PI * 2 }, 0.6, 'out'); this.burst(0, 0.4, c.col, 180, 4.5); this.snd(isWolfCard(b) ? 'howl' : 'chime'); onflip?.(); this.to(c, { glow: 0.3 }, 1); await this.wait(hold); this.dimT = 0; await this.to(c, { s: 0.1, y: 5, flip: Math.PI * 4 }, 0.6, 'in'); this.kill(c); });
  }
  /** Fait choisir une carte parmi plusieurs (Voleur, Comédien). Renvoie l'indice. cancel: promesse d'annulation */
  choose(ids, cancel) {
    return this.seq(async () => {
      this.dimT = 0.72; const n = ids.length, gap = this.portrait ? 1.5 : 2.6, cs = ids.map((id, i) => { const c = this.make(id); c.flip = id === 'dos' ? 0 : Math.PI; c.s = this.portrait ? 0.6 : 0.95; c.y = -6; c.x = (i - (n - 1) / 2) * gap; this.to(c, { y: 0.4 }, 0.8, 'back', i * 0.12); if (id !== 'dos') this.to(c, { flip: 0 }, 0.7, 'io', 0.7 + i * 0.15); return c; }); this.snd('whoosh'); await this.wait(1.2);
      const p = await Promise.race([this.waitPick(cs), cancel || new Promise(() => {})]); this.pick = null; this.hover = null; document.body.style.cursor = ''; this.dimT = 0; for (const c of cs) this.to(c, c === p ? { z: 3, s: 0.2, y: 2, flip: c.flip + Math.PI * 2 } : { y: -7 }, 0.6, 'in').then(() => this.kill(c)); await this.wait(0.65); return p ? cs.indexOf(p) : -1;
    });
  }
  /** Regarder sa carte en main. */
  inspect(id, on) { if (on && !this.insp) { const c = this.insp = this.make(id); c.flip = Math.PI; c.y = -5; c.s = 0.8; c.tilt = 2.4; this.dimT = 0.6; this.snd('whoosh'); this.to(c, { y: 0.35, s: 1.25, glow: 0.25, flip: 0 }, 0.7, 'out'); } else if (!on && this.insp) { const c = this.insp; this.insp = null; this.dimT = 0; this.to(c, { y: -6, flip: -Math.PI }, 0.4, 'in').then(() => this.kill(c)); } }
  /** Éventail final. */
  fan(ids) { return this.seq(async () => { const n = ids.length, per = this.portrait ? 4 : 8, sc = this.portrait ? 0.4 : n > 8 ? 0.42 : 0.5; ids.forEach((id, i) => { const c = this.make(id), row = Math.floor(i / per), k = i % per, m = Math.min(per, n - row * per); c.flip = Math.PI; c.s = sc; c.y = 8; c.tilt = 0.8; this.to(c, { x: (k - (m - 1) / 2) * sc * 2.18, y: 0.55 - row * sc * 2.2, rz: -(k - (m - 1) / 2) * 0.03 }, 0.9, 'out', i * 0.12); this.to(c, { flip: 0, glow: 0.5 }, 0.7, 'io', 0.8 + i * 0.12).then(() => { this.snd('flip'); this.burst(c.x, c.y, c.col, 14, 1.6); }); }); await this.wait(1.6 + n * 0.12); }); }
  /** Cartes flottantes de l'écran titre. */
  menu(on) { if (on && !this.menuC) { const ids = ['baou', 'voyante', 'infect', 'sorciere', 'blanc', 'capitaine', 'petitefille', 'flute', 'cupidon', 'salvateur']; this.menuC = ids.map((id, i) => { const c = this.make(id); c.orbit = i / ids.length * 6.283; c.s = 0.62; c.tilt = 0; c.float = 0; return c; }); } else if (!on && this.menuC) { for (const c of this.menuC) { c.orbit = null; this.to(c, { y: -9, rz: 3 }, 0.8, 'in').then(() => this.kill(c)); } this.menuC = null; } }
  clear() { for (const c of [...this.list]) this.kill(c); this.tw.forEach(w => w.r()); this.tw = []; this.dimT = 0; this.menuC = null; this.insp = null; this.pick = null; this.anim = null; }

  update(dt) {
    this.t += dt; this.dim += (this.dimT - this.dim) * Math.min(1, dt * 5); this.veil.material.opacity = this.dim; this.veil.visible = this.dim > 0.01; this.anim?.(dt); this.shake = Math.max(0, (this.shake || 0) - dt);
    for (const w of [...this.tw]) { w.t += dt; if (w.t < 0) continue; if (!w.from) { w.from = {}; for (const k in w.to) w.from[k] = w.c[k]; } const k = Math.min(1, w.t / w.dur), e = w.e(k); for (const q in w.to) w.c[q] = w.from[q] + (w.to[q] - w.from[q]) * e; if (k >= 1) { this.tw = this.tw.filter(o => o !== w); w.r(); } }
    for (const c of this.list) {
      const t = this.t + c.ph, f = c.float; if (c.orbit != null) { const a = c.orbit + this.t * 0.16, w = this.portrait ? 2.6 : 5.6; c.x = Math.sin(a) * w; c.z = Math.cos(a) * 3.4 - 3.2; c.y = Math.sin(a * 2 + c.ph) * 0.25 + (this.portrait ? 1.1 : 0.85); c.flip = a + (Math.cos(a) > 0 ? 0 : 0); c.f.material.uniforms.uDim.value = c.b.material.uniforms.uDim.value = THREE.MathUtils.clamp(0.45 + (c.z + 6.6) * 0.085, 0.3, 1); }
      const hv = this.hover === c ? 1 : 0; c.hk = (c.hk || 0) + (hv - (c.hk || 0)) * Math.min(1, dt * 9); const sh = this.shake > 0 ? (Math.random() - 0.5) * 0.12 * this.shake : 0; c.G.position.set(c.x + sh, c.y + Math.sin(t * 1.4) * 0.05 * f + c.hk * 0.12 + sh, c.z + c.hk * 0.4); c.G.scale.setScalar(Math.max(0.001, c.s * (1 + c.hk * 0.05)));
      const mx = this.mouse.x * 0.42 * c.tilt, my = -this.mouse.y * 0.34 * c.tilt; c.mx = (c.mx || 0) + (mx - (c.mx || 0)) * Math.min(1, dt * 6); c.my = (c.my || 0) + (my - (c.my || 0)) * Math.min(1, dt * 6); c.B.rotation.set(c.my + c.rx + Math.sin(t * 1.1) * 0.05 * f, c.flip + c.mx + Math.sin(t * 0.8) * 0.09 * f, c.rz); c.f.material.uniforms.uGlow.value = c.b.material.uniforms.uGlow.value = c.glow + c.hk * 0.4; c.h.material.opacity = Math.min(1, c.glow * 0.75 + c.hk * 0.25);
    }
    const P = this.pg.attributes.position.array, K = this.pg.attributes.color.array; this.ps.forEach((p, i) => { if (p.l <= 0) { K[i * 3] = K[i * 3 + 1] = K[i * 3 + 2] = 0; return; } p.l -= dt; p.vx *= 1 - dt * 1.4; p.vy = p.vy * (1 - dt * 1.4) - dt * 1.2; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; P.set([p.x, p.y, p.z], i * 3); const k = Math.min(1, p.l); K.set([p.c.r * k, p.c.g * k, p.c.b * k], i * 3); }); this.pg.attributes.position.needsUpdate = this.pg.attributes.color.needsUpdate = true;
  }
  render(r) { if (!this.list.length && this.dim < 0.01 && !this.ps.some(p => p.l > 0)) return; const a = r.autoClear; r.setRenderTarget(null); r.autoClear = false; r.clearDepth(); r.render(this.scene, this.cam); r.autoClear = a; }
}
