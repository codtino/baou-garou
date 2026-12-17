// Données des rôles : textes et règles d'après les cartes du jeu.
export const ROLES = {
  baou:       { name: 'Le Baou Garou', camp: 'baou', color: '#4fc3dc', goal: 'Élimine tous les villageois.', how: 'La nuit, sors de chez toi et marque la porte de la victime avec ta meute.', obj: 'Autel de la meute' },
  infect:     { name: "L'Infect Père des Baous", camp: 'baou', color: '#58e6a0', goal: 'Élimine tous les villageois.', how: 'Chasse avec la meute. Une fois par partie, après minuit, infecte la victime : elle devient un Baou Garou.', obj: 'Amulette infectée' },
  blanc:      { name: 'Le Baou Garou Blanc', camp: 'blanc', color: '#e8fbff', goal: 'Sois le dernier survivant.', how: 'Chasse avec la meute. Une nuit sur deux, après minuit, élimine aussi la proie de ton choix, même un Baou.', obj: 'Autel de glace' },
  voyante:    { name: 'La Voyante', camp: 'village', color: '#63e0e0', goal: 'Démasque les Baous Garous.', how: "Chaque nuit, avant minuit, ta boule de cristal dévoile la carte d'un joueur.", obj: 'Boule de cristal' },
  sorciere:   { name: 'La Sorcière', camp: 'village', color: '#8fe36b', goal: 'Démasque les Baous Garous.', how: 'Après minuit, ton chaudron te montre la victime. Une potion de vie, une potion de mort.', obj: 'Chaudron' },
  chasseur:   { name: 'Le Chasseur', camp: 'village', color: '#e0a35a', goal: 'Démasque les Baous Garous.', how: 'Si tu es éliminé, tu tires un dernier coup de harpon.', obj: 'Harpon' },
  petitefille:{ name: 'La Petite Fille', camp: 'village', color: '#ffc46b', goal: 'Démasque les Baous Garous.', how: "La nuit, approche-toi d'un Baou : son vrai nom apparaît. Mais dehors, il peut te marquer.", obj: 'Lanterne' },
  cupidon:    { name: 'Cupidon', camp: 'village', color: '#7df0e0', goal: 'Démasque les Baous Garous.', how: "La première nuit, lie deux amoureux. Si l'un meurt, l'autre meurt de chagrin.", obj: 'Arc enchanté' },
  voleur:     { name: 'Le Voleur', camp: 'village', color: '#7fb0c8', goal: 'Démasque les Baous Garous.', how: 'La première nuit, tu peux échanger ta carte avec une des deux cartes du centre.', obj: 'Coffre volé' },
  villageois: { name: 'Le Villageois', camp: 'village', color: '#cfe3e8', goal: 'Démasque les Baous Garous.', how: 'Travaille la nuit pour allumer le phare, cherche des écailles et vote juste.', obj: 'Blason' },
  villageoise:{ name: 'La Villageoise', camp: 'village', color: '#f0dfc0', goal: 'Démasque les Baous Garous.', how: 'Travaille la nuit pour allumer le phare, cherche des écailles et vote juste.', obj: 'Blason' },
  ancien:     { name: "L'Ancien", camp: 'village', color: '#b9c7cf', goal: 'Démasque les Baous Garous.', how: 'Tu survis à la première attaque. Si le village te tue, tous les villageois perdent leurs pouvoirs.', obj: 'Bâton gravé' },
  salvateur:  { name: 'Le Salvateur', camp: 'village', color: '#9ed4ee', goal: 'Démasque les Baous Garous.', how: 'Chaque nuit, avant minuit, protège un joueur. Jamais le même deux nuits de suite.', obj: 'Bouclier' },
  idiot:      { name: "L'Idiot du Village", camp: 'village', color: '#f2c14e', goal: 'Démasque les Baous Garous.', how: 'Si le village te vote, tu es épargné mais tu perds ton droit de vote.', obj: 'Conque' },
  bouc:       { name: 'Le Bouc Émissaire', camp: 'village', color: '#c9b48a', goal: 'Démasque les Baous Garous.', how: "En cas d'égalité des votes, c'est toi qui es éliminé.", obj: 'Petit menhir' },
  flute:      { name: 'Le Joueur de Flûte', camp: 'flute', color: '#c38be8', goal: 'Enchante tous les survivants pour gagner seul.', how: 'Chaque nuit, avant minuit, enchante deux joueurs.', obj: 'Flûte' },
  ange:       { name: "L'Ange", camp: 'ange', color: '#a8f4ff', goal: 'Fais-toi éliminer par le vote du premier jour.', how: "Aie l'air coupable ! Après le premier vote, tu deviens simple villageois.", obj: 'Trident céleste' },
  comedien:   { name: 'Le Comédien', camp: 'village', color: '#7fd0ff', goal: 'Démasque les Baous Garous.', how: 'Chaque nuit, pioche une de tes trois cartes cachées : tu en joues le pouvoir.', obj: 'Coffre à masques' },
};
export const SPECIALS = ['voyante', 'sorciere', 'chasseur', 'petitefille', 'cupidon', 'voleur', 'ancien', 'salvateur', 'idiot', 'bouc', 'flute', 'ange', 'comedien', 'infect', 'blanc'];
export const CARD_IDS = ['dos', 'baou', 'baou2', 'blanc', 'infect', 'voyante', 'sorciere', 'chasseur', 'petitefille', 'cupidon', 'voleur', 'villageois', 'villageoise', 'ancien', 'salvateur', 'idiot', 'bouc', 'flute', 'capitaine', 'ange', 'comedien'];
export const roleOf = id => ROLES[id === 'baou2' ? 'baou' : id] || { name: 'Le Capitaine', color: '#e5c36a', camp: 'village' };

