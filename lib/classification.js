// Classification des coups et précision, façon « Revue de partie » chess.com.
// Module pur (aucune E/S) : utilisé par le serveur, le script de calibration et les tests.

// Noms et ordre identiques au bilan chess.com en français.
// (identifiants internes historiques : `tresbon` = « Excellent ! », `excellent` = « Très bien »)
export const CATEGORIES = [
  { id: 'brillant', nom: 'Brillant', symbole: '!!', couleur: '#26c2a3' },
  { id: 'tresbon', nom: 'Excellent', symbole: '!', couleur: '#749bbf' },
  { id: 'theorique', nom: 'Théorique', symbole: '≡', couleur: '#d5a47d' },
  { id: 'meilleur', nom: 'Meilleur', symbole: '★', couleur: '#81b64c' },
  { id: 'excellent', nom: 'Très bien', symbole: '👍', couleur: '#96bc4b' },
  { id: 'bon', nom: 'Bon', symbole: '✓', couleur: '#96af8b' },
  { id: 'imprecision', nom: 'Imprécision', symbole: '?!', couleur: '#f7c631' },
  { id: 'erreur', nom: 'Erreur', symbole: '?', couleur: '#ffa459' },
  { id: 'manque', nom: 'Manqué', symbole: '✗', couleur: '#ff7769' },
  { id: 'gaffe', nom: 'Gaffe', symbole: '??', couleur: '#fa412d' },
  { id: 'force', nom: 'Forcé', symbole: '→', couleur: '#8a8f94', horsBilan: true },
];

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const VALEUR = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Coefficient K de la courbe de probabilité de gain selon le classement. */
export function coefK(elo, c) {
  const e = Number.isFinite(+elo) && +elo > 0 ? +elo : 1500;
  return c.k0 + c.kPente * clamp((e - 800) / 1400, 0, 1);
}

/** Évaluation (cp ou mat) → centipions, du point de vue du camp au trait. */
export function enCp(ligne) {
  if (!ligne) return 0;
  if (ligne.mate !== undefined) {
    if (ligne.mate === 0) return -10000;
    return Math.sign(ligne.mate) * (10000 - Math.abs(ligne.mate) * 10);
  }
  return ligne.cp;
}

/** Probabilité de gain (0-100) pour un score en cp. */
export function win(cp, K, borne = 1000) {
  const c = clamp(cp, -borne, borne);
  return 50 + 50 * (2 / (1 + Math.exp(-K * c)) - 1);
}

export function precisionCoup(perte, c) {
  return clamp(c.accA * Math.exp(-c.accB * Math.pow(perte, c.accP ?? 1)) - c.accC + (c.bonus || 0), 0, 100);
}

function ecartType(v) {
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
}

/**
 * Précision d'un joueur sur la partie (méthode type Lichess/chess.com) :
 * moyenne pondérée par la volatilité de la position, mélangée à la moyenne harmonique.
 * seriesBlancs : probabilités de gain des blancs pour chaque position (N+1 valeurs).
 */
export function precisionPartie(coups, couleur, seriesBlancs, c) {
  const n = coups.length;
  const taille = clamp(Math.floor(n / 10), 2, 8);
  const poids = [];
  for (let i = 0; i < n; i++) {
    const debut = clamp(i - Math.floor(taille / 2), 0, Math.max(0, seriesBlancs.length - taille));
    const fen = seriesBlancs.slice(debut, debut + taille);
    poids.push(clamp(ecartType(fen), 0.5, 12));
  }
  let sp = 0, spa = 0, sInv = 0, s = 0, nb = 0;
  coups.forEach((m, i) => {
    if (m.couleur !== couleur || m.horsPrecision) return;
    sp += poids[i]; spa += poids[i] * m.precision;
    sInv += 1 / Math.max(m.precision, 1); s += m.precision; nb++;
  });
  if (!nb) return null;
  const v = c.poidsVolatilite ?? 1;
  const moyenne = (1 - v) * (s / nb) + v * (spa / sp);
  const harmonique = nb / sInv;
  return (1 - c.poidsHarmonique) * moyenne + c.poidsHarmonique * harmonique;
}

