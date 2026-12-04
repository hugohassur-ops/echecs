// Approfondissement des ouvertures par Stockfish — cœur commun au PC (Node) et à l'iPhone (navigateur).
//
// Le catalogue Lichess nomme les variantes, mais s'arrête souvent au 4e ou 5e coup et ne contient
// pas toutes les réponses adverses courantes. Pour chaque ouverture et chaque camp, on construit le
// RÉPERTOIRE de l'élève :
//   - à ton tour : UN coup, le meilleur (théorie quand elle est saine, sinon le choix de Stockfish) ;
//   - au tour de l'adversaire : toutes ses réponses théoriques, plus ses réponses « sensées » d'après
//     Stockfish (à 0,4 pion du meilleur coup), plus les coups que tes adversaires t'ont réellement joués ;
//   - jusqu'au 9e coup au moins (et 2 coups au-delà de la fin de la théorie nommée).
// Ce module ne lit ni n'écrit aucun fichier : le stockage des analyses est fourni par l'appelant
// (fichier JSON sur le PC, IndexedDB sur l'iPhone).
import { Chess } from 'chess.js';
import { arbre } from './ouvertures-coeur.js';

export const PROFONDEUR = 16;
// Contre-vérification : si le coup appris valait (d'après la position d'avant) bien plus que ce que montre
// la position d'après (erreur d'horizon, ex. un sacrifice Fxf7+ qui ne marche pas), les deux positions
// sont réanalysées plus profondément, puis le coup à apprendre est choisi à nouveau.
export const PROFONDEUR_VERIF = 22;
export const MULTIPV = 3;
const ECART_SUSPECT = 60;
const SEUIL_ADVERSE = 40;  // réponses adverses retenues : à 0,4 pion du meilleur coup (pour l'adversaire)
const SEUIL_MOI = 25;      // tes autres coups acceptés (sans être ceux qu'on apprend) : à 0,25 pion du meilleur
const TOLERANCE_PRINCIPAL = 10; // entre deux coups presque égaux, on apprend le plus classique (le plus fréquent)
const PLY_MIN = 18;        // au moins jusqu'au 9e coup
const PLY_APRES_THEORIE = 4;
const PLY_MAX_APRES_THEORIE = 12;
const DECISIF = 400;       // au-delà de ±4, la partie est jouée : inutile d'apprendre plus loin

export const cleFen = (fen) => fen.split(' ').slice(0, 4).join(' ');
const score = (l) => (l.mate !== undefined ? Math.sign(l.mate) * (2000 - Math.abs(l.mate)) : l.cp);
const verdictDe = (perte) => (perte < 60 ? 'bon' : perte < 150 ? 'douteux' : 'mauvais');
const plusTard = (f) => setTimeout(f, 0);

/** Résultat de Moteur.analyser → { d, l: [{ u: coup uci, s: score du camp au trait }] }. */
export function compacter(r) {
  return { d: r.depth, l: r.lines.filter((l) => l.pv?.[0]).map((l) => ({ u: l.pv[0], s: score(l) })) };
}

function enfant(parent, uci) {
  try {
    const c = new Chess(parent.fen);
    const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return { san: m.san, uci, fen: c.fen(), ply: parent.ply + 1, enfants: [], poids: 0, noms: [], moteur: true };
  } catch { return null; }
}

/**
 * Répertoire d'une ouverture pour un camp : l'arbre du catalogue, complété avec ce qui est déjà
 * analysé. Renvoie { racine, manquantes (Map clé → fen à analyser), aVerifier, pretes, enAttente }.
 * `coups` : Map clé de position → Map(uci → nombre de fois) des coups joués par tes adversaires.
 * `analyses` : objet clé de position → analyse compactée.
 */
