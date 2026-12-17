// Moteur de règles du Baou Garou. Aucune dépendance à l'affichage : l'hôte le fait tourner,
// les joueurs (humains ou bots) n'envoient que des actions via act().
import { ROLES, SPECIALS, ITEMS, TASKS, NIGHT_EVENTS } from './roles.js';
import { makeLayout, toWorld, circleSpot, houseAt } from './world.js';
import { Bots } from './bots.js';

export const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const pick = a => a[Math.floor(Math.random() * a.length)];
export const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const WOLVES = ['baou', 'infect', 'blanc'];
const DUR = { reveal: 60, nightA: 70, nightB: 24, election: 26, day: 85, vote: 28, decision: 16 };
const VILLAGE_SAY = ['day', 'election', 'vote'];

export function buildDeck(n, pool, force) {
  const has = r => pool.includes(r), nw = n <= 6 ? 1 : n <= 9 ? 2 : 3, w = [];
  const ex = shuffle(['infect', ...(n >= 10 ? ['blanc'] : [])].filter(has));
  while (w.length < nw) w.push(w.length > 0 && ex.length && Math.random() < 0.7 ? ex.pop() : 'baou');
  const d = [], room = n - nw, plain = n >= 10 ? 2 : 1;
  for (const r of ['voyante', 'sorciere']) if (has(r)) d.push(r);
  let solo = 0;
  for (const r of shuffle(SPECIALS.filter(r => has(r) && !d.includes(r) && !WOLVES.includes(r)))) {
    if (d.length >= room - plain) break;
    if (r === 'flute' || r === 'ange') { if (solo) continue; solo = 1; }
    d.push(r);
  }
  while (d.length < room) d.push(d.length % 2 ? 'villageois' : 'villageoise');
  if (force) {
    const arr = WOLVES.includes(force) ? w : d;
    if (!arr.includes(force)) {
      let k = arr.findIndex(r => r.startsWith('village')); if (k < 0) k = arr.length - 1;
      if (force === 'flute' || force === 'ange') { const s = arr.findIndex(r => r === 'flute' || r === 'ange'); if (s >= 0) k = s; }
      arr[k] = force;
    }
  }
  const deck = [...w, ...d];
  const rest = shuffle([...SPECIALS.filter(r => has(r) && !deck.includes(r) && !['flute', 'ange', 'voleur', 'blanc', 'cupidon'].includes(r)), 'villageois', 'baou']);
  const c0 = rest[0], c1 = rest.slice(1).find(r => !(WOLVES.includes(c0) && WOLVES.includes(r))) || 'villageoise';
  return { deck: shuffle(deck), center: [c0, c1] };
}

