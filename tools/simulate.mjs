// Simule des parties complètes pour vérifier les règles : node tools/simulate.mjs [parties]
import { Game } from '../js/engine.js';
import { ROLES, SPECIALS, NAMES, LOOKS } from '../js/roles.js';
const N = +process.argv[2] || 600, wins = {}, seen = {}, evs = {}; let nights = 0, time = 0, beacons = 0;
for (let k = 0; k < N; k++) {
  const n = 6 + k % 7, force = k % 3 ? null : Object.keys(ROLES)[(k / 3 | 0) % Object.keys(ROLES).length], humans = k % 2;
  const g = new Game({ players: NAMES.slice(0, n).map((name, i) => ({ id: 'p' + i, name, human: i === 0 && !!humans, look: LOOKS[i] })), force, emit: (pid, e) => { evs[e.t] = (evs[e.t] || 0) + 1; if (pid && !g.by[pid]) throw Error('pid inconnu'); JSON.stringify(e); } });
  if (force && humans && g.players[0].role !== force) throw Error('rôle forcé raté : ' + force);
  g.start(); let t = 0, last = '';
  while (g.phase !== 'end') {
    g.tick(0.25); t += 0.25; if (t > 20000) throw Error(`bloquée : ${g.phase} nuit ${g.n}`);
    for (const p of g.players) if (!Number.isFinite(p.pos.x)) throw Error('position invalide');
    if (g.phase + g.n + g.sub !== last) { last = g.phase + g.n + g.sub; for (const p of g.players) { const v = g.viewFor(p.id); JSON.stringify(v); g.posFor(p.id);
      if ((p.alive || p.blind) && g.phase !== 'end' && !g.isWolf(p)) for (const q of v.players) if (q.alive && q.id !== p.id && q.role && !p.known[q.id] && !q.noVote) throw Error('fuite de rôle'); } }
    if (humans && Math.random() < 0.05) { const p = g.players[0], q = g.players[Math.random() * n | 0], r = g.players[Math.random() * n | 0]; const a = ['mark', 'see', 'protect', 'cupid', 'thief', 'comedy', 'enchant', 'heal', 'poison', 'infect', 'white', 'task', 'accuse', 'ask', 'claim', 'vote', 'decide', 'buy', 'search', 'haunt', 'orb'][Math.random() * 21 | 0]; g.act('p0', { a, target: q.id, target2: r.id, i: Math.random() * 3 | 0, s: p.tasks[0], role: 'voyante', item: 'verrou' }); }
  }
  time += t; nights += g.n; wins[g.winner.camp] = (wins[g.winner.camp] || 0) + 1; for (const p of g.players) { const s = seen[p.start] ||= [0, 0]; s[0]++; if (g.winner.ids.includes(p.id)) s[1]++; }
}
console.log('victoires', wins, 'nuits', (nights / N).toFixed(1), 'minutes', (time / N / 60).toFixed(1));
console.log('% victoire par rôle', Object.fromEntries(Object.entries(seen).map(([r, s]) => [r, Math.round(s[1] / s[0] * 100) + '%/' + s[0]])));
console.log('événements', evs);
