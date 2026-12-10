// Le coach : une phrase courte et claire sur chaque coup, avec le vocabulaire des échecs
// (fourchette, clouage, enfilade, attaque à la découverte, pièce en prise, mat du couloir…).
// Tout est calculé ici, sans Internet : on rejoue les lignes du moteur déjà calculées pendant
// l'analyse et on reconnaît les motifs sur l'échiquier ; les phrases viennent de la banque ci-dessous.
// Utilisé uniquement APRÈS la partie (revue) et dans les problèmes.
import { Chess } from './lib/chess.js';
import { sanFr, expliquerMeilleur } from './explications.js';

// ---------------------------------------------------------------------------------------------
// Vocabulaire
// ---------------------------------------------------------------------------------------------
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const LE = { p: 'le pion', n: 'le cavalier', b: 'le fou', r: 'la tour', q: 'la dame', k: 'le roi' };
const TON = { p: 'ton pion', n: 'ton cavalier', b: 'ton fou', r: 'ta tour', q: 'ta dame', k: 'ton roi' };
const SON = { p: 'son pion', n: 'son cavalier', b: 'son fou', r: 'sa tour', q: 'sa dame', k: 'son roi' };
const UN = { p: 'un pion', n: 'un cavalier', b: 'un fou', r: 'une tour', q: 'la dame', k: 'le roi' };
const DU = { p: 'du pion', n: 'du cavalier', b: 'du fou', r: 'de la tour', q: 'de la dame', k: 'du roi' };
const FOURCHETTE = { p: 'fourchette de pion', n: 'fourchette de cavalier', b: 'double attaque du fou', r: 'double attaque de la tour', q: 'double attaque de la dame', k: 'double attaque du roi' };
const adv = (c) => (c === 'w' ? 'b' : 'w');
const avecCase = (noms, t, sq) => `${noms[t]} ${t === 'k' ? '' : `en ${sq}`}`.trim();
const liste = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} et ${xs.at(-1)}`);

/** Matériel perdu / gagné, en mots. */
export function nomMateriel(d, qualite = false) {
  return d >= 8 ? 'la dame' : d >= 5 ? 'une tour' : d >= 4 ? 'une pièce et un pion' : d === 2 ? (qualite ? 'la qualité' : 'deux pions')
    : d >= 3 ? 'une pièce' : d >= 1.5 ? 'deux pions' : d >= 1 ? 'un pion' : null;
}

// ---------------------------------------------------------------------------------------------
// Banque de phrases : plusieurs tournures par situation (choisies selon le coup, pour varier)
// {c} = coup joué, {m} = meilleur coup, {r} = réplique de l'adversaire, {p}/{q} = pièces, {g} = gain/perte,
// {n} = nombre de coups, {s} = suite de coups, {e1}/{e2} = évaluations, {o} = ouverture, {x} = motif
// ---------------------------------------------------------------------------------------------
export const PHRASES = {
  // ----- coups bons -----
  force: ['{c} est forcé : c’est le seul coup légal.', '{c} est forcé, il n’y avait pas d’autre coup possible.', 'Pas le choix : {c} est le seul coup légal.'],
  theorique: ['{c} : coup de la théorie{o}.', '{c} suit la théorie{o}.', '{c} est un coup de l’ouverture, bien joué{o}.'],
  seulBon: ['{c} est le seul bon coup ! Tous les autres coups {g}.', 'Très fort : {c} était le seul coup qui {g2}.', '{c} ! Le seul coup qui tient : les autres {g}.'],
  brillant: ['{c} !! Sacrifice brillant : la pièce offerte ne peut pas être prise sans dommage.', '{c} !! Un sacrifice correct, l’adversaire ne peut pas profiter du cadeau.', 'Brillant ! {c} donne du matériel, mais l’adversaire ne peut pas l’accepter.'],
  meilleur: ['{c} est le meilleur coup.', '{c} : c’est exactement le coup du moteur.', 'Parfait, {c} est le meilleur coup.', '{c} est le coup le plus précis.'],
  excellent: ['{c} est très bien.', '{c} : très bon coup.', '{c} est un très bon choix.'],
  bon: ['{c} est un bon coup.', '{c} est correct.', '{c} se joue, c’est un bon coup.'],
  // ce que fait un bon coup (complément)
  faitMat: ['et fait mat !', 'et c’est mat !'],
  faitMatType: ['et fait {x} !'],
  fourchetteMoi: ['C’est une {x} : {p} attaque {q} en même temps.', '{X} : {p} attaque à la fois {q}.'],
  enfiladeMoi: ['C’est une enfilade : {p} attaque {q}, et derrière se trouve {r}.', 'Enfilade : {q} doit bouger, et {r}, derrière, tombe.'],
  clouageMoi: ['Ce coup cloue {q} sur {r}.', 'Clouage : {q} ne peut plus bouger sans exposer {r}.'],
  clouageAbsMoi: ['Ce coup cloue {q} sur le roi adverse.', 'Clouage absolu : {q} ne peut plus quitter la ligne du roi.'],
  decouverteMoi: ['Attaque à la découverte : en bougeant, {p} libère la ligne de {r} qui attaque {q}.', 'C’est une attaque à la découverte sur {q}.'],
  echecDecouverteMoi: ['Échec à la découverte : {r} donne échec en même temps que {p} bouge.', 'Échec à la découverte !'],
  echecDoubleMoi: ['Échec double : le roi adverse doit bouger.', 'Un échec double, le roi est obligé de se déplacer.'],
  prise: ['Il prend {q}.', 'Il gagne {q}.'],
  echange: ['Il échange {q}.', 'C’est un échange.'],
  promotion: ['Le pion va à dame !', 'Promotion en dame.'],
  roque: ['Le roi est mis à l’abri.', 'Le roque met le roi en sécurité et active la tour.'],
  developpe: ['Il développe une pièce.', 'Une pièce de plus entre en jeu.'],
  centre: ['Il prend le centre.', 'Il occupe le centre.'],
  attaque: ['Il attaque {q}.', 'Il menace {q}.'],
  protege: ['Il protège {q}, qui était en danger.', 'Il met {q} hors de danger.'],
  fuite: ['Il met {q} à l’abri.', '{q} se met hors de portée.'],
  echec: ['Il donne échec.'],
  echecAttaque: ['Il donne échec et attaque {q}.', 'Échec, avec une menace sur {q}.'],
  colonneOuverte: ['La tour prend la colonne ouverte.', 'La tour s’installe sur la colonne ouverte.'],

  // ----- coups faibles : conséquence -----
  permetMat: ['{c} permet à l’adversaire de faire mat en {n}.', 'Attention : après {c}, l’adversaire a un mat en {n}.', '{c} laisse un mat en {n} à l’adversaire.'],
  permetMat1: ['{c} permet un mat immédiat : {r}.', '{c} ? L’adversaire fait mat tout de suite avec {r}.', 'Après {c}, {r} est mat.'],
  pat: ['{c} fait pat : la partie est nulle alors que tu gagnais !', 'Attention au pat : après {c}, l’adversaire n’a plus de coup légal et c’est nulle.'],
  perd: ['{c} te fait perdre {g}.', '{c} perd {g}.', 'Avec {c}, tu perds {g}.', '{c} coûte {g}.'],
  perdFinale: ['{c} permet à l’adversaire de finir par gagner {g}.', 'Après {c}, l’adversaire finit par gagner {g}.'],
  // ----- coups faibles : pourquoi (motif de la réplique) -----
  pqEnPrise: ['{c} laisse {p} en prise : {r}.', 'Après {c}, plus rien ne protège {p} : {r}.', '{c} met {p} en prise ({r}).'],
  pqDefenseur: ['En jouant {c}, {p} ne protège plus {q} : {r}.', '{c} retire la protection de {q} : {r}.', '{p} défendait {q} ; après {c}, {r} en profite.'],
  pqFourchette: ['{c} permet une {x} : après {r}, {p} attaque {q}.', 'Après {r}, {p} fait une {x} sur {q}.', '{c} ? {r} est une {x} : {q} sont attaqués en même temps.'],
  pqEnfilade: ['{c} permet une enfilade : {r} attaque {q}, et {s} derrière tombe ensuite.', 'Après {c}, {r} fait une enfilade : {q} doit bouger et {s} est perdu.'],
  pqClouage: ['{r} cloue {q} sur {s}.', '{c} permet {r}, qui cloue {q} sur {s}.'],
  pqClouageAbs: ['{r} cloue {q} sur ton roi.', '{c} permet {r} : clouage de {q} sur le roi.'],
  pqDecouverte: ['{c} permet une attaque à la découverte : {r} libère {p} qui attaque {q}.', 'Après {r}, attaque à la découverte sur {q}.'],
  pqEchecDecouverte: ['{c} permet un échec à la découverte avec {r}.', 'Après {r}, échec à la découverte : tu ne peux pas tout parer.'],
  pqEchecDouble: ['{c} permet un échec double ({r}).', 'Après {r}, échec double : ton roi doit bouger et tu perds du matériel.'],
  pqMauvaisEchange: ['Tu donnes {p} pour {q} : {r} reprend.', '{c} échange {p} contre seulement {q} ({r}).', 'Mauvais échange : {p} contre {q}, après {r}.'],
  pqNonSauve: ['{c} ne règle pas la menace sur {p} : {r}.', 'Il fallait d’abord mettre {p} à l’abri : {r}.', '{p} reste en prise après {c} : {r}.'],
  pqPromotion: ['{c} laisse passer le pion adverse : il va à dame.', 'Après {c}, l’adversaire promeut son pion.'],
  pqSuite: ['L’adversaire gagne {g} : {s}.', 'La suite le montre : {s}.'],
  pqMatSuite: ['La suite : {s}.', 'Par exemple : {s}.'],
  pqMatType: ['C’est un {x}.', 'Le mat est un {x}.'],
  // ----- coups faibles sans perte de matériel immédiate (positionnel) -----
  imprecision: ['{c} est une imprécision : ta position passe de {e1} à {e2}.', '{c} est un peu moins précis ({e1} → {e2}).', '{c} n’est pas le plus précis : {e1} → {e2}.'],
  erreurPos: ['{c} est une erreur : ta position passe de {e1} à {e2}.', '{c} gâche une bonne partie de ton avantage ({e1} → {e2}).', 'Erreur : après {c}, ta position passe de {e1} à {e2}.'],
  gaffePos: ['{c} est une gaffe : ta position s’effondre ({e1} → {e2}).', '{c} ?? Grosse erreur : {e1} → {e2}.'],
  manque: ['L’adversaire venait de faire une faute, mais {c} ne la punit pas.', '{c} laisse passer l’occasion : l’adversaire venait de se tromper.', 'Occasion manquée : après la faute adverse, {c} ne profite pas du cadeau.'],
  // indices positionnels
  posRoque: ['Le roi bouge : tu perds le droit de roquer.', 'En bougeant le roi, tu ne pourras plus roquer.'],
  posRoqueAffaibli: ['Ce coup de pion affaiblit la protection de ton roi.', 'Avancer ce pion ouvre des cases autour de ton roi.'],
  posDameTot: ['Sortir la dame si tôt l’expose aux attaques des pièces adverses.', 'La dame sort trop tôt : l’adversaire va gagner du temps en l’attaquant.'],
  posBord: ['Un cavalier sur le bord est moins actif (« cavalier au bord, cavalier mort »).', 'Sur le bord, le cavalier contrôle moins de cases.'],
  posDeveloppement: ['Pense à sortir tes pièces avant de lancer une action.', 'Le développement est en retard : sors d’abord tes cavaliers et tes fous.'],
  pqReponse: ['L’adversaire répond {s} et prend le dessus.', 'Réponse forte de l’adversaire : {s}.', 'Après {s}, c’est l’adversaire qui mène le jeu.'],
  posInitiative: ['Le coup laisse l’initiative à l’adversaire.', 'L’adversaire reprend l’initiative.', 'Ce coup est trop passif.'],

  // ----- le meilleur coup (ce qu’il aurait permis) -----
  mieuxMat: ['{m} aurait permis de faire mat{x}.', 'Il y avait mat avec {m}{x} !', '{m} matait{x}.'],
  mieuxMatN: ['{m} menait à un mat en {n}.', 'Avec {m}, tu avais un mat en {n}.'],
  mieuxFourchette: ['{m} faisait une {x} sur {q}{g}.', '{m} ! {x} sur {q}{g}.'],
  mieuxEnfilade: ['{m} faisait une enfilade sur {q}{g}.', '{m} : enfilade, {q}{g}.'],
  mieuxClouage: ['{m} clouait {q}{g}.', '{m} : clouage de {q}{g}.'],
  mieuxDecouverte: ['{m} faisait une attaque à la découverte{g}.', '{m} : attaque à la découverte{g}.'],
  mieuxGagne: ['{m} gagnait {g}.', 'Avec {m}, tu gagnais {g}.', '{m} permettait de gagner {g}.'],
  mieuxPrend: ['{m} prenait {q} gratuitement.', 'Il fallait prendre {q} avec {m}.'],
  mieuxEvite: ['{m} évitait cette perte.', 'Avec {m}, tu gardais ton matériel.', '{m} évitait de perdre du matériel.'],
  mieuxPerpetuel: ['{m} forçait la nulle par échec perpétuel.', 'Avec {m}, tu sauvais la partie par échecs perpétuels.'],
  mieuxRoque: ['{m} mettait ton roi à l’abri.', 'Il fallait roquer : {m}.'],
  mieuxDeveloppe: ['{m} développait une pièce{g}.', '{m} sortait une pièce{g}.'],
  mieuxAttaque: ['{m} attaquait {q}{g}.', '{m} menaçait {q}{g}.'],
  mieuxProtege: ['{m} protégeait {q}.', '{m} mettait {q} hors de danger.'],
  mieuxFuite: ['{m} mettait {q} à l’abri.', 'Avec {m}, {q} échappait à l’attaque.'],
  mieuxPosition: ['{m} gardait une meilleure position ({e1} au lieu de {e2}).', '{m} était plus précis ({e1} au lieu de {e2}).', 'Mieux : {m} ({e1} au lieu de {e2}).'],
  mieuxEquilibre: ['{m} maintenait l’équilibre ({e1} au lieu de {e2}).'],
  mieuxDegats: ['{m} limitait les dégâts ({e1} au lieu de {e2}).', '{m} résistait mieux ({e1} au lieu de {e2}).'],
  mieuxEncore: ['{m} était encore un peu plus précis.', 'Le moteur préférait {m}, de très peu.'],

  // ----- problèmes -----
  pbRate: ['✗ {c} n’est pas le bon coup.', '✗ Non, pas {c}.', '✗ {c} ne marche pas.'],
};

/** Choix d'une phrase : toujours la même pour un même coup, mais variée d'un coup à l'autre. */
let journal = null; // clés de phrases utilisées pendant un commentaire (→ motif pour l'explication orale)
function dire(cle, vars = {}, graine = '') {
  const choix = PHRASES[cle];
  if (!choix) return '';
  journal?.push({ cle, x: vars.x || '' });
  let h = 0;
  for (const ch of cle + graine) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const modele = choix[h % choix.length];
  const t = modele.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '')
    .replace(/ {2,}/g, ' ').replace(/ ([.,])/g, '$1').trim()
    .replace(/\bde le /g, 'du ').replace(/\bà le /g, 'au ').replace(/\bde les /g, 'des ');
  // majuscule en début de phrase, sauf si elle commence par un coup (« e4 », « exd5 »)
  const debutCoup = /^\{(c|m|r|s)\}/.test(modele);
  return debutCoup ? t : t.charAt(0).toUpperCase() + t.slice(1);
}

// ---------------------------------------------------------------------------------------------
// Lecture de l'échiquier
// ---------------------------------------------------------------------------------------------
const toutes = (c) => c.board().flat().filter(Boolean);
const roi = (c, couleur) => toutes(c).find((p) => p.type === 'k' && p.color === couleur)?.square;

/** Une pièce est en prise : attaquée et non défendue, ou attaquée par une pièce de moindre valeur. */
function enPrise(c, sq) {
  const p = c.get(sq);
  if (!p || p.type === 'k') return false;
  const att = c.attackers(sq, adv(p.color));
  if (!att.length) return false;
  const def = c.attackers(sq, p.color);
  return !def.length || Math.min(...att.map((s) => VAL[c.get(s).type])) < VAL[p.type];
}
const enPriseDe = (c, couleur) => new Set(toutes(c).filter((p) => p.color === couleur && enPrise(c, p.square)).map((p) => p.square));

/** Pièces adverses attaquées par la pièce en `sq` (roi compris : échec). */
function ciblesDe(c, sq) {
  const moi = c.get(sq)?.color;
  if (!moi) return [];
  return toutes(c).filter((p) => p.color !== moi && c.attackers(p.square, moi).includes(sq));
}

const DIRS = { b: [[1, 1], [1, -1], [-1, 1], [-1, -1]], r: [[1, 0], [-1, 0], [0, 1], [0, -1]] };
DIRS.q = [...DIRS.b, ...DIRS.r];
const versCase = (f, r) => (f >= 0 && f < 8 && r >= 0 && r < 8 ? 'abcdefgh'[f] + (r + 1) : null);

/** Clouages et enfilades créés par une pièce à longue portée en `sq`. */
function lignesDe(c, sq) {
  const p = c.get(sq);
  const res = [];
  if (!p || !DIRS[p.type]) return res;
  for (const [df, dr] of DIRS[p.type]) {
    let f = 'abcdefgh'.indexOf(sq[0]) + df, r = +sq[1] - 1 + dr;
    const vus = [];
    while (versCase(f, r) && vus.length < 2) {
      const q = c.get(versCase(f, r));
      if (q) vus.push({ ...q, square: versCase(f, r) });
      f += df; r += dr;
    }
    if (vus.length < 2) continue;
    const [a, b] = vus;
    if (a.color === p.color || b.color === p.color) continue;
    if (a.type === 'p' && b.type !== 'k') continue; // un pion cloué sur une pièce : sans grand intérêt
    if (b.type === 'k' && a.type !== 'k' && a.type !== 'p') res.push({ type: 'clouageAbs', devant: a, derriere: b });
    else if (a.type !== 'k' && b.type !== 'k' && VAL[b.type] > VAL[a.type] && VAL[b.type] >= 5 && VAL[a.type] < VAL[p.type] + 3) res.push({ type: 'clouage', devant: a, derriere: b });
    else if ((a.type === 'k' || VAL[a.type] > VAL[p.type]) && b.type !== 'k' && VAL[b.type] >= 3 && (VAL[b.type] >= VAL[p.type] || !c.attackers(b.square, b.color).length)) {
      res.push({ type: 'enfilade', devant: a, derriere: b });
    }
  }
  return res;
}

/** Type de mat (position où le camp au trait est mat). */
function typeMat(c) {
  if (!c.isCheckmate()) return null;
  const camp = c.turn();
  const k = roi(c, camp);
  const echecs = c.attackers(k, adv(camp));
  const f = 'abcdefgh'.indexOf(k[0]), r = +k[1] - 1;
  const voisins = [];
  for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) if (df || dr) { const s = versCase(f + df, r + dr); if (s) voisins.push(s); }
  if (echecs.length === 1 && c.get(echecs[0]).type === 'n' && voisins.every((s) => c.get(s)?.color === camp)) return 'mat à l’étouffée';
  const fond = camp === 'w' ? '1' : '8';
  if (k[1] === fond && echecs.length === 1 && 'rq'.includes(c.get(echecs[0]).type) && echecs[0][1] === fond) {
    const devant = voisins.filter((s) => s[1] !== fond);
    if (devant.every((s) => c.get(s)?.color === camp || c.attackers(s, adv(camp)).length > 0)) return 'mat du couloir';
  }
  if (echecs.length === 2) return 'mat par échec double';
  return null;
}

/**
 * Tout ce qu'un coup fait sur l'échiquier (du point de vue de celui qui le joue).
 * Renvoie { m, apres, mat, typeMat, pat, echec, echecDouble, fourchette, lignes, decouverte, capture,
 *           promotion, roque, menaces, protege, laisseEnPrise, defenseurRetire }.
 */
function lireCoup(fen, coup) {
  const avant = new Chess(fen);
  const apres = new Chess(fen);
  let m;
  try { m = typeof coup === 'string' ? apres.move({ from: coup.slice(0, 2), to: coup.slice(2, 4), promotion: coup[4] }) : apres.move(coup); } catch { return null; }
  const moi = m.color, lui = adv(moi);
  const r = { m, apres, moi };
  r.mat = apres.isCheckmate();
  r.typeMat = typeMat(apres);
  r.pat = apres.isStalemate();
  r.echec = apres.inCheck();
  const kAdv = roi(apres, lui);
  const donneurs = kAdv ? apres.attackers(kAdv, moi) : [];
  r.echecDouble = r.echec && donneurs.length >= 2;
  // fourchette : la pièce jouée attaque au moins deux cibles de valeur
  const cibles = ciblesDe(apres, m.to).filter((p) => p.type === 'k' || VAL[p.type] > VAL[m.piece] || (VAL[p.type] >= 3 && !apres.attackers(p.square, lui).length));
  if (cibles.length >= 2 && !enPrise(apres, m.to) || cibles.length >= 2 && cibles.some((p) => p.type === 'k')) r.fourchette = { piece: m.piece, cibles };
  r.lignes = lignesDe(apres, m.to);
  // attaque / échec à la découverte : une autre pièce attaque une cible de valeur grâce au départ de la pièce jouée
  for (const p of toutes(apres)) {
    if (p.color !== lui) continue;
    const nouveaux = apres.attackers(p.square, moi).filter((s) => s !== m.to && !avant.attackers(p.square, moi).includes(s));
    if (!nouveaux.length) continue;
    if (p.type === 'k') { r.decouverte = { echec: true, par: apres.get(nouveaux[0]).type, cible: p }; break; }
    if (VAL[p.type] >= 3 && enPrise(apres, p.square)) r.decouverte ??= { echec: false, par: apres.get(nouveaux[0]).type, cible: p };
  }
  r.capture = m.captured || null;
  r.promotion = m.promotion || null;
  r.roque = m.flags.includes('k') || m.flags.includes('q');
  // menaces nouvelles, pièces protégées, pièces laissées en prise
  const advAvant = enPriseDe(avant, lui), advApres = enPriseDe(apres, lui);
  r.menaces = [...advApres].filter((s) => !advAvant.has(s)).map((s) => ({ ...apres.get(s), square: s }));
  const miennesAvant = enPriseDe(avant, moi), miennesApres = enPriseDe(apres, moi);
  r.protege = [...miennesAvant].filter((s) => s !== m.from && !miennesApres.has(s)).map((s) => ({ ...apres.get(s), square: s }));
  if (miennesAvant.has(m.from) && !miennesApres.has(m.to)) r.protege.push({ type: m.piece, color: moi, square: m.to, fuite: true });
  r.menaceesAvant = miennesAvant;
  r.laisseEnPrise = [...miennesApres].filter((s) => !miennesAvant.has(s) || s === m.to).map((s) => ({ ...apres.get(s), square: s }));
  // défenseur retiré : une pièce que la pièce jouée protégeait devient en prise
  r.defenseurRetire = r.laisseEnPrise.find((p) => p.square !== m.to && avant.attackers(p.square, moi).includes(m.from)) || null;
  return r;
}

/** Joue une ligne UCI ; renvoie les coups (verbose), la variation de matériel pour `couleur` et la position finale. */
function jouer(fen, pv, couleur, max = 8) {
  const c = new Chess(fen);
  const mat0 = materiel(c, couleur);
  const coups = [];
  for (const u of (pv || []).slice(0, max + 2)) {
    if (coups.length >= max && !coups.at(-1)?.captured) break;
    let m;
    try { m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; }
    if (coups.length >= max && !m.captured) { c.undo(); break; }
    coups.push(m);
    if (c.isCheckmate()) break;
  }
  // « la qualité » : une tour perdue contre un fou ou un cavalier
  const pris = (camp) => coups.filter((x) => x.captured && x.color !== camp).map((x) => x.captured);
  const perdus = pris(couleur), gagnes = coups.filter((x) => x.captured && x.color === couleur).map((x) => x.captured);
  const delta = materiel(c, couleur) - mat0;
  const qualite = (delta === -2 && perdus.includes('r') && gagnes.some((t) => 'nb'.includes(t)))
    || (delta === 2 && gagnes.includes('r') && perdus.some((t) => 'nb'.includes(t)));
  return { coups, delta, chess: c, qualite };
}
function materiel(c, couleur) {
  let s = 0;
  for (const p of toutes(c)) if (p.type !== 'k') s += (p.color === couleur ? 1 : -1) * VAL[p.type];
  return s;
}

// évaluations (stockées du point de vue des blancs) → point de vue du joueur, en pions
const pointsPour = (e, moi) => (e?.mate !== undefined ? ((e.mate > 0) === (moi === 'w') ? 100 : -100) * (e.mate === 0 ? 0 : 1) : ((e?.cp || 0) * (moi === 'w' ? 1 : -1)) / 100);
function fmtEval(e, moi) {
  if (!e) return '?';
  if (e.mate !== undefined) return (e.mate > 0) === (moi === 'w') ? `mat en ${Math.abs(e.mate)}` : `mat en ${Math.abs(e.mate)} contre toi`;
  const v = pointsPour(e, moi);
  return `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1).replace('.', ',')}`;
}
const matContre = (e, moi) => e?.mate !== undefined && e.mate !== 0 && ((e.mate > 0) !== (moi === 'w'));
const matPour = (e, moi) => e?.mate !== undefined && e.mate !== 0 && ((e.mate > 0) === (moi === 'w'));

// ---------------------------------------------------------------------------------------------
// Pourquoi un coup est mauvais : on lit la réplique de l'adversaire
// ---------------------------------------------------------------------------------------------
/**
 * fenAvant : position avant mon coup ; uci : mon coup ; replique : meilleure suite de l'adversaire (UCI)
 * evApres : évaluation après mon coup (blancs) ; evAvant : évaluation avant (blancs, avec le meilleur coup)
 * Renvoie { titre, pourquoi, perte } ou null.
 */
function lirePunition(fenAvant, uci, replique, evApres, evAvant, graine) {
  const moi = new Chess(fenAvant).turn();
  const lu = lireCoup(fenAvant, uci);
  if (!lu) return null;
  const c = sanFr(lu.m.san);
  const v = { c };
  // pat alors qu'on gagnait
  if (lu.pat && pointsPour(evAvant, moi) > 2) return { titre: dire('pat', v, graine), ton: 'mauvais' };
  const fenApres = lu.apres.fen();
  const ligne = jouer(fenApres, replique, moi, 8);
  const r1 = ligne.coups[0];
  const vr = { ...v, r: r1 ? sanFr(r1.san) : '' };
  // mat contre moi
  if (matContre(evApres, moi)) {
    const n = Math.abs(evApres.mate);
    const fin = jouer(fenApres, replique, moi, 2 * n);
    const tm = typeMat(fin.chess);
    const titre = n === 1 ? dire('permetMat1', vr, graine) : dire('permetMat', { ...vr, n }, graine);
    const suite = fin.coups.map((x) => sanFr(x.san)).join(' ');
    return { titre, pourquoi: [tm ? dire('pqMatType', { x: tm }, graine) : '', n > 1 ? dire('pqMatSuite', { s: suite }, graine) : ''].filter(Boolean).join(' '), ton: 'mauvais' };
  }
  const perte = nomMateriel(-ligne.delta, ligne.qualite);
  // motif de la réplique
  let pourquoi = '';
  if (r1) {
    const lr = lireCoup(fenApres, r1);
    const pris = r1.captured ? lu.laisseEnPrise.find((p) => p.square === r1.to) : null;
    if (lr?.echecDouble) pourquoi = dire('pqEchecDouble', vr, graine);
    else if (lr?.fourchette) {
      pourquoi = dire('pqFourchette', { ...vr, x: FOURCHETTE[lr.fourchette.piece], p: LE[lr.fourchette.piece], q: liste(lr.fourchette.cibles.map((t) => avecCase(TON, t.type, t.square))) }, graine);
    } else if (lr?.decouverte?.echec) pourquoi = dire('pqEchecDecouverte', vr, graine);
    else if (lr?.lignes.find((l) => l.type === 'enfilade')) {
      const l = lr.lignes.find((x) => x.type === 'enfilade');
      pourquoi = dire('pqEnfilade', { ...vr, q: avecCase(TON, l.devant.type, l.devant.square), s: avecCase(TON, l.derriere.type, l.derriere.square) }, graine);
    } else if (lr?.lignes.find((l) => l.type === 'clouageAbs')) {
      const l = lr.lignes.find((x) => x.type === 'clouageAbs');
      pourquoi = dire('pqClouageAbs', { ...vr, q: avecCase(TON, l.devant.type, l.devant.square) }, graine);
    } else if (lr?.lignes.find((l) => l.type === 'clouage')) {
      const l = lr.lignes.find((x) => x.type === 'clouage');
      pourquoi = dire('pqClouage', { ...vr, q: avecCase(TON, l.devant.type, l.devant.square), s: TON[l.derriere.type] }, graine);
    } else if (lr?.decouverte) pourquoi = dire('pqDecouverte', { ...vr, p: LE[lr.decouverte.par], q: avecCase(TON, lr.decouverte.cible.type, lr.decouverte.cible.square) }, graine);
    else if (lu.m.captured && r1.captured === lu.m.piece && r1.to === lu.m.to && VAL[lu.m.piece] - VAL[lu.m.captured] >= 2) {
      // je prends, mais ma pièce est reprise : mauvais échange
      pourquoi = dire('pqMauvaisEchange', { ...vr, p: TON[lu.m.piece], q: UN[lu.m.captured] }, graine);
    } else if (pris && lu.defenseurRetire && pris.square === lu.defenseurRetire.square) {
      pourquoi = dire('pqDefenseur', { ...vr, p: TON[lu.m.piece], q: avecCase(TON, pris.type, pris.square) }, graine);
    } else if (pris) pourquoi = dire('pqEnPrise', { ...vr, p: avecCase(TON, pris.type, pris.square) }, graine);
    else if (r1.captured && VAL[r1.captured] >= 3 && r1.to !== lu.m.to && lu.menaceesAvant.has(r1.to)) {
      // la pièce était déjà menacée avant mon coup, et mon coup ne l'a pas sauvée
      pourquoi = dire('pqNonSauve', { ...vr, p: avecCase(TON, r1.captured, r1.to) }, graine);
    }
    else if (ligne.coups.some((x, k) => k % 2 === 0 && x.promotion)) pourquoi = dire('pqPromotion', vr, graine);
  }
  // grosse faute dont le pion perdu n'est qu'un détail : on préfère montrer l'évaluation et la réponse adverse
  const ecartPts = evAvant ? pointsPour(evAvant, moi) - pointsPour(evApres, moi) : 0;
  if (!pourquoi && ecartPts >= 2 && -ligne.delta < ecartPts / 2) return null;
  if (perte && -ligne.delta >= 1) {
    // la suite s'arrête dès que la perte est acquise (pas 8 coups quand 3 suffisent)
    const cc = new Chess(fenApres), m0 = materiel(cc, moi);
    let n = ligne.coups.length;
    for (let k = 0; k < ligne.coups.length; k++) {
      cc.move(ligne.coups[k]);
      if (materiel(cc, moi) - m0 <= ligne.delta && !(ligne.coups[k + 1]?.captured && ligne.coups[k + 1].to === ligne.coups[k].to)) { n = k + 1; break; }
    }
    const suite = ligne.coups.slice(0, n).map((x) => sanFr(x.san)).join(' ');
    // si la perte n'arrive qu'au bout d'une longue suite : « finit par gagner »
    const immediat = jouer(fenApres, replique, moi, 2);
    const titre = -immediat.delta >= 1 || pourquoi ? dire('perd', { ...vr, g: perte }, graine) : dire('perdFinale', { ...vr, g: perte }, graine);
    return { titre, pourquoi: pourquoi || dire('pqSuite', { g: perte, s: suite }, graine), perte, ton: 'mauvais' };
  }
  return pourquoi ? { titre: '', pourquoi, ton: 'mauvais' } : null;
}

/** Indice positionnel quand le coup ne perd pas de matériel. */
function indicePositionnel(fenAvant, lu) {
  const m = lu.m;
  const avant = new Chess(fenAvant);
  const nCoup = +fenAvant.split(' ')[5] || 1;
  const droits = (fen, camp) => { const d = fen.split(' ')[2]; return camp === 'w' ? /[KQ]/.test(d) : /[kq]/.test(d); };
  if (m.piece === 'k' && !lu.roque && droits(fenAvant, m.color) && !droits(lu.apres.fen(), m.color) && nCoup <= 25) return 'posRoque';
  const k = roi(avant, m.color);
  if (m.piece === 'p' && k && 'fgh'.includes(m.from[0]) && 'gh'.includes(k[0]) && Math.abs(+k[1] - +m.from[1]) <= 2 && !m.captured) return 'posRoqueAffaibli';
  if (m.piece === 'q' && nCoup <= 8 && !m.captured) return 'posDameTot';
  if (m.piece === 'n' && 'ah'.includes(m.to[0]) && !m.captured) return 'posBord';
  const fond = m.color === 'w' ? '1' : '8';
  const nonSorties = toutes(avant).filter((p) => p.color === m.color && 'nb'.includes(p.type) && p.square[1] === fond).length;
  if (nCoup <= 12 && nonSorties >= 3 && !'nb'.includes(m.piece) && !lu.roque && !m.captured) return 'posDeveloppement';
  return 'posInitiative';
}

/** Ce que fait un bon coup, en une phrase (ou ''). */
function cequeFait(lu, graine) {
  const m = lu.m;
  if (lu.mat) return lu.typeMat ? dire('faitMatType', { x: lu.typeMat }, graine) : dire('faitMat', {}, graine);
  const lui = adv(m.color);
  const NOMS_ADV = { p: 'le pion', n: 'le cavalier', b: 'le fou', r: 'la tour', q: 'la dame', k: 'le roi' };
  if (lu.echecDouble) return dire('echecDoubleMoi', {}, graine);
  if (lu.fourchette) return dire('fourchetteMoi', { x: FOURCHETTE[m.piece], X: FOURCHETTE[m.piece][0].toUpperCase() + FOURCHETTE[m.piece].slice(1), p: LE[m.piece], q: liste(lu.fourchette.cibles.map((t) => avecCase(NOMS_ADV, t.type, t.square))) }, graine);
  if (lu.decouverte?.echec) return dire('echecDecouverteMoi', { p: LE[m.piece], r: LE[lu.decouverte.par] }, graine);
  const enf = lu.lignes.find((l) => l.type === 'enfilade');
  if (enf) return dire('enfiladeMoi', { p: LE[m.piece], q: avecCase(NOMS_ADV, enf.devant.type, enf.devant.square), r: avecCase(NOMS_ADV, enf.derriere.type, enf.derriere.square) }, graine);
  const cla = lu.lignes.find((l) => l.type === 'clouageAbs');
  if (cla && !lu.echec) return dire('clouageAbsMoi', { q: avecCase(NOMS_ADV, cla.devant.type, cla.devant.square) }, graine);
  const clo = lu.lignes.find((l) => l.type === 'clouage');
  if (clo) return dire('clouageMoi', { q: avecCase(NOMS_ADV, clo.devant.type, clo.devant.square), r: NOMS_ADV[clo.derriere.type] }, graine);
  if (lu.decouverte) return dire('decouverteMoi', { p: LE[m.piece], r: LE[lu.decouverte.par], q: avecCase(NOMS_ADV, lu.decouverte.cible.type, lu.decouverte.cible.square) }, graine);
  if (lu.promotion) return dire('promotion', {}, graine);
  if (lu.capture) {
    const repris = lu.apres.attackers(m.to, lui).length > 0;
    return repris && VAL[lu.capture] === VAL[m.piece] ? dire('echange', { q: { q: 'les dames', r: 'les tours', n: 'les pièces', b: 'les pièces', p: 'les pions' }[lu.capture] }, graine)
      : dire('prise', { q: avecCase(NOMS_ADV, lu.capture, m.to) }, graine);
  }
  if (lu.roque) return dire('roque', {}, graine);
  const fuite = lu.protege.find((p) => p.fuite);
  if (fuite) return dire('fuite', { q: TON[fuite.type] }, graine);
  if (lu.protege.length) return dire('protege', { q: avecCase(TON, lu.protege[0].type, lu.protege[0].square) }, graine);
  if (lu.echec && lu.menaces.length) return dire('echecAttaque', { q: avecCase(NOMS_ADV, lu.menaces[0].type, lu.menaces[0].square) }, graine);
  if (lu.menaces.length) return dire('attaque', { q: avecCase(NOMS_ADV, lu.menaces[0].type, lu.menaces[0].square) }, graine);
  if (lu.echec) return dire('echec', {}, graine);
  const nCoup = +lu.apres.fen().split(' ')[5] || 1;
  const fond = m.color === 'w' ? '1' : '8';
  if ('nb'.includes(m.piece) && m.from[1] === fond && nCoup <= 15) return dire('developpe', {}, graine);
  if (m.piece === 'p' && 'de'.includes(m.to[0]) && nCoup <= 12) return dire('centre', {}, graine);
  if (m.piece === 'r' && !toutes(lu.apres).some((p) => p.type === 'p' && p.square[0] === m.to[0])) return dire('colonneOuverte', {}, graine);
  return '';
}

// ---------------------------------------------------------------------------------------------
// Le meilleur coup : ce qu'il aurait permis
// ---------------------------------------------------------------------------------------------
function phraseMieux(m, fenAvant, graine) {
  const moi = m.couleur;
  const best = lireCoup(fenAvant, m.meilleur);
  if (!best) return '';
  const mSan = sanFr(best.m.san);
  const ligneBest = jouer(fenAvant, m.meilleurPv, moi, 6);
  const ligneJoue = jouer(fenAvant, [m.uci, ...(m.repliquePv || [])], moi, 6);
  const gain = ligneBest.delta - ligneJoue.delta;
  const e1 = fmtEval(m.evalAvant, moi), e2 = fmtEval(m.evalApres, moi);
  const v = { m: mSan, e1, e2 };
  const gainTxt = ligneBest.delta >= 1 && gain >= 1 ? ` et gagnait ${nomMateriel(ligneBest.delta, ligneBest.qualite)}` : '';
  const NOMS_ADV = LE;
  if (best.mat) return dire('mieuxMat', { ...v, x: best.typeMat ? ` (${best.typeMat})` : '' }, graine);
  if (matPour(m.evalAvant, moi)) {
    const fin = jouer(fenAvant, m.meilleurPv, moi, 2 * Math.abs(m.evalAvant.mate));
    const tm = typeMat(fin.chess);
    return dire('mieuxMatN', { ...v, n: Math.abs(m.evalAvant.mate) }, graine) + (tm ? ` (${tm})` : '');
  }
  // écart minime : pas de grande explication (le matériel « gagné » dans la ligne est compensé ailleurs)
  if (pointsPour(m.evalAvant, moi) - pointsPour(m.evalApres, moi) < 0.4) return dire('mieuxEncore', v, graine);
  if (best.fourchette) return dire('mieuxFourchette', { ...v, x: FOURCHETTE[best.m.piece], q: liste(best.fourchette.cibles.map((t) => avecCase(NOMS_ADV, t.type, t.square))), g: gainTxt }, graine);
  const enf = best.lignes.find((l) => l.type === 'enfilade');
  if (enf && gain >= 1) return dire('mieuxEnfilade', { ...v, q: `${LE[enf.devant.type]} et ${LE[enf.derriere.type]}`, g: gainTxt }, graine);
  const clo = best.lignes.find((l) => l.type === 'clouageAbs' || l.type === 'clouage');
  if (clo && gain >= 1) return dire('mieuxClouage', { ...v, q: avecCase(NOMS_ADV, clo.devant.type, clo.devant.square), g: gainTxt }, graine);
  if (best.decouverte && gain >= 1) return dire('mieuxDecouverte', { ...v, g: gainTxt }, graine);
  if (best.capture && !best.apres.attackers(best.m.to, adv(moi)).length && gain >= 1) return dire('mieuxPrend', { ...v, q: avecCase(NOMS_ADV, best.capture, best.m.to) }, graine);
  if (ligneBest.delta >= 1 && gain >= 1) return dire('mieuxGagne', { ...v, g: nomMateriel(ligneBest.delta, ligneBest.qualite) }, graine);
  if (ligneJoue.delta <= -1 && gain >= 1) return dire('mieuxEvite', { ...v, g: nomMateriel(-ligneJoue.delta, ligneJoue.qualite) }, graine);
  const vb = pointsPour(m.evalAvant, moi), ecart = vb - pointsPour(m.evalApres, moi);
  const mesCoups = ligneBest.coups.filter((_, k) => k % 2 === 0);
  if (Math.abs(vb) < 0.3 && ecart >= 1 && mesCoups.length >= 2 && mesCoups.every((x) => x.san.includes('+'))) return dire('mieuxPerpetuel', v, graine);
  if (ecart < 0.3) return dire('mieuxEncore', v, graine);
  if (best.roque) return dire('mieuxRoque', v, graine);
  const fuite = best.protege.find((p) => p.fuite);
  if (fuite && ecart >= 0.5) return dire('mieuxFuite', { ...v, q: TON[fuite.type] }, graine);
  if (best.protege.length && ecart >= 0.5) return dire('mieuxProtege', { ...v, q: avecCase(TON, best.protege[0].type, best.protege[0].square) }, graine);
  const sfx = ` (${e1} au lieu de ${e2})`;
  const nCoup = +fenAvant.split(' ')[5] || 1;
  if ('nb'.includes(best.m.piece) && best.m.from[1] === (moi === 'w' ? '1' : '8') && nCoup <= 15) return dire('mieuxDeveloppe', { ...v, g: sfx }, graine);
  if (best.menaces.length) return dire('mieuxAttaque', { ...v, q: avecCase(NOMS_ADV, best.menaces[0].type, best.menaces[0].square), g: sfx }, graine);
  if (vb <= -1.5) return dire('mieuxDegats', v, graine);
  if (vb < 0.5) return dire('mieuxEquilibre', v, graine);
  return dire('mieuxPosition', v, graine);
}

// ---------------------------------------------------------------------------------------------
// Pédagogie (pour la voix du coach) : ce qu'est le motif, et le réflexe à prendre
// ---------------------------------------------------------------------------------------------
const MOTIF_DE = {
  pqFourchette: 'fourchette', fourchetteMoi: 'fourchette', mieuxFourchette: 'fourchette',
  pqEnfilade: 'enfilade', enfiladeMoi: 'enfilade', mieuxEnfilade: 'enfilade',
  pqClouage: 'clouage', clouageMoi: 'clouage', mieuxClouage: 'clouage',
  pqClouageAbs: 'clouageAbs', clouageAbsMoi: 'clouageAbs',
  pqDecouverte: 'decouverte', decouverteMoi: 'decouverte', mieuxDecouverte: 'decouverte',
  pqEchecDecouverte: 'echecDecouverte', echecDecouverteMoi: 'echecDecouverte',
  pqEchecDouble: 'echecDouble', echecDoubleMoi: 'echecDouble',
  pqEnPrise: 'enPrise', pqDefenseur: 'defenseur', pqNonSauve: 'nonSauve', pqMauvaisEchange: 'mauvaisEchange',
  pqPromotion: 'promotion', promotion: 'promotion',
  permetMat: 'mat', permetMat1: 'mat', faitMat: 'mat', faitMatType: 'mat', mieuxMat: 'mat', mieuxMatN: 'mat', pqMatType: 'mat',
  pat: 'pat', mieuxPerpetuel: 'perpetuel', roque: 'roque', mieuxRoque: 'roque',
  developpe: 'developpement', mieuxDeveloppe: 'developpement', centre: 'centre', colonneOuverte: 'colonne',
  prise: 'prise', mieuxPrend: 'prise', mieuxGagne: 'gain', protege: 'protection', fuite: 'protection', mieuxProtege: 'protection', mieuxFuite: 'protection',
  attaque: 'menace', mieuxAttaque: 'menace', echecAttaque: 'menace', seulBon: 'seulBon', brillant: 'sacrifice',
  perd: 'materiel', perdFinale: 'materiel', pqSuite: 'materiel', mieuxEvite: 'materiel', pqReponse: 'initiative',
  posRoque: 'posRoque', posRoqueAffaibli: 'posRoqueAffaibli', posDameTot: 'posDameTot', posBord: 'posBord',
  posDeveloppement: 'developpement', posInitiative: 'initiative', manque: 'manque',
};
// motifs « forts » (tactiques) : ils passent avant les autres pour l'explication
const TACTIQUES = ['mat', 'pat', 'echecDouble', 'echecDecouverte', 'fourchette', 'enfilade', 'clouageAbs', 'clouage', 'decouverte',
  'defenseur', 'enPrise', 'nonSauve', 'mauvaisEchange', 'promotion', 'perpetuel', 'sacrifice'];

/** Ce qu'est le motif, expliqué simplement. */
export const DEFINITIONS = {
  fourchette: ['Une fourchette, c’est une seule pièce qui attaque deux cibles en même temps : l’adversaire ne peut en sauver qu’une, et l’autre tombe.',
    'Dans une fourchette, une pièce menace deux choses à la fois. Comme on ne joue qu’un coup, on ne peut pas tout protéger.'],
  enfilade: ['Une enfilade, c’est une attaque sur une pièce importante alignée devant une autre : quand la première s’écarte, celle de derrière est prise.',
    'L’enfilade ressemble à un clouage à l’envers : la pièce la plus précieuse est devant, elle doit fuir, et celle qui est derrière tombe.'],
  clouage: ['Une pièce clouée ne peut pas bouger sans exposer une pièce plus importante derrière elle, sur la même ligne.',
    'Le clouage paralyse une pièce : si elle bouge, la pièce plus précieuse qu’elle protège derrière elle est prise.'],
  clouageAbs: ['Quand la pièce derrière est le roi, le clouage est absolu : la pièce clouée n’a même pas le droit de bouger, puisque le roi serait en échec.'],
  decouverte: ['Dans une attaque à la découverte, une pièce se déplace et libère la ligne d’une autre pièce qui attaque à son tour : deux menaces en un seul coup.'],
  echecDecouverte: ['Un échec à la découverte est très fort : la pièce qui bouge peut aller où elle veut, prendre ou menacer, pendant que l’autre donne échec.'],
  echecDouble: ['Avec un échec double, deux pièces donnent échec en même temps : on ne peut ni prendre les deux ni s’interposer, le roi est obligé de bouger.'],
  enPrise: ['Une pièce en prise, c’est une pièce attaquée et pas assez défendue : l’adversaire peut la prendre sans rien perdre.'],
  defenseur: ['En déplaçant une pièce, on oublie parfois qu’elle protégeait une autre pièce. Le coup retire un défenseur, et la pièce qu’il gardait devient une cible.'],
  nonSauve: ['Quand une de tes pièces est attaquée, il faut d’abord régler la menace : la déplacer, la protéger, ou jouer une menace encore plus forte.'],
  mauvaisEchange: ['Retiens la valeur des pièces : pion 1, cavalier et fou 3, tour 5, dame 9. Prendre une petite pièce avec une grosse qui se fait reprendre, c’est perdre au change.'],
  promotion: ['Un pion qui atteint la dernière rangée se transforme, presque toujours en dame. Un pion passé, que plus aucun pion ne peut arrêter, est donc très dangereux.'],
  mat: ['L’échec et mat, c’est quand le roi est attaqué et ne peut plus échapper à l’échec : la partie est finie, quel que soit le matériel.'],
  pat: ['Le pat, c’est quand le camp qui doit jouer n’a aucun coup légal sans être en échec : la partie est nulle. Quand tu gagnes, laisse toujours une case de fuite au roi adverse.'],
  perpetuel: ['L’échec perpétuel, c’est une série d’échecs que l’adversaire ne peut pas éviter : la partie est nulle. C’est une ressource précieuse quand on est moins bien.'],
  sacrifice: ['Un sacrifice, c’est donner du matériel volontairement pour obtenir quelque chose de plus grand : une attaque, un mat ou plus de matériel ensuite.'],
  roque: ['Le roque met ton roi à l’abri derrière ses pions et rapproche ta tour du centre, en un seul coup.'],
  developpement: ['Développer, c’est sortir ses cavaliers et ses fous de la première rangée : des pièces actives contrôlent plus de cases et préparent le roque.'],
  centre: ['Les cases du centre, d4, e4, d5 et e5, sont les plus importantes : les contrôler donne de l’espace à tes pièces et les rend plus mobiles.'],
  colonne: ['Une colonne ouverte, sans pion, est l’autoroute des tours : de là, elles pénètrent dans le camp adverse.'],
  posRoque: ['Tant que ton roi n’a pas bougé, tu peux roquer. Une fois qu’il a bougé, ce droit est perdu pour toute la partie, et ton roi reste souvent exposé au centre.'],
  posRoqueAffaibli: ['Les pions devant ton roi roqué sont son bouclier. Les avancer crée des trous et des diagonales ouvertes que les pièces adverses peuvent utiliser.'],
  posDameTot: ['La dame est ta pièce la plus précieuse. Sortie trop tôt, elle se fait chasser par les pièces adverses, qui se développent en gagnant du temps.'],
  posBord: ['Un cavalier au centre contrôle jusqu’à huit cases ; au bord, seulement quatre, et dans un coin deux. D’où le dicton : cavalier au bord, cavalier mort.'],
  initiative: ['Avoir l’initiative, c’est être celui qui menace : l’adversaire doit répondre à tes idées au lieu de jouer les siennes.'],
  manque: ['Quand l’adversaire fait une faute, il faut savoir la punir : cherche toujours ce que son dernier coup a laissé sans protection.'],
};
/** Le réflexe à prendre, pour ne plus refaire la faute. */
export const CONSEILS = {
  fourchette: ['Avant chaque coup, vérifie si une pièce adverse peut attaquer deux de tes pièces à la fois, surtout ton roi et ta dame.', 'Méfie-toi quand ton roi, ta dame et tes tours sont à un saut de cavalier les uns des autres.'],
  enfilade: ['Évite d’aligner ton roi ou ta dame avec une autre pièce sur une ligne, une colonne ou une diagonale ouverte.'],
  clouage: ['Avant de jouer, repère les fous, tours et dames adverses alignés sur tes pièces : une pièce clouée ne défend plus rien.'],
  clouageAbs: ['Fais attention aux pièces placées entre ton roi et un fou, une tour ou une dame adverses.'],
  decouverte: ['Quand une pièce adverse est devant un fou, une tour ou une dame qui vise une de tes pièces, attends-toi à une attaque à la découverte.'],
  echecDecouverte: ['Si ton roi est sur la même ligne qu’une pièce adverse à longue portée, même cachée derrière une autre pièce, sois sur tes gardes.'],
  echecDouble: ['Garde ton roi à l’abri des lignes ouvertes et des sauts de cavalier : un échec double est souvent décisif.'],
  enPrise: ['Avant de lâcher ta pièce, pose-toi deux questions : la case est-elle protégée, et qu’est-ce que mon adversaire peut prendre après mon coup ?'],
  defenseur: ['Avant de déplacer une pièce, demande-toi ce qu’elle protégeait.'],
  nonSauve: ['À chaque coup adverse, demande-toi d’abord : qu’est-ce qu’il menace ?'],
  mauvaisEchange: ['Avant de prendre, compte : qu’est-ce que je gagne, et qu’est-ce que je perds si ma pièce est reprise ?'],
  promotion: ['Surveille les pions passés : bloque-les avec une pièce, de préférence un cavalier ou ton roi.'],
  mat: ['Avant chaque coup, vérifie les échecs que l’adversaire peut donner : ce sont ses coups les plus dangereux.', 'Pense à donner de l’air à ton roi, avec un coup de pion comme h3 ou h6, pour éviter le mat du couloir.'],
  pat: ['Quand tu as un gros avantage, vérifie à chaque coup que le roi adverse a encore un coup légal.'],
  materiel: ['Prends l’habitude de regarder toutes les prises et tous les échecs possibles pour les deux camps avant de jouer.'],
  initiative: ['Cherche des coups actifs : un développement, une menace, une colonne ouverte, plutôt qu’un coup d’attente.'],
  posRoque: ['Roque tôt, en général dans les dix premiers coups.'],
  posRoqueAffaibli: ['Après avoir roqué, ne touche pas aux pions devant ton roi sans une bonne raison.'],
  posDameTot: ['Sors d’abord tes cavaliers et tes fous, la dame ensuite.'],
  posBord: ['Place tes cavaliers vers le centre, en c3, f3, c6 ou f6.'],
  developpement: ['Dans l’ouverture : un coup, une pièce développée, et le roque rapidement.'],
  manque: ['Après chaque coup adverse, demande-toi : qu’a-t-il laissé sans défense ?'],
};
const choisir = (liste, graine) => { let h = 0; for (const ch of graine) h = (h * 33 + ch.charCodeAt(0)) >>> 0; return liste[h % liste.length]; };
function motifPrincipal(entrees) {
  const motifs = entrees.map((e) => MOTIF_DE[e.cle]).filter(Boolean);
  return motifs.find((x) => TACTIQUES.includes(x)) || motifs[0] || null;
}
function nomDuMat(entrees) {
  const x = entrees.map((e) => e.x).find((v) => /mat (du|à|par)/.test(v)) || '';
  if (/couloir/.test(x)) return 'Le mat du couloir arrive quand le roi est enfermé sur sa dernière rangée derrière ses propres pions : une tour ou une dame suffit à le mater.';
  if (/étouffée/.test(x)) return 'Le mat à l’étouffée, c’est un roi entouré de ses propres pièces, maté par un cavalier : il n’a aucune case pour fuir.';
  if (/échec double/.test(x)) return 'Un mat par échec double : deux pièces donnent échec ensemble, le roi ne peut ni prendre ni s’interposer.';
  return '';
}

/**
 * Explication orale, plus détaillée que le texte affiché : ce qui se passe, pourquoi, le motif expliqué,
 * ce qu'il fallait jouer, et le réflexe à prendre.
 */
function composerOral({ titre, pourquoi, ton, clesCoup, clesMieux, mieux, graine }) {
  const parties = [titre, pourquoi].filter(Boolean);
  const motif = motifPrincipal(clesCoup);
  const motifMieux = motifPrincipal(clesMieux || []);
  const mauvais = ton !== 'bon';
  if (motif === 'mat') { const d = nomDuMat(clesCoup); if (d) parties.push(d); }
  if (motif && DEFINITIONS[motif] && (mauvais || TACTIQUES.includes(motif) || ['roque', 'developpement', 'centre', 'colonne'].includes(motif))) {
    parties.push(choisir(DEFINITIONS[motif], graine));
  }
  if (mieux?.phrase) {
    if (mauvais) parties.push('Ce qu’il fallait jouer :');
    parties.push(mieux.phrase);
    if (motifMieux && motifMieux !== motif && TACTIQUES.includes(motifMieux)) {
      if (motifMieux === 'mat') { const d = nomDuMat(clesMieux); if (d) parties.push(d); } else if (DEFINITIONS[motifMieux]) parties.push(choisir(DEFINITIONS[motifMieux], graine + 'm'));
    }
  }
  const conseil = mauvais ? CONSEILS[motif] || CONSEILS.materiel : null;
  if (conseil) parties.push('Le conseil : ' + choisir(conseil, graine + 'c'));
  if (!mauvais && !mieux && !TACTIQUES.includes(motif)) parties.push(choisir(['Continue comme ça.', 'Bien joué.', 'C’est le bon réflexe.'], graine + 'b'));
  return parties.join(' ');
}

// ---------------------------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------------------------
const BONS = ['brillant', 'tresbon', 'meilleur', 'excellent', 'bon', 'force', 'theorique'];

/**
 * Le commentaire du coach pour un coup de la revue.
 * m : coup du rapport (categorie, couleur, uci, san, meilleur, meilleurPv, repliquePv, evalAvant, evalApres)
 * Renvoie { titre, pourquoi, mieux: { san, phrase, ligne, evMeilleur, evJoue } | null, ton: 'bon'|'moyen'|'mauvais' }.
 */
export function commenter(m, fenAvant, { ouverture = '' } = {}) {
  const graine = `${fenAvant}|${m.uci}`;
  const moi = m.couleur;
  const lu = lireCoup(fenAvant, m.uci);
  if (!lu) return null;
  const c = sanFr(lu.m.san);
  const cat = m.categorie;
  const res = { titre: '', pourquoi: '', mieux: null, oral: '', ton: BONS.includes(cat) ? 'bon' : cat === 'imprecision' ? 'moyen' : 'mauvais' };

  // le meilleur coup (quand ce n'est pas celui joué)
  let clesMieux = [];
  if (m.meilleur && m.meilleur !== m.uci && !['theorique', 'force'].includes(cat) && !m.force && m.meilleurPv?.length) {
    const mc = expliquerMeilleur(m, fenAvant);
    journal = [];
    if (mc && cat !== 'meilleur') res.mieux = { ...mc, phrase: phraseMieux(m, fenAvant, graine) };
    clesMieux = journal;
  }
  journal = [];
  try { remplir(); } finally {
    const cles = journal || []; journal = null;
    res.oral = composerOral({ ...res, clesCoup: cles, clesMieux, graine });
    // la voix ne commente que les coups qui le méritent : fautes, coups brillants ou uniques, tactiques, vrai meilleur coup manqué
    res.motif = motifPrincipal(cles);
    res.interessant = res.ton !== 'bon' || ['brillant', 'tresbon'].includes(cat) || TACTIQUES.includes(res.motif)
      || !!(res.mieux && !/très peu|encore un peu plus précis/.test(res.mieux.phrase));
  }
  return res;

  function remplir() {

  if (cat === 'force' || m.force) { res.titre = dire('force', { c }, graine); return; }
  if (cat === 'theorique') { res.titre = dire('theorique', { c, o: ouverture ? ` (${ouverture})` : '' }, graine); return; }
  if (BONS.includes(cat)) {
    if (cat === 'tresbon') {
      const g = pointsPour(m.evalAvant, moi) > 1 ? ['perdaient l’avantage', 'gardait l’avantage'] : ['perdaient', 'évitait de perdre'];
      res.titre = dire('seulBon', { c, g: g[0], g2: g[1] }, graine);
    } else res.titre = dire(cat, { c }, graine);
    if (lu.mat) res.titre = res.titre.replace(/[.!]$/, '') + ' ' + cequeFait(lu, graine);
    else res.pourquoi = cequeFait(lu, graine);
    return;
  }

  // coups faibles : pourquoi c'est une faute
  const pun = lirePunition(fenAvant, m.uci, m.repliquePv, m.evalApres, m.evalAvant, graine);
  const e1 = fmtEval(m.evalAvant, moi), e2 = fmtEval(m.evalApres, moi);
  if (pun?.titre) { res.titre = pun.titre; res.pourquoi = pun.pourquoi || ''; }
  else {
    const cle = cat === 'manque' ? 'manque' : cat === 'gaffe' ? 'gaffePos' : cat === 'erreur' ? 'erreurPos' : 'imprecision';
    res.titre = dire(cle, { c, e1, e2 }, graine);
    const indice = indicePositionnel(fenAvant, lu);
    // erreur ou gaffe sans perte visible : on montre la réponse de l'adversaire
    const reponse = m.repliquePv?.length && ['erreur', 'gaffe'].includes(cat) && indice === 'posInitiative'
      ? dire('pqReponse', { s: jouer(lu.apres.fen(), m.repliquePv, moi, 3).coups.map((x) => sanFr(x.san)).join(' ') }, graine) : '';
    res.pourquoi = pun?.pourquoi || reponse || dire(indice, {}, graine);
  }
  }
}

/**
 * Problèmes : pourquoi le coup essayé ne marche pas.
 * fenAvant : position ; uci : le coup essayé ; replique : meilleure suite de l'adversaire après ce coup (UCI) ;
 * evApres : évaluation après le coup (point de vue des blancs).
 */
export function commenterEssai(fenAvant, uci, replique, evApres) {
  const lu = lireCoup(fenAvant, uci);
  if (!lu) return { texte: '', oral: '' };
  const graine = `${fenAvant}|${uci}`;
  const c = sanFr(lu.m.san);
  journal = [];
  const pun = lirePunition(fenAvant, uci, replique, evApres, null, graine);
  const cles = journal; journal = null;
  let texte;
  if (pun?.titre) texte = `✗ ${[pun.titre, pun.pourquoi].filter(Boolean).join(' ')}`;
  else if (pun?.pourquoi) texte = `${dire('pbRate', { c }, graine)} ${pun.pourquoi}`;
  else texte = `${dire('pbRate', { c }, graine)} Il ne gagne rien : cherche un coup plus fort (échec, prise, menace).`;
  const motif = motifPrincipal(cles);
  const oral = [texte.replace(/^✗\s*/, ''),
    motif === 'mat' ? nomDuMat(cles) : '',
    motif && DEFINITIONS[motif] ? choisir(DEFINITIONS[motif], graine) : '',
    pun ? 'Le conseil : ' + choisir(CONSEILS[motif] || CONSEILS.materiel, graine + 'c') : 'Dans un problème, cherche d’abord les coups forcés : les échecs, les prises et les menaces.',
  ].filter(Boolean).join(' ');
  return { texte, oral };
}

/** Un bon coup (problème réussi, bon coup retrouvé) : ce qu'il fait, et le motif expliqué. */
export function commenterBonCoup(fenAvant, uci) {
  const lu = lireCoup(fenAvant, uci);
  if (!lu) return { texte: '', oral: '', motif: null };
  const graine = `${fenAvant}|${uci}|bon`;
  journal = [];
  const fait = cequeFait(lu, graine);
  const cles = journal; journal = null;
  const motif = motifPrincipal(cles);
  const texte = fait ? `${sanFr(lu.m.san)} : ${fait.charAt(0).toLowerCase()}${fait.slice(1)}` : '';
  const oral = [texte, motif === 'mat' ? nomDuMat(cles) : '',
    motif && DEFINITIONS[motif] && TACTIQUES.includes(motif) ? choisir(DEFINITIONS[motif], graine) : ''].filter(Boolean).join(' ');
  return { texte, oral, motif };
}

/** Explication orale des thèmes d'un problème (thèmes Lichess). */
const THEMES_ORAL = {
  fork: 'fourchette', pin: 'clouage', skewer: 'enfilade', discoveredAttack: 'decouverte', doubleCheck: 'echecDouble',
  hangingPiece: 'enPrise', promotion: 'promotion', sacrifice: 'sacrifice', capturingDefender: 'defenseur',
};
const THEMES_TEXTE = {
  backRankMate: 'Le mat du couloir arrive quand le roi est enfermé sur sa dernière rangée derrière ses propres pions.',
  smotheredMate: 'Le mat à l’étouffée : un roi entouré de ses propres pièces, maté par un cavalier.',
  deflection: 'La déviation consiste à forcer une pièce adverse à quitter une case ou une ligne qu’elle devait défendre.',
  attraction: 'L’attraction consiste à attirer une pièce adverse, souvent le roi, sur une mauvaise case, par un sacrifice.',
  intermezzo: 'Un coup intermédiaire, c’est un coup inattendu, souvent un échec ou une menace, joué avant la reprise attendue.',
  quietMove: 'Un coup tranquille ne prend rien et ne donne pas échec, mais prépare une menace imparable.',
  trappedPiece: 'Une pièce piégée n’a plus aucune case sûre où fuir : il suffit de l’attaquer pour la gagner.',
  zugzwang: 'Le zugzwang, c’est quand l’adversaire est obligé de jouer alors que tout coup aggrave sa position.',
  xRayAttack: 'L’attaque aux rayons X : une pièce agit à travers une autre pièce placée sur la même ligne.',
  clearance: 'Le dégagement libère une case ou une ligne pour une autre pièce, souvent en sacrifiant la pièce qui gênait.',
  interference: 'L’interception consiste à placer une pièce entre une pièce adverse et la case qu’elle défend.',
  exposedKing: 'Un roi exposé, sans pions ni pièces autour de lui, est une cible : les échecs s’enchaînent.',
};
export function oralThemes(themes = [], graine = '') {
  for (const th of themes) {
    if (THEMES_TEXTE[th]) return THEMES_TEXTE[th];
    const m = THEMES_ORAL[th];
    if (m && DEFINITIONS[m]) return choisir(DEFINITIONS[m], graine);
  }
  if (themes.some((th) => /^mate/.test(th))) return choisir(DEFINITIONS.mat, graine);
  return '';
}