export class Game {
  /** players: [{id,name,human,look}]  emit(pid|null, ev) */
  constructor({ players, pool = SPECIALS, force = null, speed = 1, emit = () => {} }) {
    this.emit = emit; this.speed = speed; this.L = makeLayout(players.length);
    const { deck, center } = buildDeck(players.length, pool, force);
    if (force) { const h = players.findIndex(p => p.human), k = deck.indexOf(force); if (h >= 0) [deck[h], deck[k]] = [deck[k], deck[h]]; }
    this.center = center;
    this.players = players.map((p, i) => ({
      id: p.id, name: p.name, human: !!p.human, look: p.look, house: i, role: deck[i], start: deck[i], v2: false, alive: true, infected: false,
      pearls: 2, items: {}, known: {}, pos: { x: 0, z: 0, ry: 0, in: i }, lives: deck[i] === 'ancien' ? 2 : 1,
      potLife: true, potDeath: true, canInfect: true, lastProt: null, comedy: null, temp: null, idiotOut: false, enchanted: false, lover: null,
      clues: [], read: {}, used: {}, done: {}, tasks: [], orbs: 0, fish: 0, wentOut: false, lastOut: false, votes: [], howlAt: -99,
    }));
    let b = 0; for (const p of this.players) if (p.role === 'baou') p.v2 = !!(b++ % 2);
    this.by = Object.fromEntries(this.players.map(p => [p.id, p]));
    this.n = 0; this.phase = 'none'; this.sub = ''; this.captain = null; this.marks = {}; this.votes = {}; this.scales = []; this.gauge = 0;
    this.event = 'calme'; this.ready = new Set(); this.steps = []; this.decision = null; this.winner = null; this.flare = 0; this.bottles = [];
    this.scaleId = 1; this.powersLost = false; this.clock = 0; this.victim = null; this.dirty = true;
    this.bots = new Bots(this);
  }
  // --- utilitaires
  get alive() { return this.players.filter(p => p.alive); }
  isWolf(p) { return p.infected || WOLVES.includes(p.role); }
  power(p) {
    if (!p.alive) return null;
    if (this.powersLost && !this.isWolf(p) && p.role !== 'flute') return null;
    return p.role === 'comedien' ? p.temp : p.role;
  }
  camp(p) { if (p.role === 'blanc') return 'blanc'; if (this.isWolf(p)) return 'baou'; if (p.role === 'flute') return 'flute'; if (p.role === 'ange' && this.n <= 1) return 'ange'; return 'village'; }
  cardOf(p) { return p.role === 'baou' && p.v2 ? 'baou2' : p.role; }
  target() { return Math.max(4, Math.round(this.alive.length * 1.1)); }
  setPhase(ph, t, sub = '') { this.phase = ph; this.sub = sub; this.t = this.T = t; this.ready.clear(); this.dirty = true; this.emit(null, { t: 'phase', phase: ph, sub, n: this.n }); }
  toast(pid, text, icon = '') { this.emit(pid, { t: 'toast', text, icon }); }
  place(p, pos, inn) { p.pos = { x: pos.x, z: pos.z, ry: Math.atan2(-pos.x, -pos.z), in: inn }; if (p.human) this.emit(p.id, { t: 'tp', ...p.pos }); }