export function construire(id, camp, coups, analyses) {
  const A = arbre(id);
  if (!A) return null;
  const racine = structuredClone(A.racine);
  const baseLen = A.coupsBase.length;
  const manquantes = new Map();
  const aVerifier = new Map(); // positions à réanalyser plus profondément (évaluations contradictoires)
  let pretes = 0, enAttente = 0;
  const lire = (n) => {
    const a = analyses[cleFen(n.fen)];
    if (!a) manquantes.set(cleFen(n.fen), n.fen);
    return a;
  };
  // évaluation / perte d'un coup ajouté, d'après l'analyse de la position d'où il part
  const noterEnfant = (parent, aParent, e) => {
    const traitBlanc = parent.fen.split(' ')[1] === 'w';
    const l = aParent?.l.find((x) => x.u === e.uci);
    if (l) {
      e.perte = Math.max(0, aParent.l[0].s - l.s);
      e.eval = traitBlanc ? l.s : -l.s;
    } else {
      const aE = analyses[cleFen(e.fen)];
      if (aE?.l.length && aParent?.l.length) {
        e.perte = Math.max(0, Math.round(aParent.l[0].s + aE.l[0].s));
        e.eval = traitBlanc ? -aE.l[0].s : aE.l[0].s;
      }
    }
    if (e.perte != null) e.verdict = verdictDe(e.perte);
  };

  const visiter = (n, finTheorie, ouverturesAdverses, surBase) => {
    if (!n.moteur) finTheorie = n.ply;
    const moi = n.fen.split(' ')[1] === camp;
    const apresBase = n.ply >= baseLen;
    const cible = Math.min(Math.max(PLY_MIN, finTheorie + PLY_APRES_THEORIE), finTheorie + PLY_MAX_APRES_THEORIE);
    let fini = false;
    try { fini = new Chess(n.fen).isGameOver(); } catch { fini = true; }
    const decisif = n.eval != null && Math.abs(n.eval) >= DECISIF;
    const aCompleter = apresBase && !fini && !decisif && n.ply < cible;
    let attente = false;

    // coups que tes adversaires t'ont joués ici (même hors théorie : il faut savoir y répondre)
    if (!moi && aCompleter && coups) {
      const vus = coups.get(cleFen(n.fen));
      if (vus) {
        for (const [uci, k] of vus) {
          let e = n.enfants.find((x) => x.uci === uci);
          if (!e) { e = enfant(n, uci); if (!e) continue; n.enfants.push(e); }
          e.vu = k;
        }
      }
    }

    let a = null;
    if (moi) {
      if (aCompleter && !n.enfants.length) {
        a = lire(n);
        if (a?.l.length) {
          const e = enfant(n, a.l[0].u);
          if (e) { e.sf = true; n.enfants.push(e); }
        } else if (!a) { enAttente++; attente = true; }
      } else if (aCompleter && n.meilleur && !n.enfants.some((e) => e.uci === n.meilleur)
        && Math.min(...n.enfants.map((e) => e.perte ?? 999)) >= (A.systeme ? 50 : 20)) {
        // la théorie ne propose ici que des coups moins bons (ex. Ponziani 4.d4 Cxe4 5.d5?! Fc5!) : on ajoute
        // celui de Stockfish, qui devient le coup appris. Pour un système (Londres…), on garde ses coups
        // typiques tant qu'ils ne perdent pas plus d'un demi-pion.
        const e = enfant(n, n.meilleur);
        if (e) { e.sf = true; e.perte = 0; e.verdict = 'bon'; n.enfants.push(e); }
      }
      if (!a) a = analyses[cleFen(n.fen)];
      if (a?.l.length) {
        n.alternatives = a.l.slice(1).filter((l) => a.l[0].s - l.s <= SEUIL_MOI).map((l) => l.u);
        if (n.eval == null) n.eval = n.fen.split(' ')[1] === 'w' ? a.l[0].s : -a.l[0].s;
      }
    } else if (aCompleter) {
      const nbSf = n.enfants.filter((e) => !e.moteur || e.sf).length;
      const maxi = n.moteur ? [3, 2][ouverturesAdverses] ?? 1 : 2;
      if (nbSf < maxi) {
        a = lire(n);
        if (a?.l.length) {
          const s0 = a.l[0].s;
          for (const l of a.l) {
            if (n.enfants.filter((e) => !e.moteur || e.sf).length >= maxi) break;
            // dans la théorie, on accepte des réponses un peu moins bonnes (ex. 5…Cb8, encore jouable)
            if (s0 - l.s > (n.moteur ? SEUIL_ADVERSE : 60)) break;
            const ex = n.enfants.find((x) => x.uci === l.u);
            if (ex) { ex.sf = true; continue; }
            const e = enfant(n, l.u);
            if (e) { e.sf = true; n.enfants.push(e); }
          }
        } else if (!a) { enAttente++; attente = true; }
      }
    }
    if (!a) a = analyses[cleFen(n.fen)];
    for (const e of n.enfants) if (e.moteur) noterEnfant(n, a, e);

    if (!n.enfants.length) { if (attente) n.enAttente = true; else pretes++; return; }
    if (moi) {
      // le coup qu'on apprend : le meilleur ; entre coups presque égaux, le plus classique
      const sains = n.enfants.filter((e) => e.verdict !== 'mauvais');
      const l = sains.length ? sains : n.enfants;
      const min = Math.min(...l.map((e) => e.perte ?? 999));
      // avant la fin des coups qui DÉFINISSENT l'ouverture, on joue ces coups-là (sinon on n'est plus
      // dans l'ouverture : ex. Réti 2.c4, et pas 2.g3 même si Stockfish le préfère)
      const p = (surBase && n.ply < baseLen && n.enfants.find((e) => e.san === A.coupsBase[n.ply]))
        || l.filter((e) => (e.perte ?? 999) <= min + TOLERANCE_PRINCIPAL)
          .sort((x, y) => y.poids - x.poids || (x.moteur ? 1 : 0) - (y.moteur ? 1 : 0))[0];
      n.principal = p.uci;
      const aP = analyses[cleFen(n.fen)], aE = analyses[cleFen(p.fen)];
      const lp = aP?.l.find((x) => x.u === p.uci);
      if (lp && aE?.l.length && lp.s + aE.l[0].s > ECART_SUSPECT) {
        if (!aP.v) aVerifier.set(cleFen(n.fen), n.fen);
        if (!aE.v) aVerifier.set(cleFen(p.fen), p.fen);
      }
      n.enfants.sort((x, y) => (y === p) - (x === p) || (x.perte ?? 999) - (y.perte ?? 999));
      visiter(p, finTheorie, ouverturesAdverses, surBase && p.san === A.coupsBase[n.ply]);
    } else {
      // réponses adverses : celle de Stockfish d'abord, puis celles qu'on t'a jouées, puis les autres
      const meilleure = n.enfants.reduce((x, y) => ((y.perte ?? 999) < (x.perte ?? 999) ? y : x));
      n.enfants.sort((x, y) => (y === meilleure) - (x === meilleure) || (y.vu || 0) - (x.vu || 0) || (x.perte ?? 999) - (y.perte ?? 999) || y.poids - x.poids);
      for (const e of n.enfants) visiter(e, finTheorie, ouverturesAdverses + (e.moteur ? 1 : 0), surBase && n.ply < baseLen && e.san === A.coupsBase[n.ply]);
    }
  };
  visiter(racine, 0, 0, true);
  return { racine, manquantes, aVerifier, pretes, enAttente };
}

