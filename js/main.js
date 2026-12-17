// Client : menus, commandes, interface et liaison avec le moteur (local ou distant).
import { Game } from './engine.js';
import { ROLES, SPECIALS, ITEMS, TASKS, NIGHT_EVENTS, NAMES, LOOKS, roleOf } from './roles.js';
import { World } from './scene.js';
import { Cards } from './cards3d.js';
import { HOUSE, STATIONS, makeLayout, collide, houseAt, toWorld, toLocal } from './world.js';
import { playTask, inGame, abort } from './minigames.js';
import * as snd from './audio.js';
import * as net from './net.js';

const $ = s => document.querySelector(s), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), img = r => `assets/cards/${r}.webp`, play = snd.play;
const el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstChild; };
const touch = matchMedia('(pointer:coarse)').matches && navigator.maxTouchPoints > 0; document.body.classList.toggle('touch', touch);
const WOLF = ['baou', 'baou2', 'infect', 'blanc'], art = r => roleOf(r).name;
const cfg = { name: '', n: 8, speed: 1, force: null, pool: [...SPECIALS], ...JSON.parse(localStorage.getItem('bg-cfg') || '{}') };
const save = () => localStorage.setItem('bg-cfg', JSON.stringify(cfg));

let world, cards, view = null, players = [], meId = null, L = null, faces = {}, send = () => {}, stop = () => {}, sess = null;
const me = { x: 0, z: 0, y: 1.62, yaw: 0, pitch: 0, vy: 0, jy: 0, bob: 0, ph: 0 }, keys = {}, joy = { x: 0, y: 0 };
let revealDone = null, orbs = [], lastPos = 0, lastHeart = 0, cancelChoose = null, notes = [], focusT = null, introSeen = localStorage.getItem('bg-help') === '1';
const P = id => players.find(p => p.id === id) || { name: '?', look: LOOKS[0] }, VP = id => view?.players.find(p => p.id === id), nm = id => esc(P(id).name);
const alive = () => view.players.filter(p => p.alive), meV = () => view.me;

// ================= SESSIONS =================
function runHost(humans, deliver) { // humans: [{id,name}]
  const names = NAMES.filter(n => !humans.some(h => h.name.toLowerCase() === n.toLowerCase())).sort(() => Math.random() - 0.5), n = Math.max(cfg.n, humans.length), looks = [...LOOKS].sort(() => Math.random() - 0.5);
  const list = []; for (let i = 0; i < n; i++) list.push(humans[i] ? { ...humans[i], human: true, look: looks[i] } : { id: 'b' + i, name: names[i], human: false, look: looks[i] });
  list.sort(() => Math.random() - 0.5); const g = new Game({ players: list, pool: cfg.pool, force: humans.length === 1 ? cfg.force : null, speed: cfg.speed, emit: (pid, e) => { if (e.t === 'phase') { for (const p of g.players) if (p.human) deliver(p.id, { t: 'view', v: g.viewFor(p.id) }); return; } for (const p of g.players) if (p.human && (pid === null || pid === p.id)) deliver(p.id, { t: 'ev', e }); } });
  for (const p of g.players) if (p.human) deliver(p.id, { t: 'init', me: p.id, players: g.players.map(q => ({ id: q.id, name: q.name, look: q.look, house: q.house, human: q.human })) });
  g.start(); let last = performance.now(), vt = 0, pt = 0;
  const iv = setInterval(() => {
    const now = performance.now(); let dt = Math.min(3, (now - last) / 1000) * (window.BG?.fast || 1); last = now; while (dt > 0) { const d = Math.min(0.1, dt); g.tick(d); dt -= d; }
    vt += 0.05; pt += 0.05; if (g.dirty || vt > 1) { g.dirty = false; vt = 0; for (const p of g.players) if (p.human) deliver(p.id, { t: 'view', v: g.viewFor(p.id) }); }
    if (pt > 0.09) { pt = 0; for (const p of g.players) if (p.human) deliver(p.id, { t: 'pos', l: g.posFor(p.id) }); }
  }, 50);
  return { g, stop: () => clearInterval(iv) };
}
function solo() {
  stop(); save(); sess = { mode: 'solo' }; const id = 'moi'; const h = runHost([{ id, name: cfg.name || 'Toi' }], (pid, m) => recv(structuredClone(m))); sess.g = h.g;
  send = a => h.g.act(id, a); sess.pos = p => h.g.setPos(id, ...p); stop = () => { h.stop(); stop = () => {}; };
}
async function hostRoom() {
  save(); const room = new Map([['moi', cfg.name || 'Hôte']]); let run = null, N;
  const names = () => [...room.values()], upd = () => { N?.all({ t: 'lobby', names: names(), n: cfg.n }); if (!run) lobby(N.code, names(), begin); };
  const deliver = (pid, m) => pid === 'moi' ? recv(structuredClone(m)) : N.send(pid, m);
  const begin = () => { run?.stop(); run = runHost([...room].map(([id, name]) => ({ id, name })), deliver); sess.g = run.g; send = a => run.g.act('moi', a); sess.pos = p => run.g.setPos('moi', ...p); };
  N = await net.host({ join: (id, name) => { if (run || room.size >= 12) return false; room.set(id, name); return true; }, ready: upd, act: (id, a) => run?.g.act(id, a), pos: (id, p) => run?.g.setPos(id, ...p.slice(0, 4)), leave: id => { room.delete(id); if (run) run.g.dropHuman(id); else upd(); } });
  sess = { mode: 'host', again: () => { run?.stop(); run = null; N.all({ t: 'back' }); upd(); } }; stop = () => { run?.stop(); N.close(); stop = () => {}; }; upd();
}
async function joinRoom(code) {
  save(); let left = false; const c = await net.join(code, cfg.name || 'Marin', m => { if (m.t === 'lobby') lobby(code.toUpperCase(), m.names, null); else if (m.t === 'back') { leaveGame(); } else if (m.t === 'refus') { left = true; leaveGame(); home('Cette partie a déjà commencé ou le salon est plein.'); } else recv(m); }, () => { if (!left) { leaveGame(); home('La liaison avec l\'hôte est coupée.'); } });
  sess = { mode: 'client', pos: p => c.send({ t: 'pos', p }) }; send = a => c.send({ t: 'act', a }); stop = () => { left = true; c.close(); stop = () => {}; };
}
function leaveGame() { cancelChoose?.(null); view = null; players = []; document.body.classList.remove('cine'); $('#hud').hidden = true; $('#labels').innerHTML = ''; labels.clear(); $('#caption').innerHTML = ''; $('#cardui').innerHTML = ''; closeDialog(); abort(); cards.clear(); revealDone?.(); revealDone = null; world.mode = 'orbit'; world.dayT = 0; world.storm = world.mist = 0; unlockPointer(); $('#vig').className = ''; }

