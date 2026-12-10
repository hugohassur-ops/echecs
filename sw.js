// Mode hors ligne de l'app iPhone : tous les fichiers de l'app (interface, Stockfish, données) sont gardés
// dans le téléphone à la première visite. Seules les requêtes vers chess.com passent par Internet.
// (VERSION et FICHIERS sont remplis par scripts/construire-iphone.js.)
const VERSION = '202612101929';
const FICHIERS = ["./","./analyse-libre.js","./app.css","./app.js","./capture.js","./coach.js","./coeur/analyse-coeur.js","./coeur/approfondissement-coeur.js","./coeur/classification.js","./coeur/ouvertures-coeur.js","./coeur/pgn-annote.js","./coeur/problemes-logique.js","./coeur/synchro.js","./coeur/uci.js","./donnees/calibration.json","./donnees/gabarits-base.json","./donnees/livre.json","./donnees/ouvertures-moteur.json","./donnees/ouvertures.json","./donnees/problemes.json","./echiquier.js","./entrainement.js","./explications.js","./favicon.svg","./graphique.js","./icones/icone-180.png","./icones/icone-192.png","./icones/icone-512.png","./icones/logo.svg","./index.html","./iphone/base.js","./iphone/demarrage.js","./iphone/iphone.css","./iphone/moteur-wasm.js","./iphone/problemes-local.js","./iphone/serveur-local.js","./iphone/stockage.js","./lib/chess.js","./lib/classification.js","./lib/problemes-logique.js","./manifest.webmanifest","./mats.js","./moteur/LICENCE-Stockfish-GPL3.txt","./moteur/stockfish-19-lite-single.js","./moteur/stockfish-19-lite-single.wasm","./ouvertures.js","./pieces.js","./problemes.js","./sons.js","./statistiques.js"];
const CACHE = `entraineur-${VERSION}`;

self.addEventListener('install', (e) => {
  // cache: 'reload' : chaque fichier est repris sur le serveur, jamais dans le cache HTTP du navigateur
  // (sinon une nouvelle version pouvait garder d'anciens fichiers pendant une dizaine de minutes)
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FICHIERS.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((cles) => Promise.all(cles.filter((k) => k.startsWith('entraineur-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return; // chess.com : toujours le réseau
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
