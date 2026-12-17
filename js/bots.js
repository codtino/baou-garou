// Cerveau des bots : déplacements, choix de nuit, soupçons, discussions et votes.
import { ROLES } from './roles.js';
import { toWorld, circleSpot, STATIONS } from './world.js';

const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)], chance = p => Math.random() < p;
const shuffle = a => a.map(v => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map(v => v[1]);
const clamp = v => Math.max(0.01, Math.min(0.99, v));
const bare = r => ROLES[r].name;

const SAY = {
  accuse: ['{T}, tu sens la marée basse depuis ce matin.', 'Je parie mon bateau que {T} est un Baou.', '{T} évite mon regard. Ça ne me plaît pas.', 'Moi, je vote {T}. Trop calme pour être honnête.', 'Regardez les mains de {T}… ce ne seraient pas des écailles ?', "J'ai un mauvais pressentiment sur {T}.", '{T} en sait plus qu\'il ne faut sur la nuit dernière.'],
  accuseWhy: { vote: ['{T} a voté contre un innocent. Je n\'oublie pas.', 'Hier, {T} nous a fait noyer quelqu\'un de bien !'], clue: ['Les indices mènent à {T}, je vous le dis.', 'Une écaille près des maisons, et {T} dans la liste. Coïncidence ?'], back: ['Tu m\'accuses, {T} ? C\'est toi le Baou !', '{T} m\'attaque pour détourner les soupçons.'], follow: ['Je suis d\'accord : {T} est louche.', 'Pareil pour moi, {T} cache quelque chose.'] },
  trust: ['Je réponds de {T}.', '{T} est net, j\'en mettrais ma barque à couper.', 'Laissez {T} tranquille, on perd du temps.'],
  thanks: ['Merci {T}, ça fait plaisir.', 'Enfin quelqu\'un de raisonnable.'],
  deny: ['Moi ? Je dormais, les mains pleines de sel !', 'Tu te trompes de poisson, {T}.', 'Vous allez le regretter si vous me jetez à l\'eau.', 'N\'importe quoi. Demandez à mes voisins.'],
  inside: ['Chez moi, à réparer mon filet.', 'Dans ma maison. J\'ai entretenu le feu toute la nuit.', 'Je n\'ai pas mis le nez dehors.', 'Au chaud, à écouter mes coquillages.'],
  outside: ['Je suis sorti chercher des écailles, rien de mal.', 'Dehors, oui. J\'avais entendu du bruit.', 'J\'ai fait un tour sur la place, j\'ai vu une ombre filer.'],
  role: ['Simple habitant du port. Et toi ?', 'Je préfère garder ma carte pour moi.', 'Si je le dis, je suis mort cette nuit.', 'Un rôle utile au village, crois-moi.'],
  idle: ['Quelle nuit… la mer grondait.', 'Il faut allumer ce phare, les amis. Travaillez la nuit !', 'Quelqu\'un a fouillé la maison des disparus ?', 'On ne vote pas au hasard, hein.', 'J\'ai entendu gratter à ma porte.', 'Cherchez les écailles près des maisons !'],
  quiet: ['Personne de mort ? Merci au Salvateur… ou à la chance.', 'Une nuit sans victime. Les Baous doivent enrager.'],
};
const fill = (s, T) => s.replaceAll('{T}', T ? T.name : '');

export class Bots {
  constructor(g) {
    this.g = g; this.queue = []; this.sus = {}; this.facts = {}; this.claims = []; this.route = {}; this.said = {}; this.deadly = null;
    for (const p of g.players) { this.sus[p.id] = {}; this.facts[p.id] = {}; for (const q of g.players) this.sus[p.id][q.id] = rnd(0.22, 0.42); }
  }
  get bots() { return this.g.alive.filter(p => !p.human); }
  at(t, f, must = false) { this.queue.push({ t, f, must }); }
  flush() { const q = this.queue.filter(x => x.must).sort((a, b) => a.t - b.t); this.queue = []; for (const x of q) x.f(); }
  bump(i, j, d) { if (i === j) return; this.sus[i][j] = clamp(this.sus[i][j] + d); }
  S(i, j) { const f = this.facts[i][j]; return f === 'baou' ? 0.98 : f === 'safe' ? 0.03 : this.sus[i][j]; }

  // --- déplacements
  go(p, dest, then, speed) { // suit l'anneau autour du menhir, en passant par les portes
    const L = this.g.L, h = L.houses[p.house], pts = [], R = L.R - 8.5;
    const from = p.pos;
    if (from.in === p.house) pts.push(toWorld(h, -1.8, 2.4), toWorld(h, -1.8, 5));
    let a0 = pts.length ? h.a : Math.atan2(from.z, from.x), a1 = Math.atan2(dest.z, dest.x), d = a1 - a0; d = Math.atan2(Math.sin(d), Math.cos(d));
    if (Math.abs(d) > 0.25 || pts.length) { const k = Math.max(1, Math.ceil(Math.abs(d) / 0.35)); for (let i = 0; i <= k; i++) { const a = a0 + d * i / k; pts.push({ x: Math.cos(a) * R, z: Math.sin(a) * R }); } }
    if (dest.in === p.house) pts.push(toWorld(h, -1.8, 5), toWorld(h, -1.8, 2.4));
    pts.push(dest); this.route[p.id] = { pts, then, speed: speed || 3 };
  }
  roam(p) { const s = pick(Object.keys(STATIONS)), q = STATIONS[s], c = { x: q.x * 0.72, z: q.z * 0.6 }; this.route[p.id] = { pts: [{ ...toWorld(this.g.L.houses[p.house], c.x, c.z), in: p.house }], speed: 1.5 }; }
  tick(dt) {
    const g = this.g;
    for (const x of this.queue) x.t -= dt;
    const due = this.queue.filter(x => x.t <= 0); if (due.length) { this.queue = this.queue.filter(x => x.t > 0); for (const x of due) x.f(); }
    for (const p of this.bots) {
      const r = this.route[p.id];
      if (!r || !r.pts.length) {
        if (Math.random() < dt * 0.35) { if (g.phase === 'night' && p.pos.in === p.house) this.roam(p); else if (g.phase === 'day' && Math.random() < 0.4) { const a = rnd(0, 6.28), q = rnd(4.6, g.L.R - 8); this.route[p.id] = { pts: [{ x: Math.cos(a) * q, z: Math.sin(a) * q }].filter(d => this.clear(p.pos, d)), speed: 1.7 }; } }
        continue;
      }
      const d = r.pts[0], dx = d.x - p.pos.x, dz = d.z - p.pos.z, l = Math.hypot(dx, dz), s = r.speed * dt;
      if (l <= s) { g.setPos(p.id, d.x, d.z, p.pos.ry); r.pts.shift(); if (!r.pts.length) { const f = r.then; delete this.route[p.id]; if (f) f(); } }
      else g.setPos(p.id, p.pos.x + dx / l * s, p.pos.z + dz / l * s, Math.atan2(dx, dz));
    }
  }
  clear(a, b) { const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, -(a.x * dx + a.z * dz) / l2)); return Math.hypot(a.x + dx * t, a.z + dz * t) > 2.6; }

  // --- nuit
  night() { this.queue = []; this.route = {}; for (const p of this.bots) this.planNight(p); }
  planNight(p) {
    const g = this.g, S = g.speed, home = { ...toWorld(g.L.houses[p.house], -0.6, 0), in: p.house };
    const others = g.alive.filter(q => q !== p), wolf = g.isWolf(p), hi = () => others.slice().sort((a, b) => this.S(p.id, b.id) - this.S(p.id, a.id));
    const act = (t, f) => this.at(t * S, () => { if (p.alive && g.phase === 'night' && g.sub === 'A') f(); }, true);
    for (let k = wolf ? 1 : 2; k--;) if (chance(0.62)) this.at(rnd(14, 60) * S, () => { const s = p.tasks.find(t => !p.done[t]); if (s && p.alive) g.act(p.id, { a: 'task', s }); });
    if (p.role === 'voleur' && g.n === 1) return act(rnd(4, 9), () => { const i = g.center.findIndex(r => !r.startsWith('village') && r !== 'baou'); g.act(p.id, { a: 'thief', i: chance(0.75) ? i : -1 }); });
    if (p.role === 'cupidon' && g.n === 1) act(rnd(4, 12), () => { const [a, b] = shuffle(g.alive); g.act(p.id, { a: 'cupid', target: a.id, target2: b.id }); });
    if (p.role === 'comedien') act(3, () => g.act(p.id, { a: 'comedy', i: 0 }));
    act(rnd(10, 26), () => {
      const w = g.power(p);
      if (w === 'voyante') { const c = others.filter(q => q.alive && !this.facts[p.id][q.id]); const t = c.length ? (chance(0.5) ? c.sort((a, b) => this.sus[p.id][b.id] - this.sus[p.id][a.id])[0] : pick(c)) : null; if (t && g.act(p.id, { a: 'see', target: t.id })) this.facts[p.id][t.id] = g.isWolf(t) ? 'baou' : 'safe'; }
      if (w === 'salvateur') { const c = shuffle(g.alive.filter(q => q.id !== p.lastProt)).sort((a, b) => this.value(b, p) - this.value(a, p)); g.act(p.id, { a: 'protect', target: (chance(0.7) ? c[0] : pick(c)).id }); }
      if (w === 'flute') { const c = shuffle(others.filter(q => q.alive && !q.enchanted)); if (c[0]) g.act(p.id, { a: 'enchant', target: c[0].id, target2: c[1]?.id }); }
      if (w === 'petitefille' && chance(0.38)) { const t = pick(others.filter(q => g.isWolf(q))); if (t) { this.facts[p.id][t.id] = 'baou'; p.known[t.id] = 'baou'; } if (chance(0.2)) this.seenGirl = p.id; }
    });
    if (wolf) {
      // la meute sort, rejoint la maison visée et la marque
      this.at(rnd(7, 20) * S, () => {
        if (!p.alive || g.sub !== 'A') return; const t = this.prey(p); if (!t) return;
        const front = toWorld(g.L.houses[t.house], -1.8 + rnd(-0.8, 0.8), 4.6);
        this.go(p, front, () => { if (g.sub === 'A') { this.mark(p, t); this.at(rnd(3, 12) * S, () => { if (p.alive && g.phase === 'night') this.go(p, home, null, 3.6); }); } else this.go(p, home, null, 3.6); }, 3.6);
      });
      act(66, () => { if (!g.marks[p.id]) { const t = this.prey(p); if (t) this.mark(p, t); } });
    } else if (chance(g.n > 1 ? 0.3 : 0.15)) {
      this.at(rnd(12, 45) * S, () => { // curieux de passage
        if (!p.alive || g.phase !== 'night') return; const s = pick(g.scales), a = rnd(0, 6.28), dest = s ? { x: s.x, z: s.z } : { x: Math.cos(a) * (g.L.R - 8), z: Math.sin(a) * (g.L.R - 8) };
        this.go(p, dest, () => { if (s) g.act(p.id, { a: 'scale', id: s.id }); if (g.phase === 'night') this.go(p, home, null, 3.2); }, 2.8);
      });
    }
  }
  mark(p, t) { if (t.alive && g_ok(this.g)) { if (!this.g.act(p.id, { a: 'mark', target: t.id }) || t.items.verrou !== undefined && !this.g.marks[p.id]) this.g.act(p.id, { a: 'mark', target: t.id }); } }
  value(q, from) { let v = rnd(0, 0.4); if (this.g.captain === q.id) v += 0.4; for (const c of this.claims) if (c.from === q.id && c.role === 'voyante') v += 0.8; if (q === from) v += 0.2; return v; }
  prey(p) {
    const g = this.g, c = g.alive.filter(q => !g.isWolf(q) && q.id !== p.lover); if (!c.length) return null;
    const hum = Object.entries(g.marks).find(([w]) => g.by[w].human); if (hum && chance(0.85)) return g.by[hum[1]];
    if (this.seenGirl && g.by[this.seenGirl].alive && chance(0.6)) return g.by[this.seenGirl];
    const m = Object.values(g.marks)[0]; if (m && chance(0.8)) return g.by[m];
    if (this.packTarget?.n === g.n && g.by[this.packTarget.id].alive && chance(0.75)) return g.by[this.packTarget.id];
    const out = c.filter(q => q.pos.in < 0 && chance(0.35)); // un villageois dehors est une proie tentante
    const t = out.length ? pick(out) : c.sort((a, b) => this.value(b) - this.value(a))[chance(0.5) ? 0 : Math.floor(rnd(0, c.length))]; this.packTarget = { n: g.n, id: t.id }; return t;
  }
  midnight() {
    const g = this.g, S = g.speed; this.seenGirl = null;
    for (const p of this.bots) {
      const pw = g.power(p), others = g.alive.filter(q => q !== p), act = f => this.at(rnd(6, 16) * S, () => { if (p.alive && g.sub === 'B') f(); }, true);
      if (pw === 'sorciere') act(() => {
        if (g.victim && p.potLife && (g.victim === p.id || chance(g.n === 1 ? 0.5 : 0.65))) { g.act(p.id, { a: 'heal' }); return; }
        const t = others.slice().sort((a, b) => this.S(p.id, b.id) - this.S(p.id, a.id))[0]; if (t && p.potDeath && t.id !== g.victim && this.S(p.id, t.id) > (g.n > 2 ? 0.66 : 0.8)) g.act(p.id, { a: 'poison', target: t.id });
      });
      if (p.role === 'infect') act(() => { if (chance(0.35)) g.act(p.id, { a: 'infect' }); });
      if (p.role === 'blanc' && g.n % 2 === 0) act(() => { const w = others.filter(q => g.isWolf(q)), t = w.length && chance(0.7) ? pick(w) : pick(others); if (t && t.id !== g.victim) g.act(p.id, { a: 'white', target: t.id }); });
    }
  }

  // --- soupçons
  clue(ids, p, w) { for (const b of p ? [p] : this.bots) for (const id of ids) this.bump(b.id, id, w); if (p) this.facts[p.id].__clue = ids; }
  publicRole(q) { for (const b of this.g.players) this.facts[b.id][q.id] = this.g.isWolf(q) ? 'baou' : 'safe'; }
  onDeath(p, cause) {
    const g = this.g, wolf = g.isWolf(p); delete this.route[p.id]; this.publicRole(p); this.deadly = { p, cause, wolf, n: g.n };
    for (const b of this.bots) {
      for (const q of g.players) { if (q === p) continue; if (q.votes.at(-1) === p.id && cause === 'vote') this.bump(b.id, q.id, wolf ? -0.12 : 0.07); if (this.said[q.id + '>' + p.id] === 'trust' && wolf) this.bump(b.id, q.id, 0.14); if (this.said[q.id + '>' + p.id] === 'accuse' && wolf) this.bump(b.id, q.id, -0.1); }
      for (const c of this.claims) if (c.from === p.id && c.role === 'voyante' && c.target) { if (p.role === 'voyante') this.facts[b.id][c.target] = c.verdict; else if (wolf) this.bump(b.id, c.target, c.verdict === 'baou' ? -0.25 : 0.2); }
    }
  }
  journal(p) {
    const g = this.g, seen = Object.entries(p.known).map(([id, r]) => `${g.by[id].name} : ${bare(r === 'baou2' ? 'baou' : r)}`);
    if (g.isWolf(p)) return p.infected ? "L'encre vire au vert à mi-page. La suite n'est que griffures." : 'Les pages sont trempées. Des écailles collent à la reliure.';
    if (seen.length) return `« Ce que j'ai vu la nuit — ${seen.join(' ; ')}. »`;
    if (p.role === 'salvateur' && p.lastProt) return `« La nuit dernière, mon bouclier veillait sur ${g.by[p.lastProt].name}. »`;
    if (p.clues.length) return `« Trouvé une écaille. Elle vient de ${p.clues.at(-1).ids.map(i => g.by[i].name).join(', ou de ')}. »`;
    const t = p.human ? g.by[p.votes.at(-1)] : g.alive.slice().sort((a, b) => this.S(p.id, b.id) - this.S(p.id, a.id))[0];
    return t ? `« Je me méfie de ${t.name}. Si je disparais, pensez-y. »` : '« Rien à signaler. La mer est calme. »';
  }
  decide(p, kind) {
    const g = this.g, c = g.alive.filter(q => q !== p); if (!c.length) return null; const wolf = g.isWolf(p);
    const s = c.slice().sort((a, b) => this.S(p.id, b.id) - this.S(p.id, a.id));
    if (kind === 'shoot') return (wolf ? s.filter(q => !g.isWolf(q))[0] || s[0] : s[0]).id;
    return (wolf ? c.find(q => g.isWolf(q)) || s.at(-1) : s.at(-1)).id;
  }

  // --- parole
  say(p, text, extra = {}) { this.g.emit(null, { t: 'say', from: p.id, text, ...extra }); }
  cred(i, from) { return Math.max(0.15, 1 - this.S(i, from) * 1.25); }
  /** Une prise de parole structurée : met à jour les soupçons et déclenche des réponses. */
  talk(p, kind, T, x = {}) {
    const g = this.g, key = `${g.n}${p.id}${kind}${T?.id}${x.role || ''}`; if (this.said[key] && kind !== 'ask' && kind !== 'askrole') return false; this.said[key] = 1;
    const hear = this.bots.filter(b => b !== p), reply = (b, f, t = rnd(1.2, 2.6)) => this.at(t, () => { if (b.alive && !['night', 'execution', 'end'].includes(g.phase)) f(); });
    if (kind === 'accuse') {
      this.said[p.id + '>' + T.id] = 'accuse'; this.say(p, x.text || fill(pick(SAY.accuse), T), { kind, target: T.id });
      for (const b of hear) if (b !== T) this.bump(b.id, T.id, 0.085 * this.cred(b.id, p.id));
      if (!T.human) { this.bump(T.id, p.id, 0.12); reply(T, () => chance(0.45) ? this.talk(T, 'accuse', p, { text: fill(pick(SAY.accuseWhy.back), p) }) : this.say(T, fill(pick(SAY.deny), p))); }
    } else if (kind === 'trust') {
      this.said[p.id + '>' + T.id] = 'trust'; this.say(p, fill(pick(SAY.trust), T), { kind, target: T.id });
      for (const b of hear) this.bump(b.id, T.id, -0.07 * this.cred(b.id, p.id)); if (!T.human) { this.bump(T.id, p.id, -0.1); if (chance(0.5)) reply(T, () => this.say(T, fill(pick(SAY.thanks), p))); }
    } else if (kind === 'ask') {
      this.say(p, `${T.name}, tu étais où cette nuit ?`, { kind, target: T.id });
      if (!T.human) reply(T, () => { const honest = T.lastOut && !g.isWolf(T) && chance(0.85), cover = g.isWolf(T) && chance(0.2); this.say(T, pick(honest || cover ? SAY.outside : SAY.inside)); });
    } else if (kind === 'askrole') {
      this.say(p, `${T.name}, montre-nous ta carte !`, { kind, target: T.id });
      if (!T.human) reply(T, () => { if (T.role === 'voyante' && this.hot(T) && chance(0.7)) this.claimSeer(T); else this.say(T, pick(SAY.role)); });
    } else if (kind === 'claim') {
      this.claims.push({ from: p.id, role: x.role, target: T?.id, verdict: x.verdict, n: g.n });
      const rivals = this.claims.filter(c => c.role === x.role && c.from !== p.id && g.by[c.from].alive).length;
      this.say(p, `Je suis ${bare(x.role)} !${T ? ` ${T.name} est ${x.verdict === 'baou' ? 'un Baou Garou' : 'innocent'} !` : ''}`, { kind, target: T?.id, shout: 1 });
      for (const b of hear) {
        const c = this.cred(b.id, p.id) * (rivals ? 0.45 : 1); this.bump(b.id, p.id, rivals ? 0.06 : -0.12);
        if (T && b !== T && x.role === 'voyante') this.bump(b.id, T.id, (x.verdict === 'baou' ? 0.5 : -0.32) * c);
        if (b.role === x.role && !x.role.startsWith('village')) { this.facts[b.id][p.id] = 'baou'; if (chance(0.8)) reply(b, () => this.say(b, `Menteur ! ${bare(x.role)}, c'est moi !`, { shout: 1 }), rnd(1.5, 3)); }
        if (b === T && x.verdict === 'baou') { this.bump(b.id, p.id, 0.4); reply(b, () => chance(0.5) && g.isWolf(b) && !rivals ? this.talk(b, 'claim', p, { role: 'voyante', verdict: 'baou' }) : this.say(b, fill(pick(SAY.deny), p))); }
      }
    } else if (kind === 'share') {
      this.say(p, `J'ai trouvé une écaille. Elle vient de ${x.ids.map(i => g.by[i].name).join(', ou de ')}.`, { kind, shout: 1 });
      for (const b of hear) for (const id of x.ids) this.bump(b.id, id, 0.13 * this.cred(b.id, p.id)); this.bots.forEach(b => this.bump(b.id, p.id, -0.06));
    }
    return true;
  }
  heard(p, s) { // messages libres : on comprend les noms et quelques verbes
    const g = this.g, t = s.toLowerCase(), T = g.alive.find(q => q !== p && t.includes(q.name.toLowerCase())); if (!T) return;
    const neg = /innocent|confiance|gentil|pas un baou|net\b/.test(t), bad = /baou|loup|vote|louche|accuse|coupable|suspect|menteur/.test(t);
    for (const b of this.bots) if (b !== T && (neg || bad)) this.bump(b.id, T.id, (neg ? -0.06 : 0.07) * this.cred(b.id, p.id));
    if (!T.human && (bad || t.includes('?')) && !neg) this.at(rnd(1, 2.5), () => T.alive && g.phase !== 'night' && this.say(T, fill(pick(t.includes('?') && !bad ? SAY.role : SAY.deny), p)));
  }
  hot(p) { return Object.entries(this.facts[p.id]).some(([id, f]) => f === 'baou' && this.g.by[id]?.alive); }
  claimSeer(p) { const e = Object.entries(this.facts[p.id]).find(([id, f]) => f === 'baou' && this.g.by[id]?.alive); if (e) this.talk(p, 'claim', this.g.by[e[0]], { role: 'voyante', verdict: 'baou' }); }
  day() {
    const g = this.g, S = g.speed; this.queue = [];
    for (const p of this.bots) this.route[p.id] = { pts: [circleSpot(g.L, p.house, rnd(5, 8))], speed: 2 };
    for (const p of this.bots) {
      if (p.role === 'voyante' && this.hot(p) && chance(0.8)) this.at(rnd(10, 30) * S, () => p.alive && this.claimSeer(p));
      const clue = p.clues.find(c => !c.shared); if (clue && chance(0.75)) this.at(rnd(8, 40) * S, () => { if (p.alive && g.phase === 'day') g.act(p.id, { a: 'share', i: p.clues.indexOf(clue) }); });
      if (chance(0.3) && g.scales.length) this.at(rnd(16, 45) * S, () => { const s = pick(g.scales); if (s && p.alive && g.phase === 'day') this.go(p, { x: s.x, z: s.z }, () => g.act(p.id, { a: 'scale', id: s.id }), 2.4); });
    }
    for (let t = 2; t < 82; t += rnd(3.6, 6.4)) this.at(t * S, () => { if (g.phase === 'day') this.chatter(t); });
  }
  chatter(t) {
    const g = this.g, b = this.bots; if (!b.length) return; const p = pick(b);
    if (t < 6 && !(this.deadly && this.deadly.n === g.n) && chance(0.5)) return this.say(p, pick(g.n > 1 ? SAY.quiet : SAY.idle));
    if (chance(0.14)) return this.say(p, pick(SAY.idle));
    const c = g.alive.filter(q => q !== p), wolf = g.isWolf(p);
    if (chance(0.17)) { const T = wolf && chance(0.3) ? c.find(q => g.isWolf(q)) : c.slice().sort((x, y) => this.S(p.id, x.id) - this.S(p.id, y.id))[0]; if (T) return this.talk(p, 'trust', T); }
    if (chance(0.12)) return this.talk(p, 'ask', pick(c));
    const T = this.choice(p, 0.14); if (!T) return; let text;
    const ck = this.facts[p.id].__clue; if (ck?.includes(T.id)) text = pick(SAY.accuseWhy.clue); else if (this.deadly?.cause === 'vote' && !this.deadly.wolf && T.votes.at(-1) === this.deadly.p.id) text = pick(SAY.accuseWhy.vote); else if (Object.keys(this.said).some(k => k.endsWith('>' + T.id) && this.said[k] === 'accuse') && chance(0.5)) text = pick(SAY.accuseWhy.follow);
    this.talk(p, 'accuse', T, text ? { text: fill(text, T) } : {});
  }
  choice(p, noise) {
    const g = this.g, c = g.alive.filter(q => q !== p && q.id !== p.lover); if (!c.length) return null; const wolf = g.isWolf(p), tl = g.phase === 'vote' ? g.tally(false) : {};
    const pub = q => { const o = g.alive.filter(b => b !== q); return o.reduce((s, b) => s + this.S(b.id, q.id), 0) / o.length; };
    const sc = q => (wolf ? pub(q) * 1.5 - (g.isWolf(q) ? 0.35 : 0) : this.S(p.id, q.id)) + (tl[q.id] || 0) * 0.045 + rnd(0, noise);
    return c.map(q => [sc(q), q]).sort((a, b) => b[0] - a[0])[0][1];
  }
  vote(only) {
    const g = this.g, S = g.speed; if (!only) { this.queue = []; for (const p of this.bots) this.go(p, circleSpot(g.L, p.house), null, 3); }
    for (const p of only ? [only] : this.bots) this.at(rnd(3, 20) * S, () => {
      if (!p.alive || g.phase !== 'vote') return; let T = this.choice(p, 0.12);
      if (p.role === 'ange' && g.n === 1 && chance(0.5)) T = pick(g.alive.filter(q => q !== p)); if (T) g.act(p.id, { a: 'vote', target: T.id });
    }, true);
  }
  election() {
    const g = this.g, S = g.speed; this.queue = [];
    for (const p of this.bots) this.at(rnd(3, 18) * S, () => {
      if (!p.alive || g.phase !== 'election') return; const c = g.alive.map(q => [(q === p ? 0.25 : 0) + (1 - this.S(p.id, q.id)) + rnd(0, 0.5), q]).sort((a, b) => b[0] - a[0]); g.act(p.id, { a: 'vote', target: c[0][1].id });
    }, true);
    const c = pick(this.bots); if (c) this.at(2, () => this.say(c, pick(['Votez pour moi, je tiens bien la barre !', 'Il nous faut un capitaine solide.', 'Je connais ces eaux mieux que personne.'])));
  }
}
const g_ok = g => g.phase === 'night' && g.sub === 'A';