// ================= RÉCEPTION =================
function recv(m) { if (m.t === 'init') init(m); else if (m.t === 'view') onView(m.v); else if (m.t === 'pos') { if (players.length) world.setActors(m.l); } else if (m.t === 'ev') (EV[m.e.t] || (() => {}))(m.e); }
function init(m) {
  cancelChoose?.(null); cards.clear(); revealDone?.(); revealDone = null; closeDialog(); abort(); view = null; notes = []; orbs = []; players = m.players; meId = m.me; L = makeLayout(players.length); world.build(L, players); world.meId = meId; if (!players.every(p => faces[p.id + p.look.c + p.look.hat])) { const f = world.portraits(players); faces = {}; for (const p of players) { faces[p.id] = f[p.id]; faces[p.id + p.look.c + p.look.hat] = 1; } }
  $('#screen').innerHTML = ''; $('#screen').className = ''; $('#hud').hidden = false; $('#log').innerHTML = ''; $('#labels').innerHTML = ''; labels.clear(); cards.menu(false); world.mode = 'fps'; world.dayT = 0; world.day = 0;
}
function onView(v) {
  const old = view; view = v; sess.sync = performance.now(); if (!old || old.phase !== v.phase || old.sub !== v.sub || old.n !== v.n) onPhase(old, v); if (!old || old.me.role !== v.me.role) world.setRelic(v.me.house, v.me.role);
  if (old?.me.alive && !v.me.alive) { me.y = 4; toast('Tu es un fantôme : vole partout, tu vois tout. La nuit, attrape les âmes et hante les maisons.', '', true); spawnOrbs(); }
  world.setScales(v.scales); ui();
}
function onPhase(old, v) {
  const ph = v.phase, n1 = ph === 'night'; document.body.classList.toggle('cine', ['dawn', 'execution', 'reveal'].includes(ph)); if (!(n1 && v.sub === 'B')) { abort(); } if (!v.decision) closeDialog(); cancelChoose?.(null);
  world.dayT = ['dawn', 'day', 'election', 'vote', 'execution'].includes(ph) ? 1 : 0; world.storm = n1 && v.event === 'orage' ? 1 : 0; world.mist = n1 && v.event === 'brume' ? 1 : 0; snd.ambience({ night: n1, storm: world.storm, fire: n1 });
  if (ph === 'reveal') { world.mode = 'fps'; startReveal(); } else if (revealDone) { revealDone(); revealDone = null; }
  if (n1) { world.mode = 'fps'; if (v.sub === 'A') { world.clearExtras(); caption(`Nuit ${v.n}`, `${NIGHT_EVENTS[v.event].name}. ${NIGHT_EVENTS[v.event].desc}`, 4.5); play('bell'); spawnOrbs(); if (!introSeen) setTimeout(help, 1200); } else { play('midnight'); const w = { sorciere: 'Sorcière, ton chaudron s\'éveille.', infect: v.me.canInfect ? 'Tu peux infecter la victime.' : '', blanc: v.n % 2 === 0 ? 'Choisis une proie rien qu\'à toi.' : '' }[v.me.power]; caption('Minuit', w || 'Les Baous ont choisi. L\'aube approche.', 3.5); } }
  if (ph === 'dawn') world.mode = 'dawn'; if (ph === 'election') { world.mode = 'fps'; caption('Élisez un Capitaine', 'Sa voix comptera double lors des votes.', 4); } if (ph === 'day') { world.mode = 'fps'; caption('Place au débat', 'Parle aux villageois, cherche des indices, accuse.', 3.5); } if (ph === 'vote') { world.mode = 'fps'; caption('Le vote', 'Qui marchera sur la planche ?', 3); play('bell'); } if (ph === 'execution' && world.mode !== 'pier') world.mode = 'dawn'; if (ph === 'end') { world.mode = 'orbit'; unlockPointer(); document.body.classList.add('cine'); }
}
async function startReveal() {
  const r = meV().role, R = roleOf(r), box = $('#cardui'); unlockPointer(); const until = new Promise(f => { revealDone = f; });
  await cards.seq(() => cards.reveal(r, { until, ask: () => { if (view?.phase === 'reveal') box.innerHTML = '<div class="plaque">Touche ta carte</div>'; }, flip: () => { box.innerHTML = ''; }, done: () => { if (view?.phase !== 'reveal') return; box.innerHTML = `<p><b>${esc(R.goal)}</b><br>${esc(R.how)}</p><button class="btn">Entrer dans ma maison</button>`; box.querySelector('button').onclick = () => { send({ a: 'ready' }); revealDone?.(); revealDone = null; box.innerHTML = '<div class="plaque">On attend les autres…</div>'; }; } }));
  box.innerHTML = '';
}
const CAUSE = { baou: 'Dévoré par les Baous Garous.', blanc: 'Emporté par le Baou Garou Blanc.', poison: 'Empoisonné par la Sorcière.', vote: 'Jeté à la mer par le village.', tir: 'Transpercé par le harpon du Chasseur.', chagrin: 'Mort de chagrin.' };
const EV = {
  tp(e) { me.x = e.x; me.z = e.z; me.yaw = e.ry + Math.PI; me.pitch = 0; },
  toast(e) { toast(e.text, e.icon); },
  alert(e) { toast(e.text, '', true); play('crack'); $('#vig').classList.add('danger'); setTimeout(() => $('#vig').classList.remove('danger'), 3000); },
  dawn(e) { play('bell'); caption('L\'aube se lève', e.count ? (e.count > 1 ? `${e.count} habitants manquent à l'appel…` : 'Un habitant manque à l\'appel…') : 'Tout le monde est vivant ! Les Baous rentrent bredouilles.', 4); if (!e.count) play('chime'); },
  death(e) { cards.show(e.role, { hold: 3, sound: 'flip', onflip: () => caption(`${nm(e.id)} était ${art(e.role)}`, CAUSE[e.cause] + (e.infected ? ' Il avait été infecté.' : '') + (e.id === meId ? ' C\'était toi.' : ''), 6) }); sys(`${nm(e.id)} est mort : ${art(e.role)}.`); },
  beacon(e) { world.beaconFx(e.ids); play('chime'); notes.push({ n: view.n, txt: `Le phare : au moins un Baou parmi ${e.ids.map(nm).join(', ')}.` }); captionHTML(`<div class="plaque">Le phare s'allume !</div><div class="pls">${e.ids.map(i => `<div class="pl"><img src="${faces[i]}" alt="">${nm(i)}</div>`).join('')}</div><p>Au moins un Baou Garou se cache parmi ces trois-là.</p>`, 6.2); sys(`Phare : un Baou parmi ${e.ids.map(nm).join(', ')}.`); },
  bottle(e) { caption('Une bouteille à la mer', `« ${esc(e.text)} »`, 4.4); sys(`Message anonyme : « ${esc(e.text)} »`); },
  captain(e) { cards.show('capitaine', { hold: 2.4, onflip: () => caption(`${nm(e.id)} devient Capitaine`, 'Sa voix compte double.', 4.6) }); play('chime'); sys(`${nm(e.id)} est Capitaine.`); },
  idiot(e) { cards.show('idiot', { hold: 3.2, onflip: () => caption(`${nm(e.id)} est l'Idiot du Village !`, 'Épargné, mais il ne votera plus.', 6) }); sys(`${nm(e.id)} est l'Idiot du Village.`); },
  plank(e) { world.plankFx(e.id); caption(`${nm(e.id)} marche sur la planche`, e.goat ? 'Égalité des voix : le Bouc Émissaire paie pour tous.' : 'Le village a tranché.', 5); },
  novote(e) { caption(e.tie ? 'Égalité' : 'Aucun vote', 'Personne ne prend la mer aujourd\'hui.', 3.6); sys('Le village n\'élimine personne.'); },
  decision(e) { if (e.who === meId) choosePlayer({ title: e.kind === 'shoot' ? 'Ton dernier coup de harpon' : 'Choisis ton successeur', text: e.kind === 'shoot' ? 'Qui emportes-tu avec toi ?' : 'Qui portera le chapeau de Capitaine ?', list: alive().filter(p => p.id !== meId), force: true }).then(r => r && send({ a: 'decide', target: r[0] })); else caption(e.kind === 'shoot' ? `${nm(e.who)} épaule son harpon…` : `${nm(e.who)} désigne son successeur…`, '', 5); },
  shot(e) { play('shot'); caption(`${nm(e.from)} tire sur ${nm(e.id)} !`, '', 2); },
  see(e) { cards.show(e.role, { hold: 3, from: 'low', sound: 'flip', onflip: () => caption(`${nm(e.id)} : ${art(e.role)}`, WOLF.includes(e.role) ? 'Un Baou Garou ! À toi de convaincre le village.' : 'Pas un Baou Garou.', 5) }); play('chime'); notes.push({ n: view.n, txt: `Boule de cristal : ${nm(e.id)} est ${art(e.role)}.` }); },
  protect(e) { cards.show('salvateur', { hold: 1.4, from: 'low', faceUp: true, onflip: () => caption(`${nm(e.id)} est sous ta protection`, '', 3) }); },
  marked(e) { play('growl'); const h = L.houses[P(e.id).house], d = toWorld(h, HOUSE.door.x, 3.7); world.burst(d.x, 1.3, d.z, '#4ff0e0', 70, 3); world.ringFx(d.x, d.z, '#4ff0e0', 4); caption(`Porte de ${nm(e.id)} marquée`, 'Tu peux encore changer d\'avis avant minuit.', 3); },
  cupid(e) { cards.show('cupidon', { hold: 1.8, from: 'low', faceUp: true, onflip: () => caption(`${nm(e.a)} et ${nm(e.b)} s'aiment`, 'Leur sort est lié jusqu\'au bout.', 4) }); },
  lover(e) { cards.show('cupidon', { hold: 2.6, color: '#ff9ac0', onflip: () => caption(`Tu es amoureux de ${nm(e.id)}`, 'Si l\'un meurt, l\'autre aussi. Si vous êtes de camps opposés, restez les deux derniers.', 5) }); play('chime'); notes.push({ n: view?.n || 1, txt: `Cupidon t'a lié à ${nm(e.id)}.` }); },
  newrole(e) { cards.morph('voleur', e.role, { hold: 3, onflip: () => caption(`Tu deviens ${art(e.role)}`, esc(roleOf(e.role).how), 6) }); },
  comedy(e) { cards.show(e.role, { hold: 2, from: 'low', onflip: () => caption(`Cette nuit, tu joues ${art(e.role)}`, esc(roleOf(e.role).how), 4.5) }); },
  infected() { cards.morph(view.me.role, 'baou', { hold: 3, onflip: () => caption('Tu as été infecté !', 'Tu gardes ton pouvoir, mais tu gagnes désormais avec les Baous Garous.', 6) }); notes.push({ n: view.n, txt: 'Tu as été infecté : tu es un Baou Garou.' }); },
  enchanted() { cards.show('flute', { hold: 2.2, color: '#c38be8', onflip: () => caption('Une mélodie t\'envoûte', 'Le Joueur de Flûte gagne s\'il enchante tous les survivants.', 4.5) }); play('chime'); },
  enchantdone(e) { cards.show('flute', { hold: 1.4, from: 'low', faceUp: true, onflip: () => caption('La mélodie opère', `${e.ids.map(nm).join(' et ')} sous ton charme.`, 3.2) }); },
  spotted(e) { play('chime'); toast(`Tu reconnais ce Baou : c'est ${nm(e.id)} !`, '', true); notes.push({ n: view.n, txt: `Vu de tes yeux : ${nm(e.id)} est un Baou Garou.` }); },
  clue(e) { play('chime'); dialogInfo('Une écaille de Baou', `<p>Le Baou qui l'a perdue est l'un de ces trois-là :</p><div class="pls">${e.ids.map(i => `<div class="pl"><img src="${faces[i]}" alt="">${nm(i)}</div>`).join('')}</div><p>Partage-la au débat, ou garde-la pour toi.</p>`); notes.push({ n: view.n, txt: `Écaille : un Baou parmi ${e.ids.map(nm).join(', ')}.` }); },
  journal(e) { play('flip'); dialogInfo(`Le journal de ${nm(e.id)}`, `<p style="font-size:19px;color:#f5ecd7">${esc(e.text)}</p>`); notes.push({ n: view.n, txt: `Journal de ${nm(e.id)} : ${esc(e.text)}` }); },
  register(e) { const t = e.out ? `${nm(e.id)} est sorti de chez lui la nuit dernière.` : `${nm(e.id)} n'a pas quitté sa maison la nuit dernière.`; dialogInfo('Registre du port', `<p style="font-size:19px;color:#f5ecd7">${t}</p><p>Les Baous sortent toujours chasser, mais des villageois sortent aussi chercher des écailles. Demande-lui où il était.</p>`); notes.push({ n: view.n, txt: t }); },
  say(e) { const p = P(e.from), k = e.pack ? 'pack' : e.ghost ? 'ghost' : ''; log(`<b style="color:${p.look.c}">${esc(p.name)}</b> ${esc(e.text)}`, k); if (!e.ghost) { const b = label(e.from); b.bub = { text: e.text, until: performance.now() + 2600 + e.text.length * 55, shout: e.shout }; b.dirty = 1; } play('talk'); },
  vote(e) { play('vote'); if (view?.phase === 'vote' && e.id === meId) toast(`${nm(e.from)} vote contre toi.`); },
  howl(e) { const [v, p] = spat(e.x, e.z, 70); play('howl', v, p); world.ringFx(e.x, e.z, '#4ff0e0', 14); },
  noise(e) { const [v] = spat(e.x, e.z, 40); if (v > 0.1) play('crack'); },
  flare(e) { world.flareFx(e.x, e.z); play('rocket'); toast('Une fusée éclaire le village ! Regarde dehors !', '', true); },
  haunt(e) { world.hauntFx(e.house); play('chime'); toast(`Les lumières de ${esc(players.find(p => p.house === e.house).name)} vacillent… un fantôme fait signe.`); },
  end(e) { setTimeout(() => showEnd(e), 400); },
};
const spat = (x, z, R) => { const dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz), a = Math.atan2(dx, dz) - me.yaw; return [Math.max(0.12, 1 - d / R), Math.max(-0.9, Math.min(0.9, -Math.sin(a) * -1))]; };
const CAMP = { village: ['Le village a gagné', 'Plus aucun Baou ne rôde sur le port.'], baou: ['Les Baous Garous ont gagné', 'La mer a repris le village.'], blanc: ['Le Baou Blanc a gagné', 'Seul sur son rocher, il contemple son œuvre.'], flute: ['Le Joueur de Flûte a gagné', 'Tout le port danse à sa mélodie.'], ange: ['L\'Ange a gagné', 'Vous l\'avez libéré dès le premier vote.'], amoureux: ['Les Amoureux ont gagné', 'Seuls au monde, face à la mer.'], personne: ['Personne n\'a gagné', 'Il ne reste que le bruit des vagues.'] };
async function showEnd(e) {
  if (!view) return; const win = e.ids.includes(meId), [t, s] = CAMP[e.camp]; play(win ? 'win' : 'lose'); $('#caption').innerHTML = ''; const ids = e.ids.map(i => VP(i)?.role || 'villageois'); if (ids.length) await cards.fan(ids.slice(0, 12)); if (view?.phase !== 'end') return;
  const sc = $('#screen'); sc.className = 'end'; sc.innerHTML = ''; const b = el(`<div class="panel"><h2>${t}</h2><p style="margin:6px auto">${win ? '<b style="color:#ffcf6b">Victoire !</b> ' : 'Défaite. '}${s}</p><div class="row" style="justify-content:center">${sess.mode !== 'client' ? '<button class="btn" data-a>Rejouer</button>' : '<span>L\'hôte peut relancer une partie.</span>'}<button class="btn alt" data-q>Menu</button></div><div class="endc">${view.players.map(p => `<div class="${p.alive ? '' : 'dead'} ${e.ids.includes(p.id) ? 'win' : ''}"><img src="${img(p.role)}" alt="${esc(art(p.role))}">${nm(p.id)}${p.infected ? '<br>infecté' : ''}</div>`).join('')}</div></div>`);
  b.querySelector('[data-q]').onclick = () => { stop(); leaveGame(); home(); }; const a = b.querySelector('[data-a]'); if (a) a.onclick = () => { if (sess.mode === 'solo') solo(); else { leaveGame(); sess.again(); } }; sc.append(b);
}