  // --- déroulé de la partie
  start() { for (const p of this.players) this.place(p, toWorld(this.L.houses[p.house], -0.6, -0.6), p.house); this.setPhase('reveal', DUR.reveal); }
  startNight() {
    this.n++; this.marks = {}; this.victim = null; this.poison = null; this.saved = false; this.infecting = false; this.whiteT = null; this.protected = null; this.votes = {}; this.flare = 0;
    this.event = this.n === 1 ? 'calme' : pick(Object.keys(NIGHT_EVENTS)); this.scales = []; this.nightScales = 0;
    for (const p of this.players) {
      p.done = {}; p.used = {}; p.temp = null; p.orbs = 0; p.wentOut = false; p.tasks = shuffle(Object.keys(TASKS)).slice(0, 3);
      if (p.role === 'comedien' && !p.comedy) p.comedy = shuffle(['voyante', 'salvateur', 'petitefille', 'chasseur']).slice(0, 3);
      if (p.alive) this.place(p, toWorld(this.L.houses[p.house], -0.6, -0.6), p.house);
    }
    this.setPhase('night', DUR.nightA * this.speed, 'A'); this.bots.night();
  }
  midnight() {
    this.bots.flush();
    const c = {}; for (const [w, t] of Object.entries(this.marks)) if (this.by[w].alive && this.by[t].alive) c[t] = (c[t] || 0) + 1;
    const mx = Math.max(0, ...Object.values(c)); this.victim = mx ? pick(Object.keys(c).filter(k => c[k] === mx)) : null;
    for (const p of this.players) if (p.alive && p.enchantedNow) { p.enchantedNow = false; this.emit(p.id, { t: 'enchanted' }); }
    this.setPhase('night', DUR.nightB * this.speed, 'B'); this.bots.midnight();
  }
  survives(p) {
    if (p.role !== 'ancien' || p.lives < 2 || this.powersLost) return false;
    p.lives--; this.toast(p.id, "Les Baous t'ont attaqué… tu as survécu, mais une seule fois.", '🛡️'); return true;
  }
  endNight() {
    this.bots.flush();
    for (const p of this.players) { p.lastOut = p.wentOut; p.wentOut = false; }
    const dead = [], v = this.victim && this.by[this.victim], hit = (p, c) => { if (p.alive && !dead.some(d => d[0] === p)) dead.push([p, c]); };
    if (v && this.protected !== v.id && !this.saved) {
      if (this.infecting) {
        v.infected = true; this.emit(v.id, { t: 'infected' });
        for (const w of this.players) if (w !== v && this.isWolf(w)) this.toast(w.id, `${v.name} a rejoint la meute.`, '🌊');
      } else if (!this.survives(v)) hit(v, 'baou');
    }
    if (this.whiteT) hit(this.by[this.whiteT], 'blanc');
    if (this.poison) hit(this.by[this.poison], 'poison');
    this.setPhase('dawn', 999); this.step = null;
    for (const p of this.alive) this.place(p, circleSpot(this.L, p.house), -1);
    this.steps = [{ d: 4.5, f: () => this.emit(null, { t: 'dawn', count: dead.length }) }];
    for (const [p, c] of dead) this.steps.push({ d: 6.5, f: () => this.kill(p, c) });
    for (const b of this.bottles) this.steps.push({ d: 4.5, f: () => this.emit(null, { t: 'bottle', text: b }) });
    this.bottles = [];
    if (this.gauge >= this.target()) this.steps.push({ d: 6.5, f: () => this.beacon() });
    this.after = () => { if (!this.checkWin()) { if (!this.captain || !this.by[this.captain].alive) this.startElection(); else this.startDay(); } };
  }
  beacon() {
    this.gauge = Math.max(0, this.gauge - this.target()); this.dirty = true;
    const w = this.alive.filter(p => this.isWolf(p)), o = this.alive.filter(p => !this.isWolf(p)); if (!w.length || o.length < 2) return;
    const ids = shuffle([pick(w).id, ...shuffle(o).slice(0, 2).map(p => p.id)]); this.emit(null, { t: 'beacon', ids }); this.bots.clue(ids, null, 0.16);
  }
  kill(p, cause) {
    if (!p.alive) return;
    p.alive = false; this.dirty = true; delete this.marks[p.id]; delete this.votes[p.id];
    p.journal = this.bots.journal(p);
    this.emit(null, { t: 'death', id: p.id, role: this.cardOf(p), infected: p.infected, cause });
    this.bots.onDeath(p, cause);
    const add = [], hunter = (p.role === 'chasseur' || p.temp === 'chasseur') && !this.powersLost;
    if (p.role === 'ancien' && ['vote', 'poison', 'tir'].includes(cause) && !this.powersLost) { this.powersLost = true; this.toast(null, "L'Ancien a été tué par les siens : les villageois perdent leurs pouvoirs !", '⚡'); }
    if (p.lover && this.by[p.lover].alive) { const o = this.by[p.lover]; add.push({ d: 6.5, f: () => this.kill(o, 'chagrin') }); }
    if (hunter && this.alive.length) add.push(this.decide(p, 'shoot'));
    if (this.captain === p.id && this.alive.length) add.push(this.decide(p, 'heir'));
    this.steps.unshift(...add);
  }
  decide(p, kind) {
    p.blind = (p.blind || 0) + 1; // ne dÃ©couvre les cartes des vivants qu'aprÃ¨s son dernier choix
    return {
      d: DUR.decision,
      f: () => {
        if (!this.alive.length) { this.step.t = 0; return; }
        this.decision = { who: p.id, kind }; this.dirty = true; this.emit(null, { t: 'decision', who: p.id, kind });
        if (!p.human) { this.step.t = 3; this.decision.auto = this.bots.decide(p, kind); }
      },
      end: () => {
        const d = this.decision; this.decision = null; this.dirty = true; p.blind--; if (!d) return;
        const t = d.target || d.auto || (kind === 'heir' ? pick(this.alive)?.id : null); if (!t || !this.by[t].alive) return;
        if (kind === 'heir') { this.captain = t; this.emit(null, { t: 'captain', id: t }); this.steps.unshift({ d: 5, f: () => {} }); }
        else { this.emit(null, { t: 'shot', from: p.id, id: t }); this.steps.unshift({ d: 2, f: () => {} }, { d: 6.5, f: () => this.kill(this.by[t], 'tir') }); }
      },
    };
  }
  startElection() { this.votes = {}; this.setPhase('election', DUR.election * this.speed); this.bots.election(); }
  endElection() {
    const c = {}; for (const [v, t] of Object.entries(this.votes)) if (this.by[v].alive && this.by[t].alive) c[t] = (c[t] || 0) + 1;
    const mx = Math.max(0, ...Object.values(c)), id = mx ? pick(Object.keys(c).filter(k => c[k] === mx)) : pick(this.alive).id;
    this.captain = id; this.votes = {};
    this.setPhase('dawn', 999); this.emit(null, { t: 'captain', id, elected: true }); this.step = null; this.steps = [{ d: 5, f: () => {} }]; this.after = () => this.startDay();
  }
  startDay() { this.votes = {}; for (const p of this.players) p.fish = 0; this.setPhase('day', DUR.day * this.speed); this.bots.day(); }
  startVote() { this.votes = {}; this.setPhase('vote', DUR.vote * this.speed); this.bots.vote(); }
  shapeKey(i) { return '?' + ((i * 7 + this.n * 3) % 23); }
  canVote(p) { return p.alive && !p.idiotOut; }
  tally(secret) {
    const c = {};
    for (const [v, t] of Object.entries(this.votes)) { const p = this.by[v]; if (!this.canVote(p) || !this.by[t].alive) continue; c[t] = (c[t] || 0) + (this.captain === v ? 2 : 1) + (secret && p.items.sirene ? 1 : 0); }
    return c;
  }
  endVote() {
    this.bots.flush();
    const c = this.tally(true), mx = Math.max(0, ...Object.values(c)), top = Object.keys(c).filter(k => c[k] === mx);
    for (const [v, t] of Object.entries(this.votes)) { this.by[v].votes.push(t); if (this.by[v].items.sirene) this.by[v].items.sirene--; }
    let out = top.length === 1 ? this.by[top[0]] : null, goat = false;
    if (top.length !== 1) { const g = this.players.find(p => p.alive && p.role === 'bouc' && !this.powersLost); if (g) { out = g; goat = true; } }
    this.setPhase('execution', 999); this.step = null; this.steps = [];
    if (!out) this.steps.push({ d: 4, f: () => this.emit(null, { t: 'novote', tie: top.length > 1 }) });
    else if (out.role === 'idiot' && !out.idiotOut && !this.powersLost && !out.infected) this.steps.push({ d: 7, f: () => { out.idiotOut = true; this.emit(null, { t: 'idiot', id: out.id }); this.dirty = true; this.bots.publicRole(out); } });
    else {
      this.steps.push({ d: 7.5, f: () => this.emit(null, { t: 'plank', id: out.id, goat }) });
      this.steps.push({ d: 6.5, f: () => { this.kill(out, 'vote'); if (out.role === 'ange' && this.n === 1 && !out.infected) { this.steps = []; this.angel = out.id; } } });
    }
    this.after = () => { if (!this.checkWin()) this.startNight(); };
  }
  checkWin() {
    const A = this.alive, w = A.filter(p => this.isWolf(p)), white = A.find(p => p.role === 'blanc');
    const end = (camp, ids) => { this.winner = { camp, ids }; this.setPhase('end', 1e9); this.emit(null, { t: 'end', camp, ids }); return true; };
    const of = c => this.players.filter(p => this.camp(p) === c).map(p => p.id);
    const L = A.filter(p => p.lover), mixed = L.length === 2 && this.isWolf(L[0]) !== this.isWolf(L[1]);
    if (this.angel) return end('ange', [this.angel]);
    if (!A.length) return end('personne', []);
    if (A.length === 2 && mixed) return end('amoureux', L.map(p => p.id));
    const fl = A.find(p => p.role === 'flute' && !p.infected);
    if (fl && A.every(p => p === fl || p.enchanted)) return end('flute', [fl.id]);
    if (white && (A.length === 1 || (A.length === 2 && w.length === 1))) return end('blanc', [white.id]);
    if (!w.length && !fl) return end('village', of('village'));
    if (!w.length && fl && A.length <= 2) return end('flute', [fl.id]);
    if (!w.length && fl) return end('village', of('village'));
    if (!white && ((!mixed && w.length * 2 >= A.length) || w.length === A.length)) return end('baou', of('baou'));
    if (this.n >= 20) return end('personne', []);
    return false;
  }
  humansReady() {
    let h = this.players.filter(p => p.human && p.alive); if (!h.length) h = this.players.filter(p => p.human);
    return h.length > 0 && h.every(p => this.ready.has(p.id));
  }

