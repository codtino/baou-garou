// Multijoueur de navigateur à navigateur (PeerJS). L'hôte fait tourner la partie.
const PREFIX = 'baou-garou-v1-', ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const loadPeer = () => window.Peer ? Promise.resolve() : new Promise((r, j) => { const s = document.createElement('script'); s.src = 'vendor/peerjs.min.js'; s.onload = r; s.onerror = () => j(Error('PeerJS introuvable')); document.head.append(s); });
const fail = e => ({ 'peer-unavailable': 'Aucune partie avec ce code.', 'unavailable-id': 'Ce code est déjà pris, réessaie.', network: 'Connexion au serveur impossible.', 'browser-incompatible': 'Ton navigateur ne gère pas le multijoueur.' }[e?.type] || 'Connexion impossible. Réessaie.');

const BLOCKED = 'Le salon existe, mais la liaison directe ne passe pas. Si le navigateur demande l\'accès au réseau local, autorise-le (toi et l\'hôte). Sinon, essaie un autre réseau, par exemple un partage de connexion.';
// Fermer un onglet ne prévient pas toujours l'autre bout : chacun donne signe de vie toutes les 4 s.
const BEAT = 4000, SILENCE = 40000;

/** Crée un salon. h: {join(id,name) -> bool, act(id,a), pos(id,p), leave(id)} */
export async function host(h) {
  await loadPeer(); const code = Array.from({ length: 5 }, () => ABC[Math.random() * ABC.length | 0]).join(''), conns = new Map();
  const peer = new window.Peer(PREFIX + code); await new Promise((r, j) => { peer.once('open', r); peer.once('error', e => j(Error(fail(e)))); setTimeout(() => j(Error(fail())), 12000); });
  peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
  let n = 1; peer.on('connection', c => {
    const id = 'h' + n++; let ok = false; const bye = () => { clearInterval(watch); if (conns.delete(id)) h.leave(id); };
    let seen = Date.now(); const watch = setInterval(() => { if (Date.now() - seen > SILENCE) { bye(); c.close(); } }, BEAT);
    c.on('data', m => { if (!m || typeof m !== 'object') return; seen = Date.now(); if (m.t === 'vie') c.send({ t: 'vie' }); else if (m.t === 'bye') { bye(); c.close(); } else if (m.t === 'join' && !ok) { const name = String(m.name || '').replace(/[<>&"]/g, '').trim().slice(0, 14) || 'Marin'; if (!h.join(id, name)) { c.send({ t: 'refus' }); setTimeout(() => c.close(), 500); return; } ok = true; conns.set(id, c); c.send({ t: 'id', id }); h.ready?.(); } else if (ok && m.t === 'act') h.act(id, m.a); else if (ok && m.t === 'pos' && Array.isArray(m.p)) h.pos(id, m.p); });
    c.on('close', bye); c.on('error', bye); c.on('iceStateChanged', s => { if (s === 'failed' || s === 'closed') bye(); });
  });
  return { code, send: (id, m) => { const c = conns.get(id); if (c?.open) c.send(m); }, all: m => { for (const c of conns.values()) if (c.open) c.send(m); }, close: () => peer.destroy() };
}
/** Rejoint un salon. on(message) reçoit tout ce que l'hôte envoie ; onclose() si la liaison tombe. */
export async function join(code, name, on, onclose) {
  await loadPeer(); const peer = new window.Peer();
  const c = await new Promise((r, j) => { const to = setTimeout(() => j(Error(BLOCKED)), 15000); peer.on('error', e => { clearTimeout(to); j(Error(fail(e))); }); peer.once('open', () => { const k = peer.connect(PREFIX + code.trim().toUpperCase(), { reliable: true }); k.once('open', () => { clearTimeout(to); r(k); }); }); }).catch(e => { peer.destroy(); throw e; });
  let closed = false, seen = Date.now(); const off = () => { closed = true; clearInterval(beat); removeEventListener('pagehide', gone); }, bye = () => { if (!closed) { off(); peer.destroy(); onclose(); } };
  const beat = setInterval(() => { if (Date.now() - seen > SILENCE) bye(); else if (c.open) c.send({ t: 'vie' }); }, BEAT), gone = () => { if (c.open) c.send({ t: 'bye' }); }; addEventListener('pagehide', gone);
  c.on('data', m => { seen = Date.now(); if (m?.t !== 'vie') on(m); }); c.on('close', bye); c.on('iceStateChanged', s => { if (s === 'failed') bye(); }); c.send({ t: 'join', name });
  return { send: m => { if (c.open) c.send(m); }, close: () => { gone(); off(); setTimeout(() => peer.destroy(), 200); } };
}
