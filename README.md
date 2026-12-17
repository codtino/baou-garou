# Le Baou Garou

Un loup-garou en 3D dans un port breton hanté par des hippocampes monstrueux. Tout le monde joue, même la nuit.

**Jouer : https://codtino.github.io/baou-garou/**

- Solo avec des bots, ou en ligne avec un code de salon (les places vides sont prises par des bots).
- La nuit : on se promène dans sa maison, on répare ses filets, on pêche par la trappe, on suit les bruits dehors… ou on rôde en Baou pour marquer des portes.
- Le jour : indices, accusations, bluff, marchand, pêche au ponton, puis le vote et la planche.
- 20 cartes de rôle, révélées en 3D.

## Lancer en local

Le site est statique, sans étape de construction :

```
python -m http.server 8123
```

Puis ouvrir http://localhost:8123. `npm test` fait jouer 600 parties entre bots pour vérifier les règles.

## En ligne

Les joueurs sont reliés directement entre navigateurs (WebRTC) grâce au serveur de mise en relation public de [PeerJS](https://peerjs.com). C'est l'onglet de l'hôte qui fait tourner la partie : il doit rester ouvert.

Il n'y a pas de serveur relais : sur certains réseaux stricts (entreprise, 4G), la liaison directe peut échouer. Sur un même Wi-Fi, le navigateur peut demander l'accès au réseau local : il faut l'autoriser.

## Bibliothèques

three.js (MIT), PeerJS (MIT), Fira Sans Condensed (SIL OFL). Leurs licences sont dans `vendor/` et `assets/fonts/`.