  tick(dt) {
    if (this.phase === 'none' || this.phase === 'end') return;
    this.clock += dt; this.bots.tick(dt);
    if (this.flare > 0) { this.flare -= dt; if (this.flare <= 0) this.dirty = true; }
    if (this.phase === 'dawn' || this.phase === 'execution') {
      if (this.step) { this.step.t -= dt; if (this.step.t > 0) return; const s = this.step; this.step = null; if (s.end) s.end(); }
      this.step = this.steps.shift() || null;
      if (!this.step) { const a = this.after; this.after = null; if (a) a(); return; }
      this.step.t = this.step.d; this.step.f();
      return;
    }
    this.t -= dt;
    if (this.phase === 'reveal') { if (this.t <= 0 || this.humansReady()) this.startNight(); return; }
    if (this.t > 2 && this.humansReady()) { this.bots.flush(); this.t = 2; this.dirty = true; }
    if (this.t > 0) return;
    if (this.phase === 'night') { if (this.sub === 'A') this.midnight(); else this.endNight(); }
    else if (this.phase === 'election') { this.bots.flush(); this.endElection(); }
    else if (this.phase === 'day') this.startVote();
    else if (this.phase === 'vote') this.endVote();
  }
  setPos(id, x, z, ry, y = 0) {
    const p = this.by[id]; if (!p || ![x, z, ry, y].every(Number.isFinite)) return;
    p.pos = { x, z, ry, y, in: p.alive ? houseAt(this.L, x, z) : -1 };
    if (this.phase === 'night' && p.alive && p.pos.in !== p.house) p.wentOut = true;
  }