/**
 * Travail en arrière-plan : approfondit l'ouverture demandée (une à la fois, la dernière demandée d'abord).
 * stockage : { analyses() → objet, version() → nombre qui change à chaque ajout, ajouter(paires, { verif }) }.
 * creerPool() → { demarrer(), moteurs[{ tempsMax }], analyserTout(fens, opts, onProgres), liberer(ms) }.
 */
export function creerApprofondisseur({ stockage, creerPool, coupsAdverses = () => null, journal = console }) {
  let pool = null;
  const file = [];          // [{ id, camp }]
  let courant = null;       // { id, camp }
  const etats = new Map();  // "id:camp" → { faites, erreur }
  const construits = new Map();
  const minuteur = setInterval(() => { if (pool && !courant) { pool.liberer(60000); if (!pool.moteurs.length) pool = null; } }, 30000);
  minuteur.unref?.();

  function construireMemo(id, camp) {
    const analyses = stockage.analyses();
    const version = stockage.version();
    const coups = coupsAdverses(camp);
    const cle = `${id}:${camp}`;
    const c = construits.get(cle);
    if (c && c.version === version && c.coups === coups) return c.res;
    const res = construire(id, camp, coups, analyses);
    construits.set(cle, { version, coups, res });
    return res;
  }

  function etat(id, camp) {
    const cle = `${id}:${camp}`;
    const r = construireMemo(id, camp);
    const e = etats.get(cle) || {};
    const enCours = courant && courant.id === id && courant.camp === camp;
    const total = r.pretes + r.enAttente;
    return {
      etat: enCours ? 'encours' : file.some((t) => t.id === id && t.camp === camp) ? 'attente' : (r.manquantes.size || r.aVerifier.size) && !e.erreur ? 'attente' : 'fini',
      faites: e.faites || 0, pretes: r.pretes, total, version: stockage.version(), erreur: e.erreur || null, profondeur: PROFONDEUR,
    };
  }

  function demander(id, camp) {
    if (!creerPool) return;
    if (courant?.id === id && courant.camp === camp) return;
    if (file.some((t) => t.id === id && t.camp === camp)) return;
    file.unshift({ id, camp }); // la dernière ouverture demandée passe en premier
    plusTard(travailler);
  }

  async function travailler() {
    if (courant || !file.length) return;
    courant = file.shift();
    const cle = `${courant.id}:${courant.camp}`;
    const e = { faites: etats.get(cle)?.faites || 0 };
    etats.set(cle, e);
    try {
      for (let tour = 0; tour < 60; tour++) {
        const { manquantes, aVerifier } = construireMemo(courant.id, courant.camp);
        // d'abord prolonger ; puis contre-vérifier en profondeur les évaluations contradictoires
        const verif = !manquantes.size;
        const fens = [...(verif ? aVerifier : manquantes).values()];
        if (!fens.length) break;
        if (!pool) {
          pool = creerPool();
          await pool.demarrer();
        }
        pool.moteurs.forEach((m) => { m.tempsMax = verif ? 20000 : 4000; });
        const res = await pool.analyserTout(fens, { depth: verif ? PROFONDEUR_VERIF : PROFONDEUR, multipv: MULTIPV }, () => { e.faites++; });
        await stockage.ajouter(fens.map((fen, i) => [fen, res[i]]), { verif });
      }
    } catch (err) {
      journal.error?.('Approfondissement des ouvertures :', err.message);
      e.erreur = err.message;
    } finally {
      courant = null;
      plusTard(travailler);
    }
  }

  return {
    /** Répertoire à envoyer à l'interface, et lancement de l'approfondissement s'il en manque. */
    repertoire(id, camp) {
      const r = construireMemo(id, camp);
      if (!r) return null;
      if (r.manquantes.size || r.aVerifier.size) demander(id, camp);
      return { racine: r.racine, approfondissement: etat(id, camp) };
    },
    etat,
    occupe: () => !!courant,
  };
}