export const NAMES = ['Maëlle', 'Yannick', 'Gwenn', 'Corentin', 'Soizic', 'Erwan', 'Nolwenn', 'Loïc', 'Rozenn', 'Tanguy', 'Enora', 'Malo', 'Katell', 'Ronan', 'Annick', 'Goulven'];
export const LOOKS = [
  { c: '#e8b23a', hat: 0 }, { c: '#c9503f', hat: 1 }, { c: '#3f8fc4', hat: 2 }, { c: '#6fae5a', hat: 3 },
  { c: '#b574c9', hat: 4 }, { c: '#e88548', hat: 0 }, { c: '#3fb8a8', hat: 1 }, { c: '#e3dccb', hat: 2 },
  { c: '#8a5a3c', hat: 3 }, { c: '#e27fa0', hat: 4 }, { c: '#56647c', hat: 0 }, { c: '#a8c24a', hat: 1 },
];
export const ITEMS = {
  registre:  { name: 'Registre du port', price: 5, icon: '📖', desc: 'De jour : découvre si un joueur est sorti de chez lui la nuit dernière.', target: true },
  verrou:    { name: 'Verrou rouillé', price: 5, icon: '🔒', desc: "La prochaine marque posée sur toi est brisée, et le bruit t'alerte." },
  fusee:     { name: 'Fusée éclairante', price: 7, icon: '🎆', desc: 'À tirer dehors la nuit (touche F) : pendant 6 s, tout le monde voit le nom de ceux qui rôdent.' },
  bouteille: { name: 'Bouteille à la mer', price: 2, icon: '🍾', desc: "Un message anonyme lu à tout le village à l'aube.", text: true },
  sirene:    { name: 'Voix de sirène', price: 6, icon: '🧜', desc: 'Ta prochaine voix compte une fois de plus, en secret.' },
};
export const TASKS = {
  filet: 'Réparer le filet', feu: 'Attiser le feu', peche: 'Pêcher par la trappe', coquille: 'Écouter les coquillages', carte: 'Aligner la carte des marées',
};
export const NIGHT_EVENTS = {
  calme:  { name: 'Nuit calme', desc: "La mer est d'huile. Tout s'entend." },
  brume:  { name: 'Nuit de brume', desc: "On n'y voit pas à dix pas." },
  orage:  { name: "Nuit d'orage", desc: 'Les éclairs trahissent les rôdeurs, mais la pluie emporte des écailles.' },
  perles: { name: 'Marée de perles', desc: 'Chaque travail rapporte le double de perles.' },
  mue:    { name: 'Nuit de mue', desc: "Les Baous muent : ils perdent bien plus d'écailles." },
};