  /** Toute action passe ici. Retourne true si acceptée. */
  act(pid, a) {
    const p = this.by[pid]; if (!p || !a || typeof a !== 'object') return false;
    const r = this._act(p, a); if (r) this.dirty = true; return !!r;
  }
  _act(p, a) {
    const own = k => typeof k === 'string' && Object.hasOwn(this.by, k) ? this.by[k] : null;
    const shape = a.a === 'mark' && typeof a.shape === 'string' ? this.players.find((q, i) => q.alive && q.pos.in < 0 && this.shapeKey(i) === a.shape) : null;
    const T = shape || own(a.target), U = own(a.target2), me = p.id, pw = this.power(p), tgt = !!T && T.alive;
    const night = this.phase === 'night', A = night && this.sub === 'A', B = night && this.sub === 'B';
    switch (a.a) {
      case 'ready': this.ready.add(me); return true;
      case 'unready': this.ready.delete(me); return true;
      case 'mark': {
        if (!A || !p.alive || !this.isWolf(p) || !tgt || this.isWolf(T) || this.marks[me] === T.id) return false;
        const h = this.L.houses[T.house];
        if (T.items.verrou) {
          T.items.verrou--; this.emit(T.id, { t: 'alert', text: 'CRAC ! Un Baou vient de briser ton verrou !' });
          this.toast(me, `Le verrou de ${T.name} a cédé. Marque encore une fois pour finir le travail.`, '🔒'); this.emit(null, { t: 'noise', x: h.x, z: h.z }); return true;
        }
        this.marks[me] = T.id; this.dropScale(p, T); this.emit(me, { t: 'marked', id: T.id });
        for (const w of this.alive) if (w !== p && this.isWolf(w)) this.toast(w.id, `${p.name} marque la porte de ${T.name}.`, '🌊');
        return true;
      }
      case 'see':
        if (!A || pw !== 'voyante' || p.used.see || !tgt || T === p) return false;
        p.used.see = 1; p.known[T.id] = T.infected ? 'baou' : this.cardOf(T); this.emit(me, { t: 'see', id: T.id, role: p.known[T.id] }); return true;
      case 'protect':
        if (!A || pw !== 'salvateur' || p.used.protect || !tgt || p.lastProt === T.id) return false;
        p.used.protect = 1; p.lastProt = T.id; this.protected = T.id; this.emit(me, { t: 'protect', id: T.id }); return true;
      case 'cupid':
        if (!A || this.n !== 1 || p.role !== 'cupidon' || p.used.cupid || !tgt || !U || U === T) return false;
        p.used.cupid = 1; T.lover = U.id; U.lover = T.id; this.emit(me, { t: 'cupid', a: T.id, b: U.id });
        this.emit(T.id, { t: 'lover', id: U.id }); this.emit(U.id, { t: 'lover', id: T.id }); return true;
      case 'thief': {
        if (!A || this.n !== 1 || p.role !== 'voleur' || p.used.thief) return false;
        p.used.thief = 1; const c = a.i === 0 || a.i === 1 ? this.center[a.i] : null; if (!c) return true;
        this.center[a.i] = 'voleur'; p.role = c; if (c === 'ancien') p.lives = 2; this.emit(me, { t: 'newrole', role: c });
        if (this.isWolf(p)) for (const w of this.alive) if (w !== p && this.isWolf(w)) this.toast(w.id, `${p.name} a rejoint la meute.`, '🌊');
        if (!p.human) this.bots.planNight(p); return true;
      }
      case 'comedy':
        if (!A || !p.alive || p.role !== 'comedien' || p.temp || !Number.isInteger(a.i) || !p.comedy?.[a.i] || this.powersLost) return false;
        p.temp = p.comedy.splice(a.i, 1)[0]; this.emit(me, { t: 'comedy', role: p.temp }); return true;
      case 'enchant':
        if (!A || pw !== 'flute' || p.used.enchant || !tgt || T === p || T.enchanted) return false;
        p.used.enchant = 1;
        for (const q of [T, U]) if (q && q.alive && q !== p && !q.enchanted) { q.enchanted = true; q.enchantedNow = true; }
        this.emit(me, { t: 'enchantdone', ids: [T.id, U?.id].filter(Boolean) }); return true;
      case 'heal': if (!B || pw !== 'sorciere' || !p.potLife || !this.victim) return false; p.potLife = false; this.saved = true; return true;
      case 'poison': if (!B || pw !== 'sorciere' || !p.potDeath || !tgt) return false; p.potDeath = false; this.poison = T.id; return true;
      case 'infect': if (!B || pw !== 'infect' || !p.canInfect || !this.victim) return false; p.canInfect = false; this.infecting = true; return true;
      case 'white': if (!B || pw !== 'blanc' || this.n % 2 || p.used.white || !tgt || T === p) return false; p.used.white = 1; this.whiteT = T.id; return true;
      case 'task': {
        if (!night || !p.alive || !p.tasks.includes(a.s) || p.done[a.s]) return false;
        p.done[a.s] = 1; p.pearls += this.event === 'perles' ? 2 : 1; this.gauge = Math.max(0, this.gauge + (this.isWolf(p) ? -0.5 : 1));
        if (p.tasks.every(t => p.done[t])) { p.done = {}; p.tasks = shuffle(Object.keys(TASKS).filter(t => t !== a.s)).slice(0, 3); }
        return true;
      }
      case 'fish': if (this.phase !== 'day' || !p.alive || p.fish >= 4) return false; p.fish++; p.pearls++; return true;
      case 'scale': {
        const k = this.scales.findIndex(s => s.id === a.id); if (k < 0 || !p.alive) return false;
        const s = this.scales[k]; if (Math.hypot(s.x - p.pos.x, s.z - p.pos.z) > 5) return false;
        this.scales.splice(k, 1); p.pearls++;
        if (this.isWolf(p)) { this.toast(me, 'Tu fais disparaître la preuve.', '🌊'); return true; }
        p.clues.push({ ids: s.ids, n: this.n }); this.emit(me, { t: 'clue', ids: s.ids }); if (!p.human) this.bots.clue(s.ids, p, 0.2); return true;
      }
      case 'search': if (!T || T.alive || !p.alive || p.read[T.id] || night) return false; p.read[T.id] = 1; p.pearls++; this.emit(me, { t: 'journal', id: T.id, text: T.journal }); return true;
      case 'buy': {
        const it = Object.hasOwn(ITEMS, a.item) ? ITEMS[a.item] : null; if (!it || !p.alive || p.pearls < it.price) return false;
        if (a.item === 'registre') { if (!tgt || night) return false; this.emit(me, { t: 'register', id: T.id, out: T.lastOut }); }
        else if (a.item === 'bouteille') { const s = String(a.text || '').trim().slice(0, 140); if (!s) return false; this.bottles.push(s); this.toast(me, "La bouteille dérive… elle sera lue à l'aube.", '🍾'); }
        else p.items[a.item] = (p.items[a.item] || 0) + 1;
        p.pearls -= it.price; return true;
      }
      case 'flare': if (!night || !p.alive || !p.items.fusee || p.pos.in >= 0) return false; p.items.fusee--; this.flare = 6; this.emit(null, { t: 'flare', x: p.pos.x, z: p.pos.z }); return true;
      case 'howl': if (!night || !p.alive || !this.isWolf(p) || p.pos.in >= 0 || this.clock - p.howlAt < 8) return false; p.howlAt = this.clock; this.emit(null, { t: 'howl', x: p.pos.x, z: p.pos.z }); return true;
      case 'haunt': if (p.alive || !night || p.used.haunt || !tgt) return false; p.used.haunt = 1; this.emit(null, { t: 'haunt', house: T.house }); return true;
      case 'orb': if (p.alive || !night || p.orbs >= 8) return false; p.orbs++; this.gauge = Math.max(0, this.gauge + (this.isWolf(p) ? -0.34 : 0.34)); return true;
      case 'accuse': case 'trust': case 'ask': case 'askrole':
        if (!VILLAGE_SAY.includes(this.phase) || !p.alive || !tgt || T === p) return false; return this.bots.talk(p, a.a, T);
      case 'claim': if (!VILLAGE_SAY.includes(this.phase) || !p.alive || !Object.hasOwn(ROLES, a.role)) return false; return this.bots.talk(p, 'claim', tgt ? T : null, { role: a.role, verdict: a.verdict === 'baou' ? 'baou' : 'safe' });
      case 'share': { const c = p.clues[a.i]; if (!VILLAGE_SAY.includes(this.phase) || !p.alive || !c || c.shared) return false; c.shared = 1; return this.bots.talk(p, 'share', null, { ids: c.ids }); }
      case 'chat': {
        const s = String(a.text || '').trim().slice(0, 200); if (!s) return false;
        if (!p.alive) { for (const q of this.players) if (!q.alive) this.emit(q.id, { t: 'say', from: me, text: s, ghost: 1 }); return true; }
        if (night) {
          if (!this.isWolf(p)) { this.toast(me, "La nuit, personne ne t'entend.", '🌙'); return false; }
          for (const q of this.players) if (!q.alive || this.isWolf(q)) this.emit(q.id, { t: 'say', from: me, text: s, pack: 1 }); return true;
        }
        this.emit(null, { t: 'say', from: me, text: s }); this.bots.heard(p, s); return true;
      }
      case 'vote':
        if (!['vote', 'election'].includes(this.phase) || !p.alive || !tgt || this.votes[me] === T.id) return false;
        if (this.phase === 'vote' && (!this.canVote(p) || T === p)) return false;
        this.votes[me] = T.id; this.emit(null, { t: 'vote', from: me, id: T.id }); return true;
      case 'decide': if (!this.decision || this.decision.who !== me || !tgt || !this.step) return false; this.decision.target = T.id; this.step.t = 0; return true;
    }
    return false;
  }
  dropScale(w, T) {
    const max = this.event === 'mue' ? 5 : this.event === 'orage' ? 1 : 2; if (this.nightScales >= max) return;
    if (this.nightScales > 0 && this.event !== 'mue' && Math.random() < 0.4) return;
    for (let k = this.event === 'mue' ? 2 : 1; k--;) {
      this.nightScales++;
      const q = toWorld(this.L.houses[T.house], rnd(-2.6, 2.6), rnd(5, 8)), o = shuffle(this.alive.filter(p => p !== w && p !== T)).slice(0, 2);
      this.scales.push({ id: this.scaleId++, x: q.x, z: q.z, ids: shuffle([w.id, ...o.map(p => p.id)]) });
    }
  }
  dropHuman(id) {
    const p = this.by[id]; if (!p || !p.human || this.phase === 'end') return;
    p.human = false; this.toast(null, `${p.name} a quitté le port. Un bot prend sa place.`, '🚣'); this.dirty = true;
    if (this.phase === 'night' && this.sub === 'A' && p.alive) this.bots.planNight(p);
    if (this.phase === 'vote' && p.alive) this.bots.vote(p);
    if (this.decision?.who === id) { this.decision.auto = this.bots.decide(p, this.decision.kind); this.step.t = Math.min(this.step.t, 2); }
  }