/** Estimation du classement d'une partie à partir de la précision (table approchée chess.com). */
const TABLE_ELO = [[0, 100], [40, 250], [50, 400], [60, 650], [70, 950], [75, 1150], [80, 1400],
  [85, 1700], [90, 2050], [94, 2400], [97, 2750], [100, 3200]];
export function estimationElo(acc, table = TABLE_ELO) {
  if (acc == null) return null;
  for (let i = 1; i < table.length; i++) {
    const [a0, e0] = table[i - 1], [a1, e1] = table[i];
    if (acc <= a1) return Math.round((e0 + (e1 - e0) * (acc - a0) / (a1 - a0)) / 25) * 25;
  }
  return 3200;
}

/**
 * Le cœur : à partir des coups et des évaluations moteur, produit le rapport complet.
 * coups[i] = { san, uci, couleur, from, to, piece, captured, legaux, livre, recapture, sacrifice }
 * positions[i] = { lines: [{cp|mate, pv:[uci]}], fin?: 'mat'|'nulle' } (N+1 positions)
 */
export function rapport({ coups, positions, eloBlancs, eloNoirs }, c) {
  // Deux pentes : l'une pour classer les coups (ajustée sur les revues coup par coup de chess.com),
  // l'autre pour la précision (ajustée sur le champ `accuracies`). Elles diffèrent nettement.
  const cClasse = { ...c, k0: c.kClassif0 ?? c.k0 };
  const Kb = coefK(eloBlancs, cClasse), Kn = coefK(eloNoirs, cClasse);
  const KAb = coefK(eloBlancs, c), KAn = coefK(eloNoirs, c);
  const Kgraph = coefK(1500, cClasse);
  const S = c.seuils;

  // probabilité de gain du camp au trait pour la position i
  const winTrait = (i, K) => {
    const p = positions[i];
    if (p.fin === 'mat') return 0;
    if (p.fin === 'nulle') return 50;
    return win(enCp(p.lines[0]), K, c.borne);
  };
  const premier = coups[0]?.couleur || 'w';
  const traitBlancs = (i) => (i % 2 === 0) === (premier === 'w');
  const seriesBlancs = positions.map((p, i) => {
    const w = winTrait(i, Kgraph);
    return traitBlancs(i) ? w : 100 - w;
  });
  // éval affichée (cp, point de vue blancs)
  const evalBlancs = positions.map((p, i) => {
    const s = traitBlancs(i) ? 1 : -1;
    if (p.fin === 'mat') return { mate: 0, gagnant: s > 0 ? 'b' : 'w' };
    if (p.fin === 'nulle') return { cp: 0 };
    const v = p.lines[0];
    return v.mate !== undefined ? { mate: s * v.mate } : { cp: s * v.cp };
  });

  let encoreLivre = true;
  const res = coups.map((m, i) => {
    const K = m.couleur === 'w' ? Kb : Kn;
    const p = positions[i];
    const lignes = p.lines || [];
    const meilleure = lignes[0];
    const wBest = win(enCp(meilleure), K, c.borne);
    const idx = lignes.findIndex((l) => l.pv?.[0] === m.uci);
    let wJoue;
    if (idx >= 0) wJoue = win(enCp(lignes[idx]), K, c.borne);
    else wJoue = 100 - winTrait(i + 1, K);
    // coup joué = meilleur coup du moteur : perte nulle
    let perte = idx === 0 ? 0 : Math.max(0, wBest - wJoue);
    const estMeilleur = idx === 0;
    // perte avec la pente « précision »
    const KA = m.couleur === 'w' ? KAb : KAn;
    const wJoueA = idx >= 0 ? win(enCp(lignes[idx]), KA, c.borne) : 100 - winTrait(i + 1, KA);
    const perteA = estMeilleur ? 0 : Math.max(0, win(enCp(meilleure), KA, c.borne) - wJoueA);

    const sortie = {
      ply: i, san: m.san, uci: m.uci, couleur: m.couleur, perte: +perte.toFixed(2),
      winAvant: +wBest.toFixed(1), winApres: +wJoue.toFixed(1),
      meilleur: meilleure?.pv?.[0] || null, meilleurPv: (meilleure?.pv || []).slice(0, 8),
      evalAvant: evalBlancs[i], evalApres: evalBlancs[i + 1],
    };

    // 1) Théorie
    if (encoreLivre && m.livre && i < 30) {
      sortie.categorie = 'theorique';
      sortie.precision = precisionCoup(c.livreParfait === false ? perteA : 0, c);
      return sortie;
    }
    encoreLivre = false;

    // 2) Seul coup légal : « Forcé », comme chess.com (absent du bilan)
    if (m.legaux === 1) {
      sortie.categorie = 'force'; sortie.force = true; sortie.perte = 0;
      sortie.precision = precisionCoup(0, c);
      if (c.forceHorsPrecision !== false) sortie.horsPrecision = true;
      return sortie;
    }

    // 3) Positions déjà décidées / mat en cours : on ne pénalise pas ce qui reste gagné
    //    (seulement pour la catégorie ; la précision utilise la perte brute, comme chess.com)
    const matPourMoi = meilleure?.mate > 0;
    const suivante = positions[i + 1];
    const matConserve = suivante.fin === 'mat' || (suivante.lines?.[0]?.mate < 0);
    if (!estMeilleur && matPourMoi && matConserve) perte = Math.min(perte, S.excellent);
    if (!estMeilleur && wBest >= 97 && wJoue >= 90) perte = Math.min(perte, S.bon);
    if (c.capPerdu !== false && wBest <= 3 && wJoue <= 3) perte = Math.min(perte, S.excellent);

    let cat;
    if (estMeilleur || perte <= S.meilleur) cat = 'meilleur';
    else if (perte <= S.excellent) cat = 'excellent';
    else if (perte <= S.bon) cat = 'bon';
    else if (perte <= S.imprecision) cat = 'imprecision';
    else if (perte <= S.erreur) cat = 'erreur';
    else cat = 'gaffe';

    // 4) Brillant (sacrifice juste) / Excellent ! (seul coup qui garde l'avantage ou qui sauve)
    if (cat === 'meilleur' && !m.recapture) {
      if (m.sacrifice && wBest >= 45 && wBest < 97 && wJoue >= 45) cat = 'brillant';
      const deux = lignes[1];
      if (cat === 'meilleur' && deux) {
        const ecart = wBest - win(enCp(deux), K, c.borne);
        if (ecart >= c.ecartTresBon && wBest >= 35 && wBest < 97) cat = 'tresbon';
      }
    }

    // 5) Manqué : mat en 1 non joué, ou l'adversaire venait d'offrir une occasion non saisie
    const matEnUn = meilleure?.mate === 1 && suivante.fin !== 'mat';
    if (matEnUn) cat = 'manque';
    if (i > 0 && ['imprecision', 'erreur', 'gaffe'].includes(cat)) {
      const avantCadeau = 100 - winTrait(i - 1, K); // ma chance avant le coup adverse
      const offert = wBest - avantCadeau;
      if (offert >= c.manqueOffert && wBest >= (c.manqueWMin ?? 60) && perte >= c.manquePerte
        && (c.manqueRetour === false || wJoue >= avantCadeau - 5)) cat = 'manque';
    }

    sortie.categorie = cat;
    sortie.perte = +perte.toFixed(2);
    // la précision utilise la perte brute (sans les plafonds des positions décidées)
    sortie.precision = precisionCoup(perteA, c);
    return sortie;
  });

  const precisions = {
    w: precisionPartie(res, 'w', seriesBlancs, c),
    b: precisionPartie(res, 'b', seriesBlancs, c),
  };
  const comptes = { w: {}, b: {} };
  for (const cat of CATEGORIES) { comptes.w[cat.id] = 0; comptes.b[cat.id] = 0; }
  res.forEach((m) => { comptes[m.couleur][m.categorie]++; });

  return {
    coups: res,
    seriesBlancs: seriesBlancs.map((x) => +x.toFixed(1)),
    evalBlancs,
    precision: { w: precisions.w == null ? null : +precisions.w.toFixed(1), b: precisions.b == null ? null : +precisions.b.toFixed(1) },
    elo: { w: estimationElo(precisions.w), b: estimationElo(precisions.b) },
    comptes,
  };
}

