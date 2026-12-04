// Théorie des ouvertures : arbre de toutes les variantes nommées (catalogue ECO Lichess, CC0),
// chaque coup vérifié par Stockfish, fiches en français, révision espacée.
// Cœur commun au PC et à l'iPhone : les données (catalogue, évaluations, fiches) sont fournies par
// definirSource() — lues sur le disque par serveur/ouvertures.js, téléchargées par l'app iPhone.
import { Chess } from 'chess.js';

/** source : { tsv(lettre) → texte, evals() → objet, fiches() → objet, dateEvals?() → nombre } */
let SOURCE = null;
export function definirSource(s) { SOURCE = s; LIGNES = null; arbres.clear(); notesCache = null; dateEvals = 0; }
export const cleFen = (fen) => fen.split(' ').slice(0, 4).join(' ');
// (apostrophes supprimées : « Queen's » → « queens », comme dans les liens chess.com)
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/['’]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Systèmes rangés dans plusieurs familles du catalogue (ex. le Londres : début du pion dame ET défense indienne) : entrées à part. */
const SYSTEMES = { 'London System': 'Système de Londres', 'Torre Attack': 'Attaque Torre', 'Stonewall Attack': 'Attaque Stonewall', 'Barry Attack': 'Attaque Barry' };

// ---------- noms en français ----------
const MOTS = {
  'Accelerated London System': 'système de Londres accéléré', 'London System': 'système de Londres',
  Defense: 'défense', Game: 'partie', Opening: 'ouverture', Gambit: 'gambit', Attack: 'attaque', Variation: 'variante',
  System: 'système', Accepted: 'accepté', Declined: 'refusé', 'Main Line': 'ligne principale', Exchange: 'échange',
  Advance: 'avance', Countergambit: 'contre-gambit', Classical: 'classique', Modern: 'moderne', Closed: 'fermée', Open: 'ouverte',
  Normal: 'normale', Line: 'ligne', Deferred: 'différée', Reversed: 'inversée', Symmetrical: 'symétrique', Two: 'deux', Knights: 'cavaliers',
  Four: 'quatre', Three: 'trois', Queen: 'dame', King: 'roi', Pawn: 'pion', Bishop: 'fou', Knight: 'cavalier', Rook: 'tour',
  English: 'anglaise',
};
const FAMILLES_FR = {
  'Sicilian Defense': 'Défense sicilienne', 'Ruy Lopez': 'Partie espagnole (Ruy Lopez)', 'French Defense': 'Défense française',
  "Queen's Gambit Declined": 'Gambit dame refusé', 'Italian Game': 'Partie italienne', 'English Opening': 'Ouverture anglaise',
  "King's Gambit Accepted": 'Gambit du roi accepté', "King's Gambit Declined": 'Gambit du roi refusé', "King's Gambit": 'Gambit du roi',
  "King's Indian Defense": 'Défense est-indienne', 'Caro-Kann Defense': 'Défense Caro-Kann', 'Nimzo-Indian Defense': 'Défense nimzo-indienne',
  "Queen's Pawn Game": 'Début du pion dame', 'Semi-Slav Defense': 'Défense semi-slave', 'Dutch Defense': 'Défense hollandaise',
  'Benoni Defense': 'Défense Benoni', "Queen's Gambit Accepted": 'Gambit dame accepté', 'Grünfeld Defense': 'Défense Grünfeld',
  "Queen's Indian Defense": 'Défense ouest-indienne', 'Alekhine Defense': 'Défense Alekhine', 'Scotch Game': 'Partie écossaise',
  'Indian Defense': 'Défense indienne', 'Slav Defense': 'Défense slave', "Petrov's Defense": 'Défense Petrov (russe)',
  'Four Knights Game': 'Partie des quatre cavaliers', 'Zukertort Opening': 'Ouverture Zukertort (1.Cf3)', 'Pirc Defense': 'Défense Pirc',
  'Modern Defense': 'Défense moderne', 'Scandinavian Defense': 'Défense scandinave', 'Philidor Defense': 'Défense Philidor',
  'Vienna Game': 'Partie viennoise', "Bishop's Opening": 'Ouverture du fou', 'Catalan Opening': 'Ouverture catalane',
  'Bogo-Indian Defense': 'Défense bogo-indienne', 'Benko Gambit': 'Gambit Benko', 'London System': 'Système de Londres',
  'Ponziani Opening': 'Ouverture Ponziani', 'Englund Gambit': 'Gambit Englund', 'Two Knights Defense': 'Défense des deux cavaliers',
  'Réti Opening': 'Ouverture Réti', 'Owen Defense': 'Défense Owen', 'Budapest Gambit': 'Gambit de Budapest', "King's Pawn Game": 'Début du pion roi',
  'Center Game': 'Partie du centre', 'Danish Gambit': 'Gambit danois', 'Latvian Gambit': 'Gambit letton', 'Elephant Gambit': 'Gambit de l’éléphant',
  'Trompowsky Attack': 'Attaque Trompowsky', 'Old Indian Defense': 'Vieille défense indienne', 'Nimzo-Larsen Attack': 'Attaque Nimzo-Larsen',
  'Bird Opening': 'Ouverture Bird', 'Polish Opening': 'Ouverture polonaise (1.b4)', 'Hungarian Opening': 'Ouverture hongroise (1.g3)',
  'Torre Attack': 'Attaque Torre', 'Colle System': 'Système Colle', 'Tarrasch Defense': 'Défense Tarrasch', 'Blackmar-Diemer Gambit': 'Gambit Blackmar-Diemer',
  'Philidor Defense': 'Défense Philidor', 'Rat Defense': 'Défense du rat', 'Nimzowitsch Defense': 'Défense Nimzowitsch', 'Van Geet Opening': 'Ouverture Van Geet (1.Cc3)',
  "Queen's Gambit": 'Gambit dame', "King's Indian Attack": 'Attaque est-indienne (KIA)', 'Three Knights Opening': 'Partie des trois cavaliers',
  "King's Pawn Opening": 'Début du pion roi (1.e4)', "King's Knight Opening": 'Ouverture du cavalier roi', "Queen's Pawn": 'Pion dame',
  "Queen's Indian Accelerated": 'Défense ouest-indienne accélérée', "Pseudo Queen's Indian Defense": 'Pseudo-défense ouest-indienne',
  'Vienna Gambit': 'Gambit viennois', 'English Defense': 'Défense anglaise', 'Polish Defense': 'Défense polonaise', 'Czech Defense': 'Défense tchèque',
  'Mexican Defense': 'Défense mexicaine', 'Australian Defense': 'Défense australienne', 'Portuguese Opening': 'Ouverture portugaise',
  'Irish Gambit': 'Gambit irlandais', 'Basque Opening': 'Ouverture basque', 'English Orangutan': 'Orang-outan anglais (1.b4)',
  'Hippopotamus Defense': 'Défense hippopotame', 'Kangaroo Defense': 'Défense kangourou', 'Lion Defense': 'Défense du lion',
  'Vulture Defense': 'Défense du vautour', 'Pterodactyl Defense': 'Défense ptérodactyle', 'Amazon Attack': 'Attaque amazone',
  'East Indian Defense': 'Défense indienne orientale', 'Slav Indian': 'Slave-indienne', 'St. George Defense': 'Défense Saint-Georges',
  'Fried Fox Defense': 'Défense du renard frit', 'Canard Opening': 'Ouverture du canard', 'Lasker Simul Special': 'Spéciale de Lasker en simultanée',
  'Creepy Crawly Formation': 'Formation « Creepy Crawly »',
};
// nom anglais générique « Grob Opening » → « Ouverture Grob » (genre pour accorder « accepté(e) »)
const TETES = { Defense: 'Défense', Opening: 'Ouverture', Game: 'Partie', Attack: 'Attaque', Formation: 'Formation', Gambit: 'Gambit', Countergambit: 'Contre-gambit', System: 'Système' };
const FEMININ = /^(Défense|Ouverture|Partie|Attaque|Formation|Pseudo-défense|Vieille défense)/;
/** Coups dans un nom (« with Bf5 ») en notation française : « avec Ff5 ». */
const coupsFr = (t) => t.replace(/\b([KQRBN])(?=x?[a-h]?[1-8]?x?[a-h][1-8])/g, (p) => ({ K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' })[p]);

/** « Najdorf Variation » → « variante Najdorf », « with e3 » → « avec e3 ». */
function varianteFr(v) {
  if (v.startsWith('with ')) return `avec ${varianteFr(v.slice(5))}`;
  let t = v;
  for (const [en, fr] of Object.entries(MOTS)) if (en.includes(' ')) t = t.replace(en, fr);
  const mots = t.split(' ');
  const dernier = mots.at(-1);
  if (['Variation', 'Attack', 'Gambit', 'System', 'Defense', 'Line', 'Countergambit', 'Opening', 'Game'].includes(dernier) && mots.length > 1) {
    return coupsFr(`${MOTS[dernier]} ${mots.slice(0, -1).map((m) => MOTS[m] || m).join(' ')}`);
  }
  return coupsFr(mots.map((m) => MOTS[m] || m).join(' '));
}

/** Nom de famille en français : table, puis « X, with Y », « X Accepted », « X Defense »… */
function familleFr(nom) {
  if (FAMILLES_FR[nom]) return FAMILLES_FR[nom];
  const [base, ...suite] = nom.split(', ');
  if (suite.length) return [familleFr(base), ...suite.map(varianteFr)].join(', ');
  const m = nom.match(/^(.+) (Accepted|Declined)$/);
  if (m) {
    const b = familleFr(m[1]);
    return `${b} ${m[2] === 'Accepted' ? 'accepté' : 'refusé'}${FEMININ.test(b) ? 'e' : ''}`;
  }
  const mots = nom.split(' ');
  const tete = TETES[mots.at(-1)];
  if (tete && mots.length > 1) return `${tete} ${mots.slice(0, -1).join(' ').replace(/'s$/, '')}`;
  return nom;
}

export function nomFrancais(nom) {
  const [fam, ...reste] = nom.split(': ');
  const famFr = familleFr(fam);
  if (!reste.length) return famFr;
  return `${famFr} : ${reste.join(': ').split(', ').map(varianteFr).join(', ')}`;
}

// ---------- chargement du catalogue ----------
let LIGNES = null, FAMILLES = null, EVALS = null, FICHES = null, NOM_PAR_CLE = null;
const arbres = new Map();

function charger() {
  if (LIGNES) return;
  LIGNES = [];
  for (const f of 'abcde') {
    for (const l of SOURCE.tsv(f).split('\n').slice(1)) {
      const [eco, nom, pgn] = l.split('\t');
      if (!pgn) continue;
      const c = new Chess();
      const coups = [];
      for (const san of pgn.replace(/\d+\.(\.\.)?/g, ' ').trim().split(/\s+/)) {
        const m = c.move(san);
        coups.push({ san: m.san, uci: m.from + m.to + (m.promotion || ''), fen: c.fen() });
      }
      LIGNES.push({ eco, nom: nom.trim(), famille: nom.split(':')[0].trim(), coups });
    }
  }
  FAMILLES = new Map();
  for (const l of LIGNES) {
    const id = slug(l.famille);
    const f = FAMILLES.get(id) || { id, nom: l.famille, nomFr: familleFr(l.famille), lignes: [], ecos: new Set() };
    f.lignes.push(l); f.ecos.add(l.eco);
    FAMILLES.set(id, f);
  }
  for (const [sys, fr] of Object.entries(SYSTEMES)) {
    const lignes = LIGNES.filter((l) => l.nom.includes(sys));
    if (lignes.length) FAMILLES.set(slug(sys), { id: slug(sys), nom: sys, nomFr: fr, lignes, ecos: new Set(lignes.map((l) => l.eco)), systeme: true });
  }
  // reconnaissance d'une partie par ses coups : position → variante nommée qui s'y termine (la plus précise)
  NOM_PAR_CLE = new Map();
  for (const l of LIGNES) {
    const cle = cleFen(l.coups.at(-1).fen);
    const ex = NOM_PAR_CLE.get(cle);
    if (!ex || l.nom.length > ex.nom.length) NOM_PAR_CLE.set(cle, l);
  }
  for (const f of FAMILLES.values()) {
    const base = f.lignes.reduce((a, b) => (b.coups.length < a.coups.length ? b : a));
    f.base = base;
    // l'ouverture « appartient » au camp qui fait le choix : d'après le nom (« Défense » → noirs ;
    // « Partie / Ouverture / Attaque / Système » → blancs), sinon le camp qui joue le coup qui la définit
    const parite = base.coups.length % 2 === 1 ? 'w' : 'b';
    f.camp = /\b(Defense|Defence)\b/.test(f.nom) ? 'b' : /\b(Game|Opening|Attack|System)\b/.test(f.nom) ? 'w' : parite;
    f.ecoMin = [...f.ecos].sort()[0]; f.ecoMax = [...f.ecos].sort().at(-1);
  }
  EVALS = SOURCE.evals() || {};
  FICHES = SOURCE.fiches() || {};
}

/** Toutes les positions du catalogue (pour la vérification par le moteur). */
export function toutesLesPositions() {
  charger();
  const m = new Map([[cleFen(new Chess().fen()), new Chess().fen()]]);
  for (const l of LIGNES) for (const c of l.coups) m.set(cleFen(c.fen), c.fen);
  return m;
}

const cp = (e) => (!e ? null : e.mate !== undefined ? Math.sign(e.mate) * (2000 - Math.abs(e.mate)) : e.cp);

/** Arbre d'une famille : chaque nœud = un coup théorique, avec ses suites, son nom et l'avis du moteur. */
let dateEvals = 0;
/** Si la vérification par le moteur a progressé, on recharge les évaluations. */
function rafraichirEvals() {
  const m = SOURCE.dateEvals?.() ?? 1;
  if (m !== dateEvals) { dateEvals = m; EVALS = SOURCE.evals() || {}; arbres.clear(); }
}
export function arbre(id) {
  charger();
  rafraichirEvals();
  if (arbres.has(id)) return arbres.get(id);
  const f = FAMILLES.get(id);
  if (!f) return null;
  const depart = new Chess().fen();
  const racine = { san: null, uci: null, fen: depart, ply: 0, enfants: [], poids: 0, noms: [] };
  for (const l of f.lignes) {
    let n = racine;
    n.poids++;
    l.coups.forEach((c, i) => {
      let e = n.enfants.find((x) => x.uci === c.uci);
      if (!e) { e = { san: c.san, uci: c.uci, fen: c.fen, ply: i + 1, enfants: [], poids: 0, noms: [] }; n.enfants.push(e); }
      e.poids++;
      if (i === l.coups.length - 1) e.noms.push({ eco: l.eco, nom: l.nom, nomFr: nomFrancais(l.nom) });
      n = e;
    });
  }
  // avis du moteur sur chaque coup : perte (centipions) par rapport au meilleur coup de la position
  const noter = (n) => {
    const ev = EVALS[cleFen(n.fen)];
    const traitBlanc = n.fen.split(' ')[1] === 'w';
    if (ev) n.eval = traitBlanc ? cp(ev) : -cp(ev); // point de vue des blancs
    if (ev?.best) n.meilleur = ev.best;
    n.enfants.sort((a, b) => b.poids - a.poids);
    for (const e of n.enfants) {
      const evP = EVALS[cleFen(n.fen)], evE = EVALS[cleFen(e.fen)];
      if (evP && evE) {
        const perte = cp(evP) + cp(evE); // meilleur (camp au trait) − score après le coup
        e.perte = Math.max(0, Math.round(perte));
        e.verdict = e.uci === evP.best || perte < 60 ? 'bon' : perte < 150 ? 'douteux' : 'mauvais';
      }
      noter(e);
    }
  };
  noter(racine);
  // fiches liées : celle de la famille, et celles des systèmes nommés à l'intérieur (ex. « London System »)
  const fiches = {};
  if (FICHES[f.nom]) fiches[f.nom] = { ...FICHES[f.nom], titre: f.nomFr }; // la fiche de l'ouverture elle-même d'abord
  for (const [k, v] of Object.entries(FICHES)) if (!fiches[k] && f.lignes.some((l) => l.nom.includes(k))) fiches[k] = { ...v, titre: familleFr(k) };
  const res = { ...resumeFamille(f), fiche: FICHES[f.nom] || null, fiches, racine };
  res.notes = notes(res);
  arbres.set(id, res);
  return res;
}

function resumeFamille(f) {
  const fin = f.base.coups.at(-1);
  const ev = EVALS[cleFen(fin.fen)];
  const traitBlanc = fin.fen.split(' ')[1] === 'w';
  return {
    id: f.id, nom: f.nom, nomFr: f.nomFr, camp: f.camp, systeme: !!f.systeme, eco: f.ecoMin === f.ecoMax ? f.ecoMin : `${f.ecoMin}–${f.ecoMax}`,
    variantes: f.lignes.length, coupsBase: f.base.coups.map((c) => c.san),
    profondeur: Math.max(...f.lignes.map((l) => l.coups.length)),
    eval: ev ? (traitBlanc ? cp(ev) : -cp(ev)) : null,
    fiche: !!FICHES[f.nom] || Object.keys(FICHES).some((k) => f.lignes.some((l) => l.nom.includes(k))),
  };
}

/**
 * Notes d'une ouverture, du point de vue du camp qui la choisit.
 * - Efficacité (1 à 5) : évaluation Stockfish moyenne en FIN de variante théorique (pondérée par la
 *   fréquence des variantes), comparée à une ouverture « normale » (+0,25 pour les blancs, −0,35 pour
 *   les noirs : les blancs ont toujours un petit avantage), pénalisée par la part de coups douteux.
 * - Difficulté (1 à 5) : nombre de positions à connaître (là où c'est à toi de jouer), longueur moyenne
 *   des variantes, et dispersion des évaluations (ouverture tranchante / tactique).
 */
export function notes(a) {
  const signe = a.camp === 'w' ? 1 : -1;
  let somme = 0, poids = 0, feuilles = [], aConnaitre = 0, coupsMoi = 0, douteux = 0, profondeurs = 0, nbFeuilles = 0;
  const parcours = (n) => {
    const aMoi = n.fen.split(' ')[1] === a.camp;
    if (aMoi && n.enfants.length) aConnaitre++;
    if (!n.enfants.length) {
      nbFeuilles++; profondeurs += n.ply;
      if (n.eval != null) {
        const v = Math.max(-300, Math.min(300, signe * n.eval));
        somme += v * n.poids; poids += n.poids; feuilles.push(v);
      }
    }
    for (const e of n.enfants) {
      if (aMoi) { coupsMoi++; if (e.verdict && e.verdict !== 'bon') douteux++; }
      parcours(e);
    }
  };
  parcours(a.racine);
  const moyenne = poids ? somme / poids : null;
  const fracDouteux = coupsMoi ? douteux / coupsMoi : 0;
  const par = a.camp === 'w' ? 25 : -35;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const efficacite = moyenne == null ? null : Math.round(clamp(3 + ((moyenne - par) / 100) * 4 - fracDouteux * 4, 1, 5) * 2) / 2;
  const m = feuilles.length ? feuilles.reduce((x, y) => x + y, 0) / feuilles.length : 0;
  const dispersion = feuilles.length ? Math.sqrt(feuilles.reduce((x, y) => x + (y - m) ** 2, 0) / feuilles.length) : 0;
  const profMoy = nbFeuilles ? profondeurs / nbFeuilles : 0;
  // difficulté lisible : d'abord le nombre de positions à connaître, +1 si très tranchante ou très longue
  let difficulte = aConnaitre <= 10 ? 1 : aConnaitre <= 30 ? 2 : aConnaitre <= 80 ? 3 : aConnaitre <= 200 ? 4 : 5;
  if (dispersion > 110 || profMoy > 16) difficulte = Math.min(5, difficulte + 1);
  return {
    efficacite, difficulte,
    detail: { evalFin: moyenne == null ? null : Math.round(moyenne), coupsDouteux: Math.round(fracDouteux * 100), positions: aConnaitre, longueur: Math.round(profMoy / 2), dispersion: Math.round(dispersion) },
  };
}

let notesCache = null;
export function familles() {
  charger();
  rafraichirEvals();
  if (!notesCache || notesCache.date !== dateEvals) {
    // notes précalculées (app iPhone : évite de construire les 151 arbres à la première visite)
    const pre = SOURCE.notes?.() || {};
    notesCache = { date: dateEvals, notes: new Map([...FAMILLES.keys()].map((id) => [id, pre[id] || notes(arbre(id))])) };
  }
  return [...FAMILLES.values()].map((f) => ({ ...resumeFamille(f), notes: notesCache.notes.get(f.id) })).sort((a, b) => b.variantes - a.variantes);
}

/**
 * Ouverture d'une partie, reconnue par ses COUPS (indépendant des noms chess.com) :
 * on rejoue les 40 premiers demi-coups et on garde la dernière variante nommée atteinte.
 * Renvoie { familles: [id…], nom } — la famille, plus les systèmes concernés (ex. Système de Londres).
 */
export function ouverturesDePartie(pgn) {
  charger();
  if (!pgn) return null;
  let hist;
  try { const c = new Chess(); c.loadPgn(pgn); hist = c.history(); } catch { return null; }
  const c = new Chess();
  let trouve = null;
  for (const san of hist.slice(0, 40)) {
    try { c.move(san); } catch { break; }
    const l = NOM_PAR_CLE.get(cleFen(c.fen()));
    if (l) trouve = l;
  }
  if (!trouve) return null;
  const ids = [slug(trouve.famille)];
  for (const sys of Object.keys(SYSTEMES)) if (trouve.nom.includes(sys)) ids.unshift(slug(sys));
  return { familles: ids, nom: trouve.nom };
}

/** Famille d'une partie chess.com (d'après le lien ECO : « Philidor-Defense-Hanham… » → philidor-defense). */
export function familleDeLien(ecoUrl) {
  charger();
  if (!ecoUrl) return null;
  const s = slug(decodeURIComponent(ecoUrl.split('/').pop()).replace(/-\d.*$/, ''));
  let best = null;
  for (const id of FAMILLES.keys()) if ((s === id || s.startsWith(id + '-')) && (!best || id.length > best.length)) best = id;
  return best;
}

// ---------- révision espacée (boîtes de Leitner) ----------
const INTERVALLES_J = [0, 1, 3, 7, 14, 30, 60];
export function initialiserRevision(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS ouv_revision (
    famille TEXT, camp TEXT, cle TEXT, boite INTEGER DEFAULT 0, prochaine INTEGER, reussites INTEGER DEFAULT 0, echecs INTEGER DEFAULT 0,
    PRIMARY KEY (famille, camp, cle))`);
  return {
    noter(famille, camp, resultats) {
      const lire = db.prepare('SELECT * FROM ouv_revision WHERE famille = ? AND camp = ? AND cle = ?');
      const ecrire = db.prepare(`INSERT INTO ouv_revision (famille, camp, cle, boite, prochaine, reussites, echecs) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(famille, camp, cle) DO UPDATE SET boite = excluded.boite, prochaine = excluded.prochaine, reussites = excluded.reussites, echecs = excluded.echecs`);
      for (const { cle, reussi } of resultats || []) {
        const r = lire.get(famille, camp, cle) || { boite: 0, reussites: 0, echecs: 0 };
        const boite = reussi ? Math.min(INTERVALLES_J.length - 1, r.boite + 1) : 0;
        ecrire.run(famille, camp, cle, boite, Date.now() + INTERVALLES_J[boite] * 86400000, r.reussites + (reussi ? 1 : 0), r.echecs + (reussi ? 0 : 1));
      }
    },
    etat(famille, camp) {
      return db.prepare('SELECT cle, boite, prochaine, reussites, echecs FROM ouv_revision WHERE famille = ? AND camp = ?').all(famille, camp);
    },
    resume() {
      const maintenant = Date.now();
      return db.prepare(`SELECT famille, camp, count(*) n, sum(prochaine <= ?) dues, sum(boite >= 3) sues FROM ouv_revision GROUP BY famille, camp`).all(maintenant);
    },
  };
}