// ================= ACTIONS =================
/** Pouvoir disponible maintenant, ou null. */
function power() {
  if (!view || view.phase !== 'night' || !meV().alive) return null; const m = meV(), A = view.sub === 'A', o = alive().filter(p => p.id !== meId), V = view.victim && P(view.victim);
  if (A) {
    if (m.role === 'voleur' && m.center) return { label: 'Voler une carte', fn: async () => { $('#cardui').innerHTML = '<div class="plaque">Choisis une carte, ou garde la tienne</div><br><br><button class="btn alt">Garder ma carte</button>'; const c = new Promise(r => { cancelChoose = r; }); $('#cardui button').onclick = () => cancelChoose(null); unlockPointer(); const i = await cards.choose(m.center, c); $('#cardui').innerHTML = ''; send({ a: 'thief', i }); } };
    if (m.role === 'comedien' && !m.temp && m.comedy) return { label: 'Piocher un masque', fn: async () => { $('#cardui').innerHTML = '<div class="plaque">Pioche ton rôle de la nuit</div>'; unlockPointer(); const c = new Promise(r => { cancelChoose = r; }), i = await cards.choose(Array(m.comedy).fill('dos'), c); $('#cardui').innerHTML = ''; if (i >= 0) send({ a: 'comedy', i }); } };
    if (m.role === 'cupidon' && view.n === 1 && !m.used.cupid) return { label: 'Lier deux amoureux', fn: () => choosePlayer({ title: 'Deux cœurs à lier', text: 'Tu peux te choisir.', list: alive(), count: 2 }).then(r => r && send({ a: 'cupid', target: r[0], target2: r[1] })) };
    if (m.power === 'voyante' && !m.used.see) return { label: 'Lire la boule de cristal', fn: () => choosePlayer({ title: 'Quelle carte dévoiler ?', list: o }).then(r => r && send({ a: 'see', target: r[0] })) };
    if (m.power === 'salvateur' && !m.used.protect) return { label: 'Lever le bouclier', fn: () => choosePlayer({ title: 'Qui protéger cette nuit ?', text: m.lastProt ? `Pas ${P(m.lastProt).name} deux nuits de suite.` : 'Tu peux te protéger toi-même.', list: alive().filter(p => p.id !== m.lastProt) }).then(r => r && send({ a: 'protect', target: r[0] })) };
    if (m.power === 'flute' && !m.used.enchant) { const l = o.filter(p => !p.ench); return l.length ? { label: 'Jouer de la flûte', fn: () => choosePlayer({ title: 'Qui enchanter ?', text: 'Deux joueurs chaque nuit.', list: l, count: Math.min(2, l.length) }).then(r => r && send({ a: 'enchant', target: r[0], target2: r[1] })) } : null; }
  } else {
    if (m.power === 'sorciere' && (m.potLife || m.potDeath)) return { label: 'Ouvrir le chaudron', fn: witch };
    if (m.power === 'infect' && m.canInfect && V) return { label: `Infecter ${V.name}`, fn: async () => { if (await confirmBox(`Infecter ${nm(view.victim)} ?`, 'Au lieu de mourir, la victime rejoint la meute. Une seule fois par partie.', 'Infecter')) send({ a: 'infect' }); } };
    if (m.power === 'blanc' && view.n % 2 === 0 && !m.used.white) return { label: 'Chasser en solitaire', fn: () => choosePlayer({ title: 'Ta proie secrète', text: 'Même un Baou Garou.', list: o }).then(r => r && send({ a: 'white', target: r[0] })) };
  } return null;
}
function witch() {
  const m = meV(), V = view.victim; const d = openDialog(`<div class="panel" style="text-align:center"><h2>Le chaudron</h2>${V ? `<p style="margin:8px auto">Cette nuit, les Baous s'en prennent à <b style="color:#ffcf6b">${V === meId ? 'toi' : nm(V)}</b>.</p><div class="pls"><div class="pl"><img src="${faces[V]}" alt="">${nm(V)}</div></div>` : '<p style="margin:8px auto">Le chaudron est calme : pas de victime cette nuit.</p>'}<div class="row" style="justify-content:center"><button class="btn" data-h ${V && m.potLife ? '' : 'disabled'}>${m.potLife ? 'Verser la potion de vie' : 'Potion de vie utilisée'}</button><button class="btn danger" data-p ${m.potDeath ? '' : 'disabled'}>${m.potDeath ? 'Verser la potion de mort' : 'Potion de mort utilisée'}</button><button class="btn ghost" data-c>Ne rien faire</button></div></div>`);
  d.querySelector('[data-h]').onclick = () => { send({ a: 'heal' }); closeDialog(); cards.show('sorciere', { hold: 1.4, from: 'low', faceUp: true }); caption(`${nm(V)} vivra`, '', 3); }; d.querySelector('[data-p]').onclick = () => choosePlayer({ title: 'À qui la potion de mort ?', list: alive().filter(p => p.id !== meId) }).then(r => { if (r) { send({ a: 'poison', target: r[0] }); play('growl'); caption(`${nm(r[0])} ne verra pas l'aube`, '', 3); } }); d.querySelector('[data-c]').onclick = closeDialog;
}
function shop() {
  const m = meV(), night = view.phase === 'night', d = openDialog(`<div class="panel"><h2>Le marchand de perles</h2><p>Tu as <b style="color:#ffcf6b">${m.pearls} perles</b>. Gagne-en en travaillant la nuit et en pêchant le jour.</p><div class="shop">${Object.entries(ITEMS).map(([k, i]) => `<button data-i="${k}" ${m.pearls < i.price || (k === 'registre' && (night || view.phase === 'election' && view.n < 1)) ? 'disabled' : ''}><i>${i.icon}</i><div><b>${i.name}${m.items[k] ? ` (tu en as ${m.items[k]})` : ''}</b><span>${i.desc}</span></div><em>${i.price} perles</em></button>`).join('')}</div><button class="btn alt" data-c>Fermer</button></div>`);
  d.querySelector('[data-c]').onclick = closeDialog; d.querySelectorAll('[data-i]').forEach(b => { b.onclick = async () => { const k = b.dataset.i; if (k === 'registre') { const r = await choosePlayer({ title: 'Consulter quelle page ?', list: alive().filter(p => p.id !== meId) }); if (r) send({ a: 'buy', item: k, target: r[0] }); } else if (k === 'bouteille') { const t = await ask('Ton message anonyme', 'Lu à tous à la prochaine aube.'); if (t) { send({ a: 'buy', item: k, text: t }); play('splash'); } } else { send({ a: 'buy', item: k }); play('pearl'); toast(`${ITEMS[k].name} dans ta poche.`, ITEMS[k].icon); closeDialog(); } }; });
}
function talkTo(id) {
  const d = openDialog(`<div class="panel"><div class="row"><div class="pl" style="width:84px"><img src="${faces[id]}" alt=""></div><h2>${nm(id)}</h2></div><div class="say"><button data-k="accuse">Je t'accuse d'être un Baou !</button><button data-k="trust">Je te fais confiance.</button><button data-k="ask">Où étais-tu cette nuit ?</button><button data-k="askrole">Montre-moi ta carte.</button><button data-v="baou">« Je suis la Voyante : ${nm(id)} est un Baou ! »</button><button data-v="safe">« Je suis la Voyante : ${nm(id)} est innocent. »</button></div><p>Tu peux bluffer : rien ne t'oblige à dire la vérité.</p><button class="btn alt" data-c>Fermer</button></div>`);
  d.querySelector('[data-c]').onclick = closeDialog; d.querySelectorAll('[data-k]').forEach(b => { b.onclick = () => { send({ a: b.dataset.k, target: id }); closeDialog(); }; }); d.querySelectorAll('[data-v]').forEach(b => { b.onclick = () => { send({ a: 'claim', role: 'voyante', verdict: b.dataset.v, target: id }); closeDialog(); }; });
}
function speak() {
  const m = meV(), cl = m.clues.map((c, i) => [c, i]).filter(([c]) => !c.shared), d = openDialog(`<div class="panel"><h2>Prendre la parole</h2>${cl.length ? `<h3 style="margin-top:14px">Partager un indice</h3><div class="say">${cl.map(([c, i]) => `<button data-s="${i}">Écaille de la nuit ${c.n} : ${c.ids.map(nm).join(', ')}</button>`).join('')}</div>` : ''}<h3 style="margin-top:14px">Annoncer un rôle</h3><p>Le vrai ou un faux.</p><div class="deck single">${Object.keys(ROLES).filter(r => !WOLF.includes(r)).map(r => `<button data-r="${r}" title="${esc(ROLES[r].name)}"><img src="${img(r)}" alt="${esc(ROLES[r].name)}"></button>`).join('')}</div><br><div class="row"><button class="btn" data-w>Écrire un message</button><button class="btn alt" data-c>Fermer</button></div></div>`);
  d.querySelector('[data-c]').onclick = closeDialog; d.querySelector('[data-w]').onclick = () => { closeDialog(); openChat(); }; d.querySelectorAll('[data-s]').forEach(b => { b.onclick = () => { send({ a: 'share', i: +b.dataset.s }); closeDialog(); }; }); d.querySelectorAll('[data-r]').forEach(b => { b.onclick = () => { send({ a: 'claim', role: b.dataset.r }); closeDialog(); }; });
}
function carnet() {
  const t = r => r ? art(r) : ''; const d = openDialog(`<div class="panel"><h2>Carnet de bord</h2><div class="pls" style="justify-content:flex-start">${view.players.map(p => `<div class="pl" style="${p.alive ? '' : 'opacity:.5'}"><img src="${faces[p.id]}" alt="">${nm(p.id)}${view.captain === p.id ? '<small style="color:#ffcf6b">Capitaine</small>' : ''}<small class="${p.wolf ? 'w' : ''}">${p.alive ? (p.role ? t(p.role) : p.wolf ? 'Baou' : '') : 'Mort · ' + t(p.role)}</small>${p.ench ? '<small>Enchanté</small>' : ''}</div>`).join('')}</div><h3>Indices</h3><div class="notes"><ul>${notes.length ? notes.map(n => `<li>Nuit ${n.n} — ${n.txt}</li>`).join('') : '<li>Rien pour l\'instant. Ramasse des écailles, fouille les maisons des disparus, allume le phare.</li>'}</ul></div><button class="btn alt" data-c>Fermer</button></div>`); d.querySelector('[data-c]').onclick = closeDialog;
}
function help() {
  introSeen = true; localStorage.setItem('bg-help', '1'); const k = (a, b) => `<dt>${a}</dt><dd>${b}</dd>`;
  const d = openDialog(`<div class="panel"><h2>Comment jouer</h2><p>Des <b>Baous Garous</b>, hippocampes monstrueux, se cachent parmi les habitants. Chaque nuit, ils dévorent quelqu'un. Chaque jour, le village vote pour jeter un suspect à la mer.</p><h3>La nuit</h3><p>Promène-toi dans ta maison : chaque travail rapporte des <b>perles</b> et remplit la <b>jauge du phare</b>. Quand elle est pleine, le phare démasque trois suspects à l'aube. L'objet sur l'autel déclenche le pouvoir de ta carte. Regarde par la fenêtre, ou sors chercher des <b>écailles</b>… à tes risques. Les Baous sortent marquer une porte avant minuit et sabotent le phare.</p><h3>Le jour</h3><p>Parle aux villageois, fouille la maison des disparus, pêche au bout du ponton, achète des objets au marchand. Puis vote. Le Capitaine compte double.</p>${touch ? '<p>Pouce gauche : bouger. Glisse à droite : regarder. Touche le cartouche au centre pour agir.</p>' : `<dl class="keys">${k('ZQSD / WASD', 'Bouger')}${k('Souris', 'Regarder (clique dans le jeu pour la capturer)')}${k('E', 'Agir, parler, voter')}${k('R', 'Utiliser ton pouvoir')}${k('F', 'Fusée, hurlement du Baou')}${k('T / Entrée', 'Prendre la parole / écrire')}${k('C', 'Regarder ta carte')}${k('Tab', 'Carnet de bord')}${k('N', 'Passer à la suite')}</dl>`}<button class="btn" data-c>C'est parti</button></div>`); d.querySelector('[data-c]').onclick = closeDialog;
}

// ================= BOÎTES =================
let dlgEnd = null; const dialogOpen = () => !$('#dialog').hidden;
function openDialog(h) { const old = dlgEnd; dlgEnd = null; old?.(null); unlockPointer(); const d = $('#dialog'); d.innerHTML = h; d.hidden = false; play('click'); return d; }
function closeDialog() { $('#dialog').hidden = true; $('#dialog').innerHTML = ''; const f = dlgEnd; dlgEnd = null; f?.(null); }
function choosePlayer({ title, text = '', list, count = 1, force = false }) {
  const d = openDialog(`<div class="panel" style="text-align:center"><h2>${title}</h2><p style="margin:6px auto">${esc(text)}</p><div class="pls">${list.map(p => `<button class="pl" data-p="${p.id}"><img src="${faces[p.id]}" alt="">${nm(p.id)}${p.id === meId ? '<small>toi</small>' : p.role ? `<small class="${p.wolf ? 'w' : ''}">${esc(art(p.role).replace(/^(Le |La |L')/, ''))}</small>` : ''}</button>`).join('')}</div><div class="row" style="justify-content:center">${count > 1 ? '<button class="btn" data-o disabled>Valider</button>' : ''}${force ? '' : '<button class="btn ghost" data-c>Annuler</button>'}</div></div>`), sel = [];
  return new Promise(res => { dlgEnd = res; const fin = v => { dlgEnd = null; closeDialog(); res(v); }; d.querySelectorAll('[data-p]').forEach(b => { b.onclick = () => { const id = b.dataset.p; if (count === 1) return fin([id]); const i = sel.indexOf(id); if (i >= 0) sel.splice(i, 1); else { sel.push(id); if (sel.length > count) sel.shift(); } d.querySelectorAll('[data-p]').forEach(q => q.classList.toggle('on', sel.includes(q.dataset.p))); d.querySelector('[data-o]').disabled = sel.length !== count; }; }); const o = d.querySelector('[data-o]'); if (o) o.onclick = () => fin([...sel]); const c = d.querySelector('[data-c]'); if (c) c.onclick = () => fin(null); });
}
function confirmBox(t, s, yes) { const d = openDialog(`<div class="panel" style="text-align:center"><h2>${t}</h2><p style="margin:8px auto 16px">${s}</p><div class="row" style="justify-content:center"><button class="btn" data-y>${yes}</button><button class="btn ghost" data-c>Annuler</button></div></div>`); return new Promise(r => { dlgEnd = r; d.querySelector('[data-y]').onclick = () => { dlgEnd = null; closeDialog(); r(true); }; d.querySelector('[data-c]').onclick = closeDialog; }); }
function ask(t, s) { const d = openDialog(`<form class="panel"><h2>${t}</h2><p>${s}</p><input class="txt" maxlength="140"><br><br><div class="row"><button class="btn">Envoyer</button><button type="button" class="btn ghost" data-c>Annuler</button></div></form>`); return new Promise(r => { dlgEnd = r; const i = d.querySelector('input'); i.focus(); d.querySelector('form').onsubmit = e => { e.preventDefault(); const v = i.value; dlgEnd = null; closeDialog(); r(v); }; d.querySelector('[data-c]').onclick = closeDialog; }); }
function dialogInfo(t, h) { const d = openDialog(`<div class="panel" style="text-align:center"><h2>${t}</h2>${h}<button class="btn" data-c>Continuer</button></div>`); d.querySelector('[data-c]').onclick = closeDialog; }
let capT; function captionHTML(h, dur) { const c = $('#caption'); c.innerHTML = `<div>${h}</div>`; clearTimeout(capT); capT = setTimeout(() => { c.innerHTML = ''; }, dur * 1000); }
const caption = (t, s, dur = 4) => captionHTML(`<div class="plaque">${t}</div>${s ? `<br><p>${s}</p>` : ''}`, dur);
function toast(t, icon = '', hot) { const p = el(`<p class="${hot ? 'hot' : ''}">${icon ? icon + ' ' : ''}${esc(t).replace(/&amp;#/g, '&#')}</p>`); $('#toasts').append(p); while ($('#toasts').children.length > 3) $('#toasts').firstChild.remove(); setTimeout(() => p.remove(), hot ? 6500 : 4500); }
function log(h, k = '') { const l = $('#log'); l.append(el(`<p class="${k}">${h}</p>`)); while (l.children.length > 9) l.firstChild.remove(); }
const sys = h => log(h, 'sys');
function openChat() { $('#chat').hidden = false; unlockPointer(); $('#chat input').focus(); }

// ================= INTERFACE EN JEU =================
const PH = { reveal: 'Découvre ta carte', dawn: 'L\'aube', election: 'Élection du Capitaine', day: 'Le débat', vote: 'Le vote', execution: 'Le verdict', end: 'Fin de partie' };
function ui() {
  if (!view) return; const m = meV(), v = view, R = roleOf(m.role), night = v.phase === 'night';
  $('#phase b').textContent = night ? `Nuit ${v.n} — ${v.sub === 'A' ? 'avant minuit' : 'après minuit'}` : PH[v.phase]; $('#phase span').textContent = night ? NIGHT_EVENTS[v.event].name : v.phase === 'day' ? `Jour ${v.n}, ${alive().length} habitants en vie` : '';
  $('#mycard img').src !== new URL(img(m.role), location).href && ($('#mycard img').src = img(m.role)); $('#mycard b').textContent = m.alive ? R.name : 'Fantôme'; $('#mycard span').textContent = m.infected ? 'Infecté : tu gagnes avec les Baous.' : m.role === 'ange' && v.n > 1 ? ROLES.villageois.goal : m.lover ? `${R.goal} Amoureux de ${P(m.lover).name}.` : R.goal;
  const L1 = [], pw = power(); const add = (t, c = '') => L1.push(`<li class="${c}">${t}</li>`);
  if (night && m.alive) {
    if (pw) add(`${esc(pw.label)} (autel ou R)`, 'hot'); if (m.wolf && v.sub === 'A') { const mk = v.marks?.[meId]; add(mk ? `Porte de ${nm(mk)} marquée` : 'Sors marquer la porte d\'une victime', mk ? '' : 'hot'); for (const [w, t] of Object.entries(v.marks || {})) if (w !== meId) add(`${nm(w)} vise ${nm(t)}`); }
    if (v.sub === 'B' && m.wolf && v.victim) add(`Victime : ${nm(v.victim)}`); if (m.power === 'petitefille') add('Épie les Baous depuis la fenêtre', 'hot'); for (const t of m.tasks) add(TASKS[t] + (m.wolf ? ' (sabote le phare)' : ''), m.done[t] ? 'done' : ''); if (v.scales.length && !m.wolf && v.n > 0) add('Des écailles brillent dehors'); add(v.ready.includes(meId) ? 'Tu dors. Relève-toi au lit.' : 'Au lit pour passer la nuit');
  } else if (night) { add(`Attrape les âmes : ${m.orbs}/8`, m.orbs < 8 ? 'hot' : 'done'); add('Hante une maison pour faire signe', m.used.haunt ? 'done' : ''); }
  else if (v.phase === 'day' && m.alive) { add('Parle aux villageois', 'hot'); if (m.clues.some(c => !c.shared)) add('Partage ton indice (T)', 'hot'); if (v.scales.length) add(`${v.scales.length} écaille${v.scales.length > 1 ? 's' : ''} à ramasser`); for (const p of v.players) if (!p.alive && !m.read[p.id]) { add(`Fouille la maison de ${nm(p.id)}`); break; } if (m.fish < 4) add(`Pêche au ponton : ${m.fish}/4`); if (m.pearls >= 2) add('Dépense tes perles chez le marchand'); }
  else if (['vote', 'election'].includes(v.phase) && m.alive) add(m.noVote && v.phase === 'vote' ? 'Tu as perdu ton droit de vote' : v.votes[meId] ? `Ton vote : ${nm(v.votes[meId])}` : 'Vote !', 'hot');
  $('#todo').innerHTML = L1.slice(0, 8).join('');
  $('#res').innerHTML = `<em>${m.pearls}</em> perles${Object.entries(m.items).filter(([, n]) => n).map(([k, n]) => `<br>${ITEMS[k].icon} ${ITEMS[k].name}${n > 1 ? ' ×' + n : ''}`).join('')}`; $('#gauge u').style.width = Math.min(100, v.gauge / v.target * 100) + '%'; $('#gauge span').textContent = v.gauge >= v.target ? 'Le phare s\'allumera à l\'aube' : `Phare ${Math.floor(v.gauge)}/${v.target}`;
  // vote
  const vb = $('#votebar'), on = ['vote', 'election'].includes(v.phase); vb.hidden = !on; if (on) { const cnt = v.phase === 'vote' ? v.tally : Object.values(v.votes).reduce((a, t) => (a[t] = (a[t] || 0) + 1, a), {}), can = m.alive && !(v.phase === 'vote' && m.noVote), key = JSON.stringify([cnt, v.votes[meId], can, v.phase]); if (vb.dataset.k !== key) { vb.dataset.k = key; vb.innerHTML = alive().map(p => `<button class="pl ${v.votes[meId] === p.id ? 'on' : ''}" data-p="${p.id}" ${can && (v.phase === 'election' || p.id !== meId) ? '' : 'disabled'}><img src="${faces[p.id]}" alt="">${p.id === meId ? 'Toi' : nm(p.id)}${cnt[p.id] ? `<span class="n">${cnt[p.id]}</span>` : ''}</button>`).join(''); vb.querySelectorAll('[data-p]').forEach(b => { b.onclick = () => send({ a: 'vote', target: b.dataset.p }); }); } }
  // boutons d'action
  const A = []; if (pw) A.push(['pow', pw.label, 'R', 1]); if (night && m.alive && m.items.fusee) A.push(['f', 'Tirer la fusée', 'F']); if (night && m.alive && m.wolf) A.push(['f', 'Hurler', 'F']); if (['day', 'vote', 'election'].includes(v.phase) && m.alive) A.push(['speak', 'Prendre la parole', 'T', m.clues.some(c => !c.shared)]); if (night && m.wolf || !m.alive || touch) A.push(['chat', 'Écrire', 'Entrée']);
  if (v.phase === 'day' || (!m.alive && night)) A.push(['skip', v.ready.includes(meId) ? 'En attente des autres…' : v.phase === 'day' ? 'Passer au vote' : 'Accélérer la nuit', 'N']); const key = JSON.stringify(A), ac = $('#acts'); if (ac.dataset.k !== key) { ac.dataset.k = key; ac.innerHTML = A.map(([k, t, b, h]) => `<button data-do="${k}" class="${h ? 'hot' : ''}">${esc(t)}<span class="kb"> (${b})</span></button>`).join(''); }
}
const DO = {
  notes: carnet, help, mute() { snd.setMuted(!snd.isMuted()); $('[data-do=mute]').style.opacity = snd.isMuted() ? 0.5 : 1; }, pow() { const p = power(); if (p && !cards.pick) p.fn(); }, speak, chat: openChat, skip() { send({ a: view.ready.includes(meId) ? 'unready' : 'ready' }); },
  f() { const m = meV(); if (view.phase !== 'night' || !m.alive) return; if (houseAt(L, me.x, me.z) >= 0) return toast('Il faut être dehors.'); if (m.items.fusee) send({ a: 'flare' }); else if (m.wolf) send({ a: 'howl' }); },
};
document.addEventListener('click', e => { const b = e.target.closest?.('[data-do]'); if (b) { b.blur(); DO[b.dataset.do]?.(); } });
$('#mycard').onclick = () => toggleCard(); const toggleCard = () => { if (view && view.phase !== 'reveal' && view.phase !== 'end') cards.inspect(meV().role, !cards.insp); };

// ---------- étiquettes et bulles ----------
const labels = new Map(); function label(id) { let l = labels.get(id); if (!l) { const e = el('<div class="lab"><div></div></div>'); $('#labels').append(e); l = { e, in: e.firstChild, txt: '' }; labels.set(id, l); } return l; }
function drawLabels() {
  const now = performance.now(), seen = new Set(), show = cards.dim < 0.25 &&  !['pier'].includes(world.mode) && !['end', 'reveal'].includes(view.phase); const put = (id, a, h, name, cls) => {
    const l = label(id); seen.add(id); if (l.bub && l.bub.until < now) { l.bub = null; l.dirty = 1; } const d = Math.hypot(a.x - world.cam.position.x, a.z - world.cam.position.z), q = show && d < (l.bub ? 60 : 26) && world.project(a.x, h, a.z); if (!q) { l.e.style.display = 'none'; return; }
    const t = `${l.bub ? `<span class="bub ${l.bub.shout ? 'shout' : ''}">${esc(l.bub.text)}</span>` : ''}<span class="${cls}">${name}</span>`; if (l.txt !== t) { l.txt = t; l.in.innerHTML = t; } l.e.style.display = ''; l.e.style.zIndex = 1000 - Math.round(d); l.e.style.transform = `translate(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px) scale(${Math.max(0.72, Math.min(1.1, 9 / d + 0.45)).toFixed(2)})`;
  };
  for (const [id, a] of Object.entries(world.actors)) if (a.G.visible) { const p = VP(id); put(id, a, (a.y || 0) + 2.35, (view.captain === id ? 'Capitaine ' : '') + nm(id), p?.wolf && p.alive ? 'wolf' : view.captain === id ? 'cap' : ''); } for (const a of Object.values(world.extra)) if (a.G.visible && a.pid) put(a.pid, a, (a.y || 0) + (a.form === 3 ? 1.6 : 3.3), nm(a.pid), 'wolf'); for (const [id, l] of labels) if (!seen.has(id)) l.e.style.display = 'none';
}

// ================= INTERACTIONS =================
function findFocus() {
  if (!view || world.mode !== 'fps' || dialogOpen() || inGame() || cards.pick) return null; const m = meV(), v = view, night = v.phase === 'night', fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw), c = []; const add = (x, z, r, label, fn, o = {}) => { const dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz); if (d > r) return; const dot = d < 0.5 ? 1 : (dx * fx + dz * fz) / d; if (dot < 0.45) return; c.push({ s: d - dot * 1.5 - (o.hot ? 0.6 : 0), label, fn, ...o }); };
  if (m.alive) {
    const inn = houseAt(L, me.x, me.z), own = L.houses[m.house], st = (s, h = own) => toWorld(h, STATIONS[s].x, STATIONS[s].z);
    if (night && inn === m.house) {
      for (const s of m.tasks) if (!m.done[s]) { const q = st(s); add(q.x, q.z, 2.1, TASKS[s], async () => { unlockPointer(); if (await playTask(s)) { send({ a: 'task', s }); play('pearl'); } }); }
      const pw = power(), q = st('role'); add(q.x, q.z, 2.2, pw ? pw.label : roleOf(m.role).obj, pw ? pw.fn : () => toast(m.wolf && v.sub === 'A' ? 'La meute t\'attend dehors. Marque une porte avant minuit.' : { sorciere: 'Le chaudron s\'éveille après minuit.', chasseur: 'Ton harpon ne servira qu\'une fois : à ta mort.', petitefille: 'Approche-toi d\'un Baou pour le reconnaître.' }[m.power] || 'Rien à faire ici pour l\'instant.'), pw ? { hot: 1 } : {});
      const k = st('coffre'); add(k.x, k.z, 1.9, 'Ouvrir le coffre aux perles', shop); const b = st('lit'); add(b.x, b.z, 2.2, v.ready.includes(meId) ? 'Se relever' : 'Dormir jusqu\'à la suite', () => send({ a: v.ready.includes(meId) ? 'unready' : 'ready' }));
    }
    if (night && m.wolf && v.sub === 'A') { for (const p of v.players) if (p.alive && !p.wolf && p.id !== meId) { const d = toWorld(L.houses[p.house], HOUSE.door.x, 3.5); if (v.marks?.[meId] !== p.id) add(d.x, d.z, 3, `Marquer la porte de ${P(p.id).name}`, () => send({ a: 'mark', target: p.id }), { hot: 1 }); } for (const [k, a] of Object.entries(world.extra)) if (a.form === 2 && a.G.visible) add(a.x, a.z, 3.2, 'Marquer cette silhouette', () => send({ a: 'mark', shape: k.split(':')[0] }), { hot: 1 }); }
    for (const s of v.scales) add(s.x, s.z, 2.2, m.wolf ? 'Détruire l\'écaille' : 'Ramasser l\'écaille', () => { send({ a: 'scale', id: s.id }); play('pearl'); }, { hot: 1 });
    if (['day', 'election', 'vote'].includes(v.phase)) {
      for (const [id, a] of Object.entries(world.actors)) if (a.G.visible) { const voting = v.phase !== 'day' && !(v.phase === 'vote' && m.noVote); add(a.x, a.z, 3.4, voting ? (v.phase === 'vote' ? `Voter contre ${P(id).name}` : `Élire ${P(id).name}`) : `Parler à ${P(id).name}`, voting ? () => send({ a: 'vote', target: id }) : () => talkTo(id)); }
      add(L.stall.x, L.stall.z, 3, 'Voir le marchand', shop); if (v.phase === 'day' && m.fish < 4 && me.x > L.pier.x1 - 7) add(L.pier.x1 + 0.5, 0, 8, 'Pêcher', async () => { unlockPointer(); if (await playTask('peche', 'Pêche au ponton')) { send({ a: 'fish' }); play('pearl'); } });
      for (const p of v.players) if (!p.alive && inn === p.house && !m.read[p.id]) { const q = st('lit', L.houses[p.house]); add(q.x, q.z, 3, `Lire le journal de ${P(p.id).name}`, () => send({ a: 'search', target: p.id }), { hot: 1 }); }
    }
  } else if (night && !m.used.haunt) for (const p of v.players) if (p.alive) { const h = L.houses[p.house]; add(h.x, h.z, 7, `Hanter la maison de ${P(p.id).name}`, () => send({ a: 'haunt', target: p.id })); }
  return c.sort((a, b) => a.s - b.s)[0] || null;
}
function act() { if (focusT) { const f = focusT; focusT = null; f.fn(); } }
$('#prompt').onclick = e => { e.stopPropagation(); act(); };
function spawnOrbs() { orbs = []; if (view && !view.me.alive && view.phase === 'night') for (let i = view.me.orbs; i < 8; i++) { const a = Math.random() * 6.28, r = 6 + Math.random() * L.island; orbs.push({ x: Math.cos(a) * r, y: 2 + Math.random() * 9, z: Math.sin(a) * r }); } world.setOrbs(orbs); }
function markers() { const m = meV(), o = {}; if (view.phase === 'night' && m.alive) { for (const s of m.tasks) if (!m.done[s]) o[s] = '#8ff4ff'; if (power()) o.role = '#ffcf6b'; } world.setMarkers(m.house, o); }

