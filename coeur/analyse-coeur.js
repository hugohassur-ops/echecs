// Analyse d'une partie : PGN → positions → évaluations Stockfish (avec cache) → rapport.
// Cœur commun au PC et à l'iPhone : le livre d'ouvertures est fourni par definirLivre(),
// le moteur (pool) et la base par l'appelant.
import { Chess } from 'chess.js';
import { rapport, statsAvancees } from './classification.js';
export { enCp } from './classification.js';

let LIVRE = {};
/** Livre ECO : clé de position → [eco, nom] (ou null pour une position du livre sans nom). */
export function definirLivre(l) { LIVRE = l || {}; }
const VALEUR = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

export const cleFen = (fen) => fen.split(' ').slice(0, 4).join(' ');

/** Nom d'ouverture (livre ECO) de la position, ou null. dansLeLivre : la position fait partie du livre. */
export function ouvertureDe(fen) {
  const v = LIVRE[cleFen(fen)];
  return { dansLeLivre: v !== undefined, eco: v ? v[0] : null, nom: v ? v[1] : null };
}

/** Découpe un PGN en coups enrichis + liste des FEN (N+1). */
export function decouperPgn(pgn) {
  const jeu = new Chess();
  jeu.loadPgn(pgn);
  const entetes = jeu.getHeaders();
  const hist = jeu.history({ verbose: true });
  const horloges = [...pgn.matchAll(/\[%clk\s+([0-9:.]+)\]/g)].map((m) => m[1]);
  const c = new Chess(entetes.FEN || undefined);
  const fens = [c.fen()];
  const coups = [];
  let ouverture = null;
  hist.forEach((h, i) => {
    const legaux = c.moves().length;
    const prec = hist[i - 1];
    c.move(h.san);
    const fen = c.fen();
    const cle = cleFen(fen);
    const livre = cle in LIVRE;
    if (livre && LIVRE[cle]) ouverture = { eco: LIVRE[cle][0], nom: LIVRE[cle][1] };
    // sacrifice : pièce (≥ fou/cavalier) laissée en prise sur sa case d'arrivée
    let sacrifice = false;
    const v = VALEUR[h.piece];
    if (h.piece !== 'p' && h.piece !== 'k' && !h.promotion) {
      const adv = h.color === 'w' ? 'b' : 'w';
      const attaquants = c.attackers(h.to, adv);
      if (attaquants.length) {
        const minAtt = Math.min(...attaquants.map((sq) => VALEUR[c.get(sq).type]));
        const defendu = c.attackers(h.to, h.color).length > 0;
        const gain = h.captured ? VALEUR[h.captured] : 0;
        if ((!defendu || minAtt < v) && gain + 1 < v && !c.inCheck()) sacrifice = true;
      }
    }
    coups.push({
      san: h.san, uci: h.from + h.to + (h.promotion || ''), couleur: h.color, from: h.from, to: h.to,
      piece: h.piece, captured: h.captured || null, legaux, livre,
      recapture: !!(h.captured && prec?.captured && prec.to === h.to),
      sacrifice, echec: c.inCheck(), horloge: horloges[i] || null,
    });
    fens.push(fen);
  });
  const fin = c.isCheckmate() ? 'mat' : (c.isStalemate() || c.isInsufficientMaterial()) ? 'nulle' : null;
  return { entetes, coups, fens, fin, ouverture };
}

/**
 * Analyse complète. db : base ; pool : PoolMoteurs ; onProgres(fraction).
 * Renvoie les données brutes (coups + positions), stockées en base.
 */
export async function analyserPgn(pgn, { db, pool, profondeur = 20, multipv = 2, onProgres } = {}) {
  const t0 = Date.now();
  const { entetes, coups, fens, fin, ouverture } = decouperPgn(pgn);
  if (!coups.length) throw new Error('Aucun coup dans ce PGN.');
  const positions = new Array(fens.length);
  const aCalculer = fens.map((fen, i) => {
    if (i === fens.length - 1 && fin) { positions[i] = { fin, lines: [] }; return null; }
    const enCache = db?.eval(cleFen(fen), profondeur, multipv);
    if (enCache) { positions[i] = enCache; return null; }
    return fen;
  });
  const total = aCalculer.filter(Boolean).length;
  if (total) {
    const res = await pool.analyserTout(aCalculer, { depth: profondeur, multipv },
      (n) => onProgres?.(n / total));
    res.forEach((r, i) => {
      if (!r) return;
      // on ne garde que les lignes utiles (pv tronquée) pour un cache compact
      const p = { lines: r.lines.slice(0, multipv).map((l) => ({ ...l, pv: l.pv.slice(0, 10) })), depth: r.depth };
      positions[i] = p;
      db?.majEval(cleFen(fens[i]), profondeur, multipv, p);
    });
  }
  onProgres?.(1);
  return {
    entetes, coups, fens, positions, ouverture,
    profondeur, multipv, moteur: pool?.nom || 'cache', duree: Date.now() - t0, calcules: total,
  };
}

/** Analyse une partie de la base et enregistre le résultat. */
export async function analyserEtStocker(db, pool, partie, { profondeur, multipv, onProgres }) {
  const d = await analyserPgn(partie.pgn, { db, pool, profondeur, multipv, onProgres });
  await db.majAnalyse(partie.id, profondeur, multipv, d.moteur, d.duree, {
    entetes: d.entetes, coups: d.coups, fens: d.fens, positions: d.positions, ouverture: d.ouverture,
    profondeur: d.profondeur, multipv: d.multipv, moteur: d.moteur,
  });
  return d;
}

/** Rapport lisible (classification + précisions) avec une calibration donnée. */
export function construireRapport(donnees, calib) {
  const e = donnees.entetes || {};
  const r = rapport({
    coups: donnees.coups, positions: donnees.positions,
    eloBlancs: +e.WhiteElo || null, eloNoirs: +e.BlackElo || null,
  }, calib);
  r.coups.forEach((m, i) => { m.horloge = donnees.coups[i].horloge; m.fenApres = donnees.fens[i + 1]; });
  // réplique du moteur après le coup (sert aux explications « ce coup perd un cavalier… »)
  r.coups.forEach((m, i) => {
    const p = donnees.positions[i + 1];
    m.repliquePv = p?.lines?.[0]?.pv?.slice(0, 8) || [];
  });
  const avancees = statsAvancees(r.coups, donnees.fens, e.TimeControl);
  return {
    ...r, avancees, fens: donnees.fens, entetes: e, ouverture: donnees.ouverture,
    profondeur: donnees.profondeur, multipv: donnees.multipv, moteur: donnees.moteur,
  };
}