  // --- ce que chaque joueur a le droit de savoir
  viewFor(id) {
    const me = this.by[id], over = this.phase === 'end', ghost = !me.alive && !me.blind, wolf = this.isWolf(me);
    const showVictim = ghost || (this.sub === 'B' && this.phase === 'night' && (wolf || this.power(me) === 'sorciere'));
    return {
      phase: this.phase, sub: this.sub, t: this.t, T: this.T, n: this.n, event: this.event, gauge: this.gauge, target: this.target(), captain: this.captain, votes: this.votes, flare: this.flare > 0,
      tally: this.phase === 'vote' ? this.tally(false) : null, winner: this.winner, powersLost: this.powersLost, ready: [...this.ready],
      decision: this.decision && { who: this.decision.who, kind: this.decision.kind }, scales: this.scales.map(({ id, x, z }) => ({ id, x, z })),
      victim: showVictim ? this.victim : null, marks: wolf || ghost ? this.marks : null,
      players: this.players.map(p => {
        const see = over || !p.alive || p === me || ghost || p.idiotOut, k = me.known[p.id];
        return {
          id: p.id, name: p.name, human: p.human, look: p.look, house: p.house, alive: p.alive, role: see ? this.cardOf(p) : k || null, infected: see && p.infected,
          wolf: see || wolf ? this.isWolf(p) : ['baou', 'baou2', 'infect', 'blanc'].includes(k), noVote: p.idiotOut, ench: p.enchanted && (me.role === 'flute' || me.enchanted || ghost || over), start: over ? p.start : null,
        };
      }),
      me: {
        id, role: this.cardOf(me), alive: me.alive, wolf, infected: me.infected, power: this.power(me), pearls: me.pearls, items: me.items, tasks: me.tasks, done: me.done, used: me.used,
        potLife: me.potLife, potDeath: me.potDeath, canInfect: me.canInfect, lastProt: me.lastProt, comedy: me.comedy?.length || 0, temp: me.temp, lover: me.lover, clues: me.clues, orbs: me.orbs,
        fish: me.fish, read: me.read, house: me.house, healed: !!this.saved && this.power(me) === 'sorciere', infecting: wolf && !!this.infecting, noVote: me.idiotOut,
        center: me.role === 'voleur' && this.n === 1 && !me.used.thief ? this.center : null,
      },
    };
  }
  /** Positions visibles par un joueur : [clé, x, z, ry, forme, y]. Formes : 0 humain, 1 Baou, 2 silhouette, 3 fantôme, 4 Baou blanc, 5 Infect Père */
  posFor(id) {
    const me = this.by[id], night = this.phase === 'night', out = [], ghost = !me.alive, wolf = this.isWolf(me), pf = this.power(me) === 'petitefille', r = v => Math.round(v * 100) / 100;
    this.players.forEach((p, i) => {
      if (p === me) return; const q = p.pos, at = [r(q.x), r(q.z), r(q.ry)];
      if (!p.alive) { if (ghost && p.human) out.push([p.id, ...at, 3, q.y || 0]); return; }
      if (!night) { out.push([p.id, ...at, 0, 0]); return; }
      if (q.in >= 0 && !ghost) return;
      const monster = this.isWolf(p) && q.in !== p.house, near = pf && monster && Math.hypot(q.x - me.pos.x, q.z - me.pos.z) < 11;
      if (near && !me.known[p.id]) { me.known[p.id] = 'baou'; this.emit(id, { t: 'spotted', id: p.id }); this.dirty = true; }
      const known = ghost || this.flare > 0 || (wolf && this.isWolf(p)) || near;
      out.push([known ? p.id : this.shapeKey(i), ...at, monster ? (known && !near && p.role === 'blanc' ? 4 : known && !near && p.role === 'infect' ? 5 : 1) : known ? 0 : 2, 0]);
    });
    return out;
  }
}