// ================= COMMANDES =================
const typing = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || ''); const lockOK = () => document.pointerLockElement === $('#c'); function unlockPointer() { if (document.pointerLockElement) document.exitPointerLock(); for (const k in keys) keys[k] = false; }
addEventListener('keydown', e => {
  snd.unlock(); if (typing()) { if (e.code === 'Escape') { document.activeElement.blur(); $('#chat').hidden = true; } return; } if (!view || e.ctrlKey || e.metaKey || e.altKey) return; if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code) && !dialogOpen()) e.preventDefault(); if (inGame()) return; keys[e.code] = true; if (e.repeat) return;
  if (e.code === 'Escape') { if (cards.insp) toggleCard(); if (dialogOpen() && !view.decision) closeDialog(); return; } if (dialogOpen()) { if (e.code === 'Tab') { e.preventDefault(); if ($('#dialog h2')?.textContent === 'Carnet de bord') closeDialog(); } return; } if (document.body.classList.contains('cine')) { if (e.code === 'Enter') openChat(); return; }
  ({ KeyE: act, KeyR: DO.pow, KeyF: DO.f, KeyT: () => ['day', 'vote', 'election'].includes(view.phase) && meV().alive && speak(), KeyC: toggleCard, Tab: carnet, KeyH: help, KeyM: DO.mute, Enter: () => { e.preventDefault(); openChat(); }, KeyN: () => (view.phase === 'day' || (!meV().alive && view.phase === 'night')) && DO.skip(), Space: () => { if (me.jy <= 0 && meV().alive) me.vy = 4.2; } })[e.code]?.();
});
addEventListener('keyup', e => { keys[e.code] = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
$('#chat').onsubmit = e => { e.preventDefault(); const i = $('#chat input'); if (i.value.trim()) send({ a: 'chat', text: i.value }); i.value = ''; i.blur(); $('#chat').hidden = true; };
const cv = $('#c'); let drag = null, jid = null; const look = (dx, dy, k = 0.0023) => { me.yaw -= dx * k; me.pitch = Math.max(-1.35, Math.min(1.35, me.pitch - dy * k)); };
cv.addEventListener('pointerdown', e => {
  snd.unlock(); if (typing()) document.activeElement.blur(); if (cards.click(e.clientX, e.clientY)) return; if (cards.insp) { toggleCard(); return; } if (!view || world.mode !== 'fps' || view.phase === 'reveal') return;
  if (e.pointerType === 'touch') { if (e.clientX < innerWidth * 0.42 && jid === null) { jid = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY; } else drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); return; }
  if (lockOK()) { if (focusT) act(); return; } drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { cv.requestPointerLock?.()?.catch?.(() => {}); } catch { /* sans capture, on regarde en glissant */ }
});
addEventListener('pointermove', e => {
  cards.point(e.clientX, e.clientY); if (lockOK()) { look(e.movementX, e.movementY); return; } if (e.pointerId === jid) { const dx = e.clientX - joy.ox, dy = e.clientY - joy.oy, l = Math.max(1, Math.hypot(dx, dy) / 45); joy.x = dx / 45 / l; joy.y = dy / 45 / l; $('#stick i').style.transform = `translate(${joy.x * 38}px,${joy.y * 38}px)`; } else if (drag && e.pointerId === drag.id) { look(e.clientX - drag.x, e.clientY - drag.y, e.pointerType === 'touch' ? 0.0052 : 0.004); drag.x = e.clientX; drag.y = e.clientY; }
});
const up = e => { if (e.pointerId === jid) { jid = null; joy.x = joy.y = 0; $('#stick i').style.transform = ''; } if (drag?.id === e.pointerId) drag = null; }; addEventListener('pointerup', up); addEventListener('pointercancel', up);

function move(dt) {
  const m = meV(), free = world.mode === 'fps' && !dialogOpen() && !inGame() && !typing() && !cards.pick && view.phase !== 'reveal'; let f = 0, s = 0;
  if (free) { f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.y; s = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.x; } const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; } const night = view.phase === 'night', inn = houseAt(L, me.x, me.z), monster = m.alive && m.wolf && night && inn !== m.house; const sx = Math.sin(me.yaw), cz = Math.cos(me.yaw);
  if (!m.alive) { const v = 11 * dt, cp = Math.cos(me.pitch); me.x += (-sx * f * cp + cz * s) * v; me.z += (-cz * f * cp - sx * s) * v; me.y = Math.max(0.8, Math.min(26, me.y + (Math.sin(me.pitch) * f + (keys.Space ? 0.7 : 0) - (keys.ShiftLeft ? 0.7 : 0)) * v)); const d = Math.hypot(me.x, me.z), M = L.island + 26; if (d > M) { me.x *= M / d; me.z *= M / d; } for (const o of [...orbs]) if (Math.hypot(o.x - me.x, o.y - me.y, o.z - me.z) < 1.9) { orbs.splice(orbs.indexOf(o), 1); world.setOrbs(orbs); world.burst(o.x, o.y, o.z, '#bff8ff', 30, 2, 0); play('pearl'); send({ a: 'orb' }); } return { monster: false, inn: -1 }; }
  const v = (monster ? 5.6 : inn >= 0 ? 3.1 : 4.1) * dt; me.x += (-sx * f + cz * s) * v; me.z += (-cz * f - sx * s) * v; collide(L, me, i => !night || i === m.house); me.vy -= 12 * dt; me.jy = Math.max(0, me.jy + me.vy * dt); if (me.jy === 0) me.vy = 0;
  const step = l > 0.1 ? dt * (monster ? 5 : 8.5) : 0; const o = Math.sin(me.ph); me.ph += step; if (!monster && o > 0 && Math.sin(me.ph) <= 0) play('step', inn >= 0 ? 0.7 : 0.45); me.bob = Math.sin(me.ph * (monster ? 0.5 : 1)) * (monster ? 0.09 : 0.032) * Math.min(1, l * 2); const i2 = houseAt(L, me.x, me.z), pier = me.x > L.island - 2.5 && Math.abs(me.z) < 2.3, base = i2 >= 0 ? 0.28 : pier ? 0.18 : 0; me.fl = (me.fl || 0) + (base - (me.fl || 0)) * Math.min(1, dt * 12); me.hh = (me.hh || 1.62) + ((monster ? 2.35 : 1.62) - (me.hh || 1.62)) * Math.min(1, dt * 4); me.y = me.hh + me.fl + me.jy + me.bob;
  if (monster && !me.mon) { play('growl'); world.burst(me.x, 1.2, me.z, '#4ff0e0', 80, 3.5); if (!me.told) { me.told = 1; toast('L\'air du large te rend ta vraie forme.'); } } me.mon = monster; return { monster, inn: i2 };
}
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.05, (now - last) / 1000); last = now; let s = { fps: false };
  if (view && players.length) {
    const m = meV(), r = move(dt), night = view.phase === 'night'; s = { fps: world.mode === 'fps', x: me.x, y: me.y, z: me.z, yaw: me.yaw, pitch: me.pitch, house: m.house, inHouse: r.inn, inside: r.inn >= 0, monster: r.monster && world.mode === 'fps', lantern: m.alive && night && !r.monster && world.mode === 'fps', bob: me.bob, gauge: view.gauge, target: view.target, votes: ['vote', 'election'].includes(view.phase) ? view.votes : null, captain: view.captain, alive: Object.fromEntries(view.players.map(p => [p.id, p.alive])), canOpen: i => !night || i === m.house };
    markers(); if (now - lastPos > 90 && view.phase !== 'end') { lastPos = now; sess.pos?.([me.x, me.z, me.yaw + Math.PI, m.alive ? 0 : me.y - 1]); }
    const t = Math.max(0, view.t - (now - sess.sync) / 1000), T = ['dawn', 'execution', 'end'].includes(view.phase) ? 0 : t / view.T; $('#phase u').style.transform = `scaleX(${Math.min(1, T)})`; $('#phase').classList.toggle('hurry', T > 0 && t < 10);
    // un Baou rôde près de la maison
    let near = 99; if (night && m.alive && !m.wolf) for (const a of Object.values(world.extra)) if (a.kind === 'b' && a.G.visible) near = Math.min(near, Math.hypot(a.x - me.x, a.z - me.z)); if (near < 11 && now - lastHeart > 450 + near * 55) { lastHeart = now; play('heart', 1 - near / 13); } const vg = $('#vig'); vg.classList.toggle('monster', r.monster); vg.classList.toggle('ghost', !m.alive); if (night) vg.classList.toggle('danger', near < 7);
    const f = findFocus(), p = $('#prompt'); focusT = f; p.hidden = !f; if (f) { const h = `<kbd>E</kbd>${esc(f.label)}`; if (p.dataset.h !== h) { p.dataset.h = h; p.innerHTML = h; } p.classList.toggle('hot', !!f.hot); }
  }
  world.update(dt, s); cards.update(dt); world.render(); cards.render(world.r); if (view) drawLabels();
}