export const utilitaires = { clamp, VALEUR };

/** Phase de jeu d'une position (avant le coup) : ouverture, milieu ou finale. */
export function phase(fen, ply) {
  let mat = 0;
  for (const ch of fen.split(' ')[0]) {
    const v = { n: 3, b: 3, r: 5, q: 9 }[ch.toLowerCase()];
    if (v) mat += v;
  }
  if (mat <= 26) return 'finale';
  if (ply < 20) return 'ouverture';
  return 'milieu';
}

/** « 0:09:57.4 » → 597.4 secondes */
export function enSecondes(h) {
  if (!h) return null;
  return h.split(':').reduce((a, x) => a * 60 + parseFloat(x), 0);
}

/**
 * Statistiques complémentaires d'une partie analysée (façon « Statistiques avancées » de chess.com) :
 * précision par phase de jeu et gestion du temps, pour chaque camp.
 */
export function statsAvancees(coups, fens, timeControl) {
  const [base, inc] = String(timeControl || '').split('+').map(Number);
  const zeitnot = Math.max(30, (base || 600) * 0.1);
  const FAUTES = ['imprecision', 'erreur', 'gaffe', 'manque'];
  const res = {};
  for (const c of ['w', 'b']) {
    const parPhase = { ouverture: [], milieu: [], finale: [] };
    let prec = null, totalTemps = 0, nbTemps = 0, coupsZeitnot = 0, fautesZeitnot = 0, fautes = 0, tempsFautes = 0, nbTempsFautes = 0;
    coups.forEach((m, i) => {
      const reste = enSecondes(m.horloge);
      m.phase = phase(fens[i], i);
      if (m.couleur !== c) return;
      if (!m.horsPrecision && m.categorie !== 'theorique') parPhase[m.phase].push(m.precision);
      if (reste != null) {
        if (prec != null) {
          const t = Math.max(0, prec - reste + (inc || 0));
          m.tempsCoup = +t.toFixed(1);
          totalTemps += t; nbTemps++;
          if (FAUTES.includes(m.categorie)) { tempsFautes += t; nbTempsFautes++; }
        }
        m.reste = reste;
        prec = reste;
        if (reste < zeitnot) { coupsZeitnot++; if (FAUTES.includes(m.categorie)) fautesZeitnot++; }
      }
      if (FAUTES.includes(m.categorie)) fautes++;
    });
    const moy = (l) => (l.length ? +(l.reduce((a, b) => a + b, 0) / l.length).toFixed(1) : null);
    res[c] = {
      phases: { ouverture: moy(parPhase.ouverture), milieu: moy(parPhase.milieu), finale: moy(parPhase.finale) },
      temps: {
        moyen: nbTemps ? +(totalTemps / nbTemps).toFixed(1) : null,
        surFautes: nbTempsFautes ? +(tempsFautes / nbTempsFautes).toFixed(1) : null,
        coupsZeitnot, fautesZeitnot, fautes, seuilZeitnot: zeitnot,
      },
    };
  }
  return res;
}
