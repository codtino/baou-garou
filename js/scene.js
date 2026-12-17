// Le monde 3D : île, mer, ciel, maisons, personnages, effets et caméras.
import * as THREE from 'three';
import { EffectComposer } from '../vendor/three/addons/EffectComposer.js';
import { RenderPass } from '../vendor/three/addons/RenderPass.js';
import { UnrealBloomPass } from '../vendor/three/addons/UnrealBloomPass.js';
import { OutputPass } from '../vendor/three/addons/OutputPass.js';
import * as M from './models.js';
import { HOUSE, STATIONS, toWorld, toLocal } from './world.js';

const lerp = THREE.MathUtils.lerp, C = h => new THREE.Color(h), V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp;
const NOISE = `float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,r=0.;for(int i=0;i<4;i++){r+=a*noise(p);p=p*2.03+7.1;a*=.5;}return r;}`;
const MOON = V(0.35, 0.36, -0.86).normalize(), SUN = V(0.5, 0.75, 0.42).normalize();

export class World {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(72, 1, 0.07, 700); this.cam.rotation.order = 'YXZ'; this.scene.add(this.cam);
    this.scene.fog = new THREE.Fog('#0b2233', 20, 130); this.day = 0; this.dayT = 0; this.time = 0; this.storm = 0; this.mist = 0; this.flash = 0; this.mode = 'orbit'; this.actors = {}; this.fx = []; this.tex = new THREE.TextureLoader();
    this.logo = this.tex.load('assets/logo.png'); this.logo.colorSpace = THREE.SRGBColorSpace;
    this.lights(); this.sky(); this.sea(); this.parts(); this.rain(); this.hands();
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); this.comp = new EffectComposer(r, rt);
    this.comp.addPass(new RenderPass(this.scene, this.cam)); this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.5, 0.78); this.comp.addPass(this.bloom); this.comp.addPass(new OutputPass());
    this.hq = true; this.slow = 0; this.resize(); addEventListener('resize', () => this.resize());
  }
  resize() { const w = innerWidth || 1280, h = innerHeight || 720; this.r.setSize(w, h, false); this.comp.setPixelRatio(this.r.getPixelRatio()); this.comp.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.onresize?.(w / h); }
  setQuality(hq) { this.hq = hq; this.r.setPixelRatio(hq ? Math.min(devicePixelRatio, 1.5) : 0.8); this.r.shadowMap.autoUpdate = hq; this.sun.castShadow = hq; this.resize(); }
  lights() {
    this.hemi = new THREE.HemisphereLight('#7fc4de', '#1a2b33', 1); this.sun = new THREE.DirectionalLight('#fff', 1); const s = this.sun; s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.bias = -0.0006; s.shadow.normalBias = 0.05;
    Object.assign(s.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 10, far: 170 }); this.scene.add(this.hemi, s, s.target);
    this.fireL = new THREE.PointLight('#ff9a3d', 60, 22, 1.7); this.fireL.position.set(2.9, 1.4, 2.1); this.homeL = new THREE.PointLight('#ffc890', 26, 11, 1.6); this.hand = new THREE.PointLight('#ffc873', 9, 11, 1.6); this.scene.add(this.fireL, this.homeL, this.hand);
  }
  sky() {
    this.skyU = { uDay: { value: 0 }, uTime: { value: 0 }, uStorm: { value: 0 }, uFlash: { value: 0 }, uMoon: { value: MOON }, uSun: { value: SUN } };
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.skyU, vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 d; uniform float uDay,uTime,uStorm,uFlash; uniform vec3 uMoon,uSun; ${NOISE}
      void main(){ vec3 n=normalize(d); float h=clamp(n.y,0.,1.);
        vec3 night=mix(vec3(.018,.085,.125),vec3(.004,.018,.042),pow(h,.55)), day=mix(vec3(.56,.80,.84),vec3(.10,.42,.60),pow(h,.6)); vec3 c=mix(night,day,uDay);
        float dusk=uDay*(1.-uDay)*4.; c+=dusk*vec3(.55,.22,.10)*pow(1.-h,5.);
        vec2 sp=vec2(atan(n.z,n.x)*26.,n.y*42.); vec2 id=floor(sp); float st=step(.965,hash(id)); vec2 f=fract(sp)-.5; st*=smoothstep(.16,.0,length(f))*(.6+.4*sin(uTime*2.+hash(id)*40.)); c+=st*vec3(.7,.95,1.)*(1.-uDay)*(1.-uStorm)*smoothstep(.02,.2,n.y);
        float md=acos(clamp(dot(n,uMoon),-1.,1.)); vec3 u=normalize(cross(uMoon,vec3(0,1,0))),v=cross(u,uMoon); vec2 mp=vec2(dot(n,u),dot(n,v))*16.;
        float disc=smoothstep(.088,.085,md); float cr=step(.5,fbm(mp*1.7+3.))*.17+step(.6,noise(mp*3.2))*.09; c=mix(c,vec3(.60,.74,.77)-cr*1.1,disc*(1.-uDay)); c+=vec3(.10,.30,.36)*exp(-md*5.)*(1.-uDay)*(1.-uStorm*.6)+vec3(.12,.3,.33)*exp(-md*20.)*(1.-uDay);
        float sd=acos(clamp(dot(n,uSun),-1.,1.)); c+=(smoothstep(.07,.06,sd)*vec3(1.,.95,.7)+vec3(.35,.28,.12)*exp(-sd*5.))*uDay;
        if(n.y>.0){ vec2 q=n.xz/(n.y+.22)*1.3+uTime*.006; float k=fbm(q)+uStorm*.25; float b=floor(smoothstep(.48,.8,k)*4.)/4.; vec3 cc=mix(mix(vec3(.03,.10,.145),vec3(.02,.035,.05),uStorm),mix(vec3(.93,.97,.94),vec3(.45,.55,.6),uStorm),uDay); c=mix(c,cc,b*smoothstep(.02,.22,n.y)*.8*(1.-disc*.6)); }
        c+=uFlash*vec3(.45,.6,.7); gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
}` });
    this.skyM = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 20), m); this.skyM.frustumCulled = false; this.scene.add(this.skyM);
  }
  sea() {
    this.seaU = { uTime: { value: 0 }, uDay: { value: 0 }, uIsl: { value: 35 }, uFog: { value: C('#000') }, uFar: { value: 130 }, uMoon: { value: MOON }, uSun: { value: SUN }, uFlash: { value: 0 } };
    const g = new THREE.PlaneGeometry(900, 900, 180, 180); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / 450, z = p.getZ(i) / 450; p.setX(i, Math.sign(x) * Math.pow(Math.abs(x), 2.2) * 450); p.setZ(i, Math.sign(z) * Math.pow(Math.abs(z), 2.2) * 450); }
    const m = new THREE.ShaderMaterial({ uniforms: this.seaU, vertexShader: `uniform float uTime; varying vec3 w; varying float hgt; void main(){ vec3 p=position; float e=sin(p.x*.16+uTime*1.1)*.32+sin(p.z*.21-uTime*.9+p.x*.07)*.28+sin((p.x+p.z)*.43+uTime*1.7)*.12; p.y+=e; hgt=e; w=p; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
      fragmentShader: `uniform float uTime,uDay,uIsl,uFar,uFlash; uniform vec3 uFog,uMoon,uSun; varying vec3 w; varying float hgt; ${NOISE}
      void main(){ vec2 p=w.xz; float n=fbm(p*.22+vec2(uTime*.12,-uTime*.08)); float n2=fbm(p*.5-uTime*.1); float b=floor((hgt*.55+n*1.1)*5.)/5.;
        vec3 nd=mix(vec3(.004,.045,.075),vec3(.03,.21,.26),clamp(b,0.,1.)), dd=mix(vec3(.02,.25,.35),vec3(.16,.60,.62),clamp(b,0.,1.)); vec3 c=mix(nd,dd,uDay);
        float foam=step(.71,n2+hgt*.22)*step(.5,n); c=mix(c,mix(vec3(.28,.60,.64),vec3(.9,.98,.96),uDay),foam*.55);
        float r=length(p), s=uIsl+1.2+n*2.6+sin(uTime*.8+atan(p.y,p.x)*5.)*.45; float ring=step(abs(r-s),.32)+step(abs(r-s-1.7-n2),.14)+step(r,s-.2)*.35; c=mix(c,mix(vec3(.55,.86,.88),vec3(.96,1.,.98),uDay),clamp(ring,0.,1.)*.75);
        vec3 V=normalize(w-cameraPosition), L=uDay>.5?uSun:uMoon; vec3 N=normalize(vec3((n2-.47)*.9,1.,(n-.47)*.9)); float sp=pow(max(dot(reflect(V,N),L),0.),60.); c+=step(.22,sp)*mix(vec3(.45,.8,.82),vec3(.6,.6,.45),uDay)*.8; c+=uFlash*.25;
        float f=smoothstep(uFar*.25,uFar*1.9,length(w-cameraPosition)); gl_FragColor=vec4(mix(c,uFog,f),1.);
#include <colorspace_fragment>
}` });
    this.seaM = new THREE.Mesh(g, m); this.seaM.position.y = -1.15; this.seaM.frustumCulled = false; this.scene.add(this.seaM);
  }
  parts() {
    const N = this.pn = 900; this.pi = 0; this.pd = Array.from({ length: N }, () => ({ l: 0 })); const g = this.pg = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('sz', new THREE.BufferAttribute(new Float32Array(N), 1));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute float sz; attribute vec3 color; varying vec3 c; void main(){ c=color; vec4 p=modelViewMatrix*vec4(position,1.); gl_PointSize=min(70.,sz*420./max(.4,-p.z)); gl_Position=projectionMatrix*p; }', fragmentShader: 'varying vec3 c; void main(){ float d=length(gl_PointCoord-.5); if(d>.5)discard; gl_FragColor=vec4(c*smoothstep(.5,.12,d),1.);\n#include <colorspace_fragment>\n}' });
    this.pm = new THREE.Points(g, m); this.pm.frustumCulled = false; this.scene.add(this.pm);
  }
  spark(x, y, z, o = {}) { const p = this.pd[this.pi = (this.pi + 1) % this.pn]; Object.assign(p, { x, y, z, vx: 0, vy: 0, vz: 0, g: 0, l: 1, L: 1, s: 0.12, c: [0.5, 0.9, 1] }, o); p.L = p.l; }
  burst(x, y, z, color, n = 40, sp = 3, g = 4, s = 0.14) { const c = C(color).toArray(); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, b = Math.random() * 2 - 0.4, v = sp * (0.4 + Math.random()); this.spark(x, y, z, { vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: b * v, g, l: 0.6 + Math.random() * 0.9, s: s * (0.5 + Math.random()), c }); } }
  rain() { const N = 700, a = new Float32Array(N * 6); for (let i = 0; i < N; i++) { const x = (Math.random() - 0.5) * 36, y = Math.random() * 18, z = (Math.random() - 0.5) * 36; a.set([x, y, z, x + 0.1, y - 0.65, z], i * 6); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); this.rainM = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#9fd3e0', transparent: true, opacity: 0.4 })); this.rainM.frustumCulled = false; this.rainM.visible = false; this.scene.add(this.rainM); }
  hands() { const l = this.handL = M.makeLantern(); l.position.set(0.4, -0.44, -0.72); l.scale.setScalar(0.8); l.children.find(o => o.geometry.type === 'CylinderGeometry').material.color.set('#e8a544'); l.traverse(o => { o.castShadow = false; }); this.cam.add(l); const b = new M.Builder(); b.cyl(0.05, 0.1, 0.42, 0, 0, 0, '#2c7ba3', { r: [-1.45, 0, 0] }); b.ball(0.065, 0, -0.01, -0.22, '#2c7ba3'); for (const x of [-1, 1]) { b.cone(0.012, 0.05, x * 0.035, -0.05, -0.2, '#fff', { r: [3.14, 0, 0], ol: false, n: 4 }); b.ball(0.012, x * 0.03, 0.04, -0.25, '#0b2233', { ol: false }); } const s = this.snout = b.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, color: '#7fa9b8' }), M.outlineMat(0.006), false); s.position.set(0, -0.34, -0.56); this.cam.add(s); s.visible = l.visible = false; }

  // ---------- construction ----------
  build(L, players) {
    if (this.root) { this.scene.remove(this.root); } const G = this.root = new THREE.Group(); this.scene.add(G); this.L = L; this.actors = {}; this.seaU.uIsl.value = L.island; this.players = players;
    this.ground(L, G); const pr = this.props = M.makeProps(L); G.add(pr.G); const mh = this.menhir = M.makeMenhir(this.logo); G.add(mh.G);
    this.phare = M.makePhare(); this.phare.G.position.set(L.phare.x, -0.4, L.phare.z); G.add(this.phare.G);
    this.houses = players.map(p => { const H = M.makeHouse(p.look.c), h = L.houses[p.house]; H.G.position.set(h.x, 0, h.z); H.G.rotation.y = h.rot; G.add(H.G); H.o = 0; return H; });
    for (const p of players) { const a = M.makeVillager(p.look); a.G.visible = false; G.add(a.G); this.actors[p.id] = { ...a, x: 0, z: 0, ry: 0, tx: 0, tz: 0, tr: 0, seen: -9 }; }
    this.scaleG = new THREE.Group(); this.markG = new THREE.Group(); this.arcG = new THREE.Group(); this.orbG = new THREE.Group(); G.add(this.scaleG, this.markG, this.arcG, this.orbG); this.extra = {};
    const dg = new THREE.OctahedronGeometry(0.13); dg.scale(0.75, 1.3, 0.75); this.dia = dg; this.markers = {};
  }
  ground(L, G) {
    const S = 2048, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d'), W = (L.island + 6) * 2, k = S / W, P = (a, b) => [(a + W / 2) * k, (b + W / 2) * k], R = Math.random;
    x.fillStyle = '#bda57c'; x.fillRect(0, 0, S, S); const blob = (r, c, j) => { x.fillStyle = c; x.beginPath(); for (let i = 0; i <= 90; i++) { const a = i / 90 * 6.283, q = r + Math.sin(a * 7) * j + Math.sin(a * 13 + 2) * j * 0.6; x.lineTo(...P(Math.cos(a) * q, Math.sin(a) * q)); } x.fill(); };
    blob(L.island - 1, '#a08d69', 0.5); blob(L.island - 2.6, '#4f7f69', 0.7); blob(L.island - 4, '#477561', 0.6);
    for (let i = 0; i < 2600; i++) { const a = R() * 6.283, r = Math.sqrt(R()) * (L.island - 4), [px, py] = P(Math.cos(a) * r, Math.sin(a) * r); x.strokeStyle = ['#568a70', '#3d6a58', '#5f9478'][i % 3]; x.lineWidth = 3; x.beginPath(); x.moveTo(px, py); x.lineTo(px + R() * 14 - 7, py - 6 - R() * 10); x.stroke(); }
    const stones = (cx, cy, w, h) => { const [px, py] = P(cx, cy); x.save(); x.translate(px, py); x.rotate(R() * 0.5 - 0.25); x.fillStyle = ['#7c8f97', '#6c808a', '#8a9ca2', '#73878f'][R() * 4 | 0]; x.strokeStyle = '#41545e'; x.lineWidth = 2; x.beginPath(); x.roundRect(-w * k / 2, -h * k / 2, w * k, h * k, 7); x.fill(); x.stroke(); x.restore(); };
    const path = (a, r0, r1, wd) => { x.strokeStyle = '#586c74'; x.lineWidth = wd * k; x.lineCap = 'round'; x.beginPath(); x.moveTo(...P(Math.cos(a) * r0, Math.sin(a) * r0)); x.lineTo(...P(Math.cos(a) * r1, Math.sin(a) * r1)); x.stroke(); for (let r = r0; r < r1; r += 0.55) for (let j = -1; j <= 1; j++) { const o = j * wd / 3 + (R() - 0.5) * 0.1; stones(Math.cos(a) * r - Math.sin(a) * o, Math.sin(a) * r + Math.cos(a) * o, 0.5 + R() * 0.12, 0.48 + R() * 0.1); } };
    for (const h of L.houses) { const a = Math.atan2(...((q) => [q.z, q.x])(toWorld(h, HOUSE.door.x, 5))); path(a, 7, L.R - 4.5, 1.5); } path(0, 7, L.island - 1, 2.6);
    x.fillStyle = '#4f636c'; x.beginPath(); x.arc(S / 2, S / 2, 8.6 * k, 0, 7); x.fill(); for (let r = 1.2; r < 8.5; r += 0.62) { const n = Math.round(r * 6.283 / 0.72); for (let i = 0; i < n; i++) { const a = (i + r) / n * 6.283; stones(Math.cos(a) * r, Math.sin(a) * r, 0.6, 0.55); } }
    x.strokeStyle = '#7fe0ea'; x.lineWidth = 5; for (const r of [7.9, 8.2]) { x.beginPath(); x.arc(S / 2, S / 2, r * k, 0, 7); x.stroke(); } x.save(); x.translate(S / 2, S / 2); for (let j = 0; j < 2; j++) { x.rotate(Math.PI / 4); x.strokeRect(-4.9 * k, -4.9 * k, 9.8 * k, 9.8 * k); } x.restore();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const A = 120, Q = 26, pos = [], uv = [], id = [], RR = L.island + 6; for (let i = 0; i <= Q; i++) { const r = RR * Math.pow(i / Q, 0.7); for (let j = 0; j <= A; j++) { const a = j / A * 6.283185, e = L.island - 0.4 + Math.sin(a * 9) * 0.35, y = r < e ? 0 : -Math.pow((r - e) / 2.2, 1.2); pos.push(Math.cos(a) * r, y, Math.sin(a) * r); uv.push(Math.cos(a) * r / W + 0.5, 0.5 - Math.sin(a) * r / W); if (i < Q && j < A) { const b = i * (A + 1) + j; id.push(b, b + 1, b + A + 1, b + 1, b + A + 2, b + A + 1); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(id); g.computeVertexNormals(); const m = new THREE.Mesh(g, M.toon({ map: t, vertexColors: false })); m.receiveShadow = true; G.add(m);
  }
  /** Portraits des joueurs pour l'interface. */
  portraits(players) {
    const S = 160, r = new THREE.WebGLRenderer({ antialias: true, alpha: true }); r.setSize(S, S, false); const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(26, 1, 0.1, 10); c.position.set(0.35, 1.78, 2.35); c.lookAt(0, 1.66, 0); s.add(new THREE.HemisphereLight('#cfefff', '#23404f', 2)); const l = new THREE.DirectionalLight('#fff', 2.2); l.position.set(2, 3, 3); s.add(l); const out = {};
    for (const p of players) { const v = M.makeVillager(p.look); s.add(v.G); r.render(s, c); out[p.id] = r.domElement.toDataURL(); s.remove(v.G); } r.dispose(); r.forceContextLoss(); return out;
  }
  setRelic(h, role) { if (this.relic) this.relic.parent?.remove(this.relic); const g = this.relic = M.makeRelic(role); g.position.set(2.7, 1.18, -2.65); g.rotation.y = -0.5; this.houses[h].G.add(g); }
  /** markers: {station: couleur} dans la maison h */
  setMarkers(h, list) {
    const key = h + JSON.stringify(list); if (key === this.mkey) return; this.mkey = key; for (const m of Object.values(this.markers)) m.parent.remove(m); this.markers = {};
    for (const [s, c] of Object.entries(list)) { const m = new THREE.Mesh(this.dia, M.glow(c)), p = STATIONS[s]; m.position.set(p.x * 0.96, s === 'peche' ? 1.1 : 2.12, p.z * 0.96); this.houses[h].G.add(m); this.markers[s] = m; }
  }
  setScales(list) { this.scaleG.clear(); for (const s of list) { const g = new THREE.Group(), m = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.4, 4), M.glow('#6ff0f5')); m.scale.z = 0.35; m.position.y = 0.45; g.add(m); g.position.set(s.x, 0, s.z); g.userData = s; this.scaleG.add(g); } }
  setOrbs(list) { this.orbG.clear(); for (const o of list) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), M.glow('#bff8ff', { transparent: true, opacity: 0.85 })); m.position.set(o.x, o.y, o.z); m.userData = o; this.orbG.add(m); } }
  setArcs(votes, captain) {
    for (const c of this.arcG.children) c.geometry.dispose(); this.arcG.clear();
    for (const [a, b] of votes) { const A = this.posOf(a), B = this.posOf(b); if (!A || !B || a === b) continue; const mid = V((A.x + B.x) / 2, 3.6, (A.z + B.z) / 2), q = new THREE.QuadraticBezierCurve3(V(A.x, 2.1, A.z), mid, V(B.x, 2.25, B.z)); const m = new THREE.Mesh(new THREE.TubeGeometry(q, 18, a === captain ? 0.05 : 0.026, 5), M.glow(a === captain ? '#ffcf6b' : '#62e6f2', { transparent: true, opacity: 0.8 })); this.arcG.add(m); }
  }
  posOf(id) { if (id === this.meId) return { x: this.cam.position.x, z: this.cam.position.z }; const a = this.actors[id]; return a && a.G.visible ? { x: a.x, z: a.z } : null; }
  /** Reçoit les positions visibles et crée les silhouettes nécessaires. */
  setActors(list) {
    const now = this.time, seen = new Set();
    for (const [key, x, z, ry, form, y] of list) {
      let a, k = key; if (form === 0) a = this.actors[key]; else { k = key + ':' + form; a = this.extra[k]; if (!a) { const m = form === 2 ? M.makeVillager({ c: '#33475a', hat: 3 }) : form === 3 ? M.makeGhost() : M.makeBaou(form === 4 ? 'blanc' : form === 5 ? 'infect' : 'baou'); this.root.add(m.G); a = this.extra[k] = { ...m, seen: -9, pid: key[0] === '?' ? null : key, form }; if (form === 2) a.lan.visible = true; } }
      if (!a) continue; seen.add(a); if (!a.G.visible || now - a.seen > 1 || Math.hypot(a.x - x, a.z - z) > 8) { a.x = x; a.z = z; a.ry = ry; } a.tx = x; a.tz = z; a.tr = ry; a.ty = y || 0; a.seen = now; a.G.visible = true;
    }
    for (const a of [...Object.values(this.actors), ...Object.values(this.extra)]) if (!seen.has(a) && !a.hold) a.G.visible = false;
  }
  clearExtras() { for (const a of Object.values(this.extra)) this.root.remove(a.G); this.extra = {}; }

  // ---------- effets ----------
  add(dur, f, end) { this.fx.push({ t: 0, dur, f, end }); }
  flareFx(x, z) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), M.glow('#fff1c0')); this.scene.add(l); this.add(6.5, (t, k) => { const y = Math.min(26, 2 + t * 22) - Math.max(0, t - 2) * 1.5; l.position.set(x, y, z); this.flareK = Math.min(1, t) * Math.min(1, (6.5 - t)); for (let i = 0; i < 3; i++) this.spark(x, y, z, { vx: Math.random() * 3 - 1.5, vy: -Math.random() * 3, vz: Math.random() * 3 - 1.5, g: 2, l: 1.1, s: 0.22, c: [1, 0.7, 0.35] }); }, () => { this.scene.remove(l); this.flareK = 0; }); }
  ringFx(x, z, color, R = 6) { const m = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48), M.glow(color, { transparent: true, side: THREE.DoubleSide, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.25, z); this.scene.add(m); this.add(1.6, (t, k) => { m.scale.setScalar(0.2 + k * R); m.material.opacity = 1 - k; }, () => this.scene.remove(m)); }
  hauntFx(h) { const H = this.houses[h], p = this.L.houses[h]; this.add(5, t => { H.haunt = Math.sin(t * 23) * Math.sin(t * 7) > 0 ? 1 : 0.05; if (Math.random() < 0.4) this.spark(p.x + Math.random() * 8 - 4, 1 + Math.random() * 4, p.z + Math.random() * 8 - 4, { vy: 1.5, l: 1.4, s: 0.2 }); }, () => { H.haunt = null; }); }
  beaconFx(ids) { this.beaconT = 7; this.beaconIds = ids; }
  plankFx(id) {
    const P = this.L.pier, a = this.actors[id]; if (!a) return; this.mode = 'pier'; this.pierT = 0; a.hold = true; let splash = false; a.G.visible = true; a.lan.visible = false;
    this.add(7.4, t => { a.hold = true; a.G.visible = t < 6.1; let x = P.x1 - 8 + Math.min(t, 3.4) * 2.25, y = 0.25, sp = t < 3.4 ? 2.3 : 0; if (t > 4.3) { const f = Math.min(1.75, t - 4.3); x += 0.4 + f * 1.1; y += f * 2.6 - f * f * 3.4; a.G.rotation.x = f * 1.9; } a.x = a.tx = x; a.z = a.tz = 0; a.ry = a.tr = Math.PI / 2; a.y = y; a.sp = sp; if (!splash && t > 5.7) { splash = true; this.burst(x + 0.5, -0.9, 0, '#bff5f7', 130, 5, 9, 0.22); this.ringFx(x + 0.5, 0, '#bff5f7', 5); this.onsplash?.(); } }, () => { a.hold = false; a.y = 0; a.G.rotation.x = 0; a.G.visible = false; if (this.mode === 'pier') this.mode = 'dawn'; });
  }

  // ---------- boucle ----------
  update(dt, s) {
    this.time += dt; const t = this.time, u = this.skyU; this.day += clamp(this.dayT - this.day, -dt * 0.45, dt * 0.45); const d = this.day, st = this.storm; this.mistK = lerp(this.mistK || 0, this.mist, dt);
    if (st > 0.5 && Math.random() < dt * 0.22) { this.flash = 1; this.onthunder?.(); } this.flash = Math.max(0, this.flash - dt * (this.flash > 0.6 ? 5 : 1.6)); const fl = this.flash * (0.6 + 0.4 * Math.sin(t * 60)), fk = this.flareK || 0;
    u.uDay.value = d; u.uTime.value = t; u.uStorm.value = lerp(u.uStorm.value, st, dt); u.uFlash.value = fl; this.seaU.uTime.value = t; this.seaU.uDay.value = d; this.seaU.uFlash.value = fl;
    this.bloom.threshold = lerp(0.78, 1.05, d); this.bloom.strength = lerp(0.42, 0.14, d); const fog = this.scene.fog; fog.color.set('#0a2231').lerp(C('#9fd0d6'), d).lerp(C('#2c5565'), this.mistK * 0.6 * (1 - d)); fog.near = lerp(lerp(16, 45, d), 2, this.mistK); fog.far = lerp(lerp(120, 260, d), 24, this.mistK); this.seaU.uFog.value.copy(fog.color); this.seaU.uFar.value = fog.far; if (this.mistK > 0.02) this.skyU.uStorm.value = Math.max(this.skyU.uStorm.value, this.mistK);
    this.hemi.intensity = lerp(0.85, 2.1, d) + fl * 3 + fk * 1.6; this.hemi.color.set('#5fa9cc').lerp(C('#d5f0f2'), d).lerp(C('#ffd9a0'), fk * 0.6); this.hemi.groundColor.set('#12242e').lerp(C('#7c8a72'), d);
    const L = d > 0.5 ? SUN : MOON; this.sun.position.copy(L).multiplyScalar(90); this.sun.color.set(d > 0.5 ? '#fff0cf' : '#8fd8ee'); this.sun.intensity = d > 0.5 ? (d - 0.5) * 2 * 2.6 : (1 - d * 2) * 1.35 * (1 - st * 0.5) + fl * 4 + fk * 2;
    const flick = 1 + Math.sin(t * 11) * 0.06 + Math.sin(t * 23) * 0.05; this.fireL.intensity = lerp(85, 20, d) * flick;
    for (const f of [...this.fx]) { f.t += dt; f.f(f.t, Math.min(1, f.t / f.dur)); if (f.t >= f.dur) { this.fx.splice(this.fx.indexOf(f), 1); f.end?.(); } }
    if (this.root) this.tickWorld(dt, t, s, flick); this.camera(dt, t, s); this.skyM.position.copy(this.cam.position); this.seaM.position.x = this.seaM.position.z = 0;
    this.rainM.visible = st > 0.5; if (st > 0.5) { this.rainM.position.set(this.cam.position.x, -((t * 17) % 9), this.cam.position.z); this.rainM.visible = !(s.inside); }
    // particules
    const P = this.pg.attributes.position.array, K = this.pg.attributes.color.array, Z = this.pg.attributes.sz.array; this.pd.forEach((p, i) => { if (p.l <= 0) { Z[i] = 0; return; } p.l -= dt; p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const k = Math.max(0, p.l / p.L); P.set([p.x, p.y, p.z], i * 3); K.set(p.c.map(v => v * k), i * 3); Z[i] = p.s; }); for (const a of ['position', 'color', 'sz']) this.pg.attributes[a].needsUpdate = true;
    // qualité auto
    const now = performance.now(), raw = now - (this.pf || now); this.pf = now; if (raw > 42 && raw < 220 && !document.hidden) { if (++this.slow > 90 && this.hq) { this.setQuality(false); this.onlow?.(); } } else this.slow = Math.max(0, this.slow - 0.5);
  }
  tickWorld(dt, t, s, flick) {
    const night = 1 - this.day, me = s.house ?? -1; this.props.fire.userData.tick(t); this.props.lm.color.set('#ffd27a').multiplyScalar(0.25 + night * 0.85); this.menhir.mat.color.set('#7fe8f5').multiplyScalar(0.45 + night * (0.45 + Math.sin(t * 1.5) * 0.15));
    if (Math.random() < dt * 9) this.spark(2.9 + Math.random() * 0.6 - 0.3, 0.7, 2.1 + Math.random() * 0.6 - 0.3, { vy: 1.6, vx: Math.random() - 0.5, vz: Math.random() - 0.5, l: 1.5, s: 0.06, c: [1, 0.55, 0.2] });
    this.houses.forEach((H, i) => {
      const p = this.players[i], h = this.L.houses[i], alive = s.alive ? s.alive[p.id] : true, l = toLocal(h, this.cam.position.x, this.cam.position.z), near = Math.hypot(l.x + 1.8, l.z - 3.5) < 2.5, others = Object.values(this.actors).some(a => a.G.visible && Math.hypot(...(q => [q.x + 1.8, q.z - 3.5])(toLocal(h, a.x, a.z))) < 2), can = s.canOpen ? s.canOpen(i) : true;
      const want = s.fps && ((near && can) || (others && this.day > 0.5)) ? 1 : 0; H.o += (want - H.o) * Math.min(1, dt * 7); H.door.rotation.y = H.o * 1.75;
      const lit = alive ? 1 : 0.06, hk = H.haunt ?? 1, inH = s.inHouse === i; H.pane.visible = !inH; H.pane.material.color.set(H.haunt != null ? '#7ff4ff' : '#ffb84d').multiplyScalar(lerp(0.16, 1, night) * lit * hk * (0.9 + 0.1 * Math.sin(t * 3 + i * 2))); H.pane.material.opacity = inH ? 0 : lerp(0.75, 0.95, night); H.fire.visible = alive && (inH || near); if (H.fire.visible) H.fire.userData.tick(t); H.lamp.material.color.set('#ffd27a').multiplyScalar(lit * hk * 0.8); H.water.material.color.set('#1f9db5').multiplyScalar(0.6 + 0.15 * Math.sin(t * 2));
    });
    const hi = s.inHouse ?? -1, hl = this.L.houses[hi >= 0 ? hi : Math.max(0, me)], lp = toWorld(hl, 1.2, -0.9); this.homeL.position.set(lp.x, 2.15, lp.z); this.homeL.intensity = (hi >= 0 ? lerp(8.5, 6, this.day) : lerp(8, 0, this.day)) * flick * (this.houses[hi]?.haunt ?? 1);
    this.handL.visible = !!s.lantern; this.snout.visible = !!s.monster; this.handL.position.y = -0.47 + Math.sin(t * 2) * 0.006 + (s.bob || 0) * 0.5; this.snout.position.y = -0.36 + Math.sin(t * 2.4) * 0.008; this.hand.position.copy(this.cam.position); this.hand.position.y -= 0.2; this.hand.color.set(s.monster ? '#49cfe6' : '#ffc873'); this.hand.intensity = (s.lantern ? (s.inside ? 2.2 : 9) : s.monster ? 6 : 0) * flick * lerp(1, 0.2, this.day);
    if (this.relic) { const g = this.relic.userData.glow; this.relic.position.y = 1.18; if (g && g.material?.color) g.position.y += Math.sin(t * 2.5) * 0.0006; }
    for (const m of Object.values(this.markers)) { m.rotation.y = t * 2; m.position.y += Math.sin(t * 3) * 0.0025; } for (const g of this.scaleG.children) { g.children[0].rotation.y = t * 1.8; g.children[0].position.y = 0.45 + Math.sin(t * 2.5 + g.position.x) * 0.1; if (Math.random() < dt * 2.5) this.spark(g.position.x, 0.4, g.position.z, { vy: 0.8, vx: Math.random() * 0.4 - 0.2, l: 1.4, s: 0.07, c: [0.4, 1, 1] }); } for (const o of this.orbG.children) o.position.y = o.userData.y + Math.sin(t * 2 + o.userData.x) * 0.3;
    for (const a of [...Object.values(this.actors), ...Object.values(this.extra)]) {
      if (!a.G.visible) continue; const k = Math.min(1, dt * 9), ox = a.x, oz = a.z; if (!a.hold) { a.x = lerp(a.x, a.tx, k); a.z = lerp(a.z, a.tz, k); const dr = Math.atan2(Math.sin(a.tr - a.ry), Math.cos(a.tr - a.ry)); a.ry += dr * Math.min(1, dt * 8); a.sp = lerp(a.sp || 0, Math.hypot(a.x - ox, a.z - oz) / Math.max(dt, 1e-3), 0.2); a.y = lerp(a.y || 0, a.ty || 0, k); }
      const inH = !a.hold && a.kind === 'h' && Math.hypot(a.x, a.z) > this.L.R - 4 && this.L.houses.some(h => { const l = toLocal(h, a.x, a.z); return Math.abs(l.x) < 4 && Math.abs(l.z) < 3.5; }), pier = a.x > this.L.island - 3 && Math.abs(a.z) < 2.2; a.G.position.set(a.x, (a.y || 0) + (inH ? 0.28 : pier && !a.hold ? 0.18 : 0), a.z); a.G.rotation.y = a.ry; if (a.kind === 'h' && a.form !== 2 && !a.hold) a.lan.visible = night > 0.5; a.anim(dt, Math.min(5, a.sp || 0)); if (a.kind === 'b' && Math.random() < dt * 14) this.spark(a.x + Math.random() * 0.8 - 0.4, 0.15, a.z + Math.random() * 0.8 - 0.4, { vy: 0.5, l: 0.9, s: 0.1, c: [0.2, 0.7, 0.8] });
    }
    // phare
    const F = this.phare, g = clamp((s.gauge || 0) / (s.target || 1), 0, 1); F.rings.forEach((r, i) => r.material.color.set(g * 6 > i + 0.02 ? '#8ff4ff' : '#17384a')); this.beaconT = Math.max(0, (this.beaconT || 0) - dt); const on = this.beaconT > 0; F.bm.uniforms.o.value = lerp(F.bm.uniforms.o.value, on ? 1.2 : g > 0.98 ? 0.6 : night * g * 0.22, dt * 3); F.bulb.material.color.set(on || g > 0.98 ? '#fff0b8' : '#4b7c90'); F.beam.rotation.y += dt * (on ? 1.6 : 0.5);
    this.arcK = (this.arcK || 0) + dt; if (this.arcK > 0.25) { this.arcK = 0; const v = s.votes ? Object.entries(s.votes) : []; if (v.length || this.arcG.children.length) this.setArcs(v, s.captain); }
  }
  camera(dt, t, s) {
    const c = this.cam, L = this.L; let fov = 72;
    if (this.mode === 'fps') { c.position.set(s.x, s.y, s.z); c.rotation.set(s.pitch, s.yaw, 0); fov = (s.monster ? 84 : 74) + (c.aspect < 0.8 ? 14 : 0); }
    else if (this.mode === 'pier' && L) { this.pierT += dt; const k = Math.min(1, this.pierT / 6), P = L.pier; c.position.set(lerp(P.x1 - 11, P.x1 - 2, k), lerp(3.4, 2.1, k), lerp(8.5, 7.2, k)); c.lookAt(lerp(P.x1 - 7, P.x1 + 1.2, Math.min(1, this.pierT / 3.6)), lerp(1.2, 0.2, k), 0); fov = 46; }
    else { const R = L ? L.R : 22, hi = this.mode === 'dawn'; this.orb = (this.orb ?? 0.5) + dt * (hi ? 0.1 : 0.045); const a = this.orb, rr = hi ? R + 6 : R + 20; c.position.set(Math.cos(a) * rr, hi ? 15 : 9 + Math.sin(t * 0.2) * 1.5, Math.sin(a) * rr); c.lookAt(0, hi ? 1 : 5, 0); fov = 52; }
    if (Math.abs(c.fov - fov) > 0.1) { c.fov = this.mode === 'fps' && this.lastMode === 'fps' ? lerp(c.fov, fov, Math.min(1, dt * 6)) : fov; c.updateProjectionMatrix(); } this.lastMode = this.mode;
  }
  render() { if (this.hq) this.comp.render(); else this.r.render(this.scene, this.cam); }
  project(x, y, z) { const v = this._v ||= V(0, 0, 0); v.set(x, y, z).project(this.cam); return v.z > 1 ? null : { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; }
}