// ================= MENUS =================
const screen = h => { const s = $('#screen'); s.className = ''; s.innerHTML = ''; const e = el(h); s.append(e); return e; };
function home(err = '') {
  cards.menu(true); world.mode = 'orbit'; const s = screen(`<div class="title"><h1>Le Baou Garou</h1><p>Le port dort. Pas toi. Travaille la nuit, traque les Baous et vote juste, en 3D.</p><div class="row"><input type="text" maxlength="14" placeholder="Ton prénom" aria-label="Ton prénom" value="${esc(cfg.name)}"></div><br><div class="row"><button class="btn" data-s>Jouer en solo</button><button class="btn alt" data-h>Créer un salon</button><button class="btn alt" data-j>Rejoindre</button></div><div class="err" role="alert">${esc(err)}</div></div>`);
  const i = s.querySelector('input'); i.oninput = () => { cfg.name = i.value.trim(); save(); }; s.querySelector('[data-s]').onclick = () => { snd.unlock(); play('click'); setup(); }; s.querySelector('[data-j]').onclick = () => { snd.unlock(); joinUI(); }; s.querySelector('[data-h]').onclick = async e => { snd.unlock(); const b = e.target; b.disabled = true; b.textContent = 'Ouverture…'; try { await hostRoom(); } catch (x) { home(x.message); } };
}
function options(root, isSolo) {
  const box = root.querySelector('.opts'); box.innerHTML = `<label class="field"><span>Habitants : <b data-n>${cfg.n}</b></span><input type="range" min="6" max="12" value="${cfg.n}"></label><div class="field"><span>Rythme</span><div class="seg">${[[0.7, 'Rapide'], [1, 'Normal'], [1.4, 'Tranquille']].map(([v, t]) => `<button data-v="${v}" class="${cfg.speed === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>${isSolo ? `<details ${cfg.force ? 'open' : ''}><summary>Choisir mon rôle (sinon, surprise)</summary><div class="deck single">${Object.keys(ROLES).map(r => `<button data-f="${r}" class="${cfg.force === r ? 'on' : ''}" title="${esc(ROLES[r].name)}" aria-label="${esc(ROLES[r].name)}"><img src="${img(r)}" alt=""></button>`).join('')}</div></details>` : ''}<details><summary>Cartes dans la pioche</summary><p>Touche une carte pour la retirer ou la remettre. Le Baou Blanc demande au moins 10 habitants.</p><div class="deck toggle">${SPECIALS.map(r => `<button data-t="${r}" class="${cfg.pool.includes(r) ? 'on' : ''}" title="${esc(ROLES[r].name)}" aria-label="${esc(ROLES[r].name)}"><img src="${img(r)}" alt=""></button>`).join('')}</div></details>`;
  const r = box.querySelector('input'); r.oninput = () => { cfg.n = +r.value; box.querySelector('[data-n]').textContent = r.value; save(); }; box.querySelectorAll('[data-v]').forEach(b => { b.onclick = () => { cfg.speed = +b.dataset.v; box.querySelectorAll('[data-v]').forEach(q => q.classList.toggle('on', q === b)); save(); }; }); box.querySelectorAll('[data-f]').forEach(b => { b.onclick = () => { cfg.force = cfg.force === b.dataset.f ? null : b.dataset.f; box.querySelectorAll('[data-f]').forEach(q => q.classList.toggle('on', q.dataset.f === cfg.force)); play('flip'); save(); }; }); box.querySelectorAll('[data-t]').forEach(b => { b.onclick = () => { const k = b.dataset.t, i = cfg.pool.indexOf(k); if (i >= 0) cfg.pool.splice(i, 1); else cfg.pool.push(k); b.classList.toggle('on', i < 0); play('flip'); save(); }; });
}
function setup() { const s = screen('<div class="panel" style="width:min(620px,94vw)"><h2>Partie solo</h2><p>Toi, et des villageois menés par l\'ordinateur. Ils bluffent, ils votent, ils se vexent.</p><div class="opts"></div><div class="row"><button class="btn" data-g>Distribuer les cartes</button><button class="btn ghost" data-b>Retour</button></div></div>'); options(s, true); s.querySelector('[data-g]').onclick = solo; s.querySelector('[data-b]').onclick = () => home(); }
function joinUI(code = '') { const s = screen(`<form class="panel"><h2>Rejoindre un salon</h2><p>Demande le code à cinq caractères à l'hôte.</p><input class="txt code" maxlength="5" autocapitalize="characters" autocomplete="off" aria-label="Code du salon" value="${esc(code)}"><label class="field"><span>Ton prénom</span><input type="text" data-n maxlength="14" value="${esc(cfg.name)}"></label><div class="err" role="alert"></div><div class="row"><button class="btn">Rejoindre</button><button type="button" class="btn ghost" data-b>Retour</button></div></form>`); s.querySelector('[data-n]').oninput = e => { cfg.name = e.target.value.trim(); save(); }; s.querySelector('[data-b]').onclick = () => home(); s.onsubmit = async e => { e.preventDefault(); snd.unlock(); const b = s.querySelector('.btn'); b.disabled = true; b.textContent = 'Connexion…'; try { await joinRoom(s.querySelector('.code').value); } catch (x) { b.disabled = false; b.textContent = 'Rejoindre'; s.querySelector('.err').textContent = x.message; } }; s.querySelector('.code').focus(); }
function lobby(code, names, begin) {
  cards.menu(true); const link = `${location.origin}${location.pathname}?salon=${code}`, old = $('#screen .opts'), s = screen(`<div class="panel" style="width:min(620px,94vw)"><h2>Salon</h2><div class="code">${esc(code)}</div><p>${begin ? 'Envoie ce code à tes amis. Les places vides seront prises par des bots. Garde cet onglet ouvert : c\'est lui qui fait tourner la partie.' : 'L\'hôte va bientôt distribuer les cartes.'}</p><h3>À bord (${names.length})</h3><p>${names.map(esc).join(', ')}</p>${begin ? '<div class="opts"></div>' : ''}<div class="row">${begin ? '<button class="btn" data-g>Distribuer les cartes</button><button class="btn alt" data-l>Copier le lien</button>' : ''}<button class="btn ghost" data-b>Quitter</button></div></div>`);
  s.querySelector('[data-b]').onclick = () => { stop(); home(); }; if (begin) { if (old) s.querySelector('.opts').replaceWith(old); else options(s, false); s.querySelector('[data-g]').onclick = begin; s.querySelector('[data-l]').onclick = async e => { try { await navigator.clipboard.writeText(link); e.target.textContent = 'Lien copié'; } catch { prompt('Copie ce lien :', link); } }; }
}

// ================= DÉMARRAGE =================
async function boot() {
  const s = screen('<div class="title"><h1>Le Baou Garou</h1><p>La marée monte…</p><div class="load"><i></i></div></div>');
  try { world = new World($('#c')); } catch (e) { console.error(e); s.querySelector('p').textContent = 'Ton navigateur ne parvient pas à afficher la 3D. Active l\'accélération graphique ou essaie un autre navigateur.'; s.querySelector('.load').remove(); return; }
  cards = new Cards(play); world.onresize = a => cards.resize(a); cards.resize(innerWidth / innerHeight); world.onthunder = () => play('thunder'); world.onsplash = () => play('splash'); window.BG = { world, cards, me, get view() { return view; }, get sess() { return sess; }, send: a => send(a), act, fast: 1 };
  const demo = Array.from({ length: 10 }, (_, i) => ({ id: 'd' + i, look: LOOKS[i], house: i })); world.build(makeLayout(10), demo); requestAnimationFrame(frame); await cards.preload(k => { s.querySelector('i').style.width = k * 100 + '%'; }); const q = new URLSearchParams(location.search).get('salon'); if (q) { cards.menu(true); joinUI(q.slice(0, 5).toUpperCase()); } else home();
}
boot();
