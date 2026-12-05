// Explications en français des coups (façon « coach ») à partir des lignes du moteur.
import { Chess } from './lib/chess.js';

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const NOM = { p: 'un pion', n: 'un cavalier', b: 'un fou', r: 'une tour', q: 'la dame' };
const NOM_DEF = { p: 'le pion', n: 'le cavalier', b: 'le fou', r: 'la tour', q: 'la dame', k: 'le roi' };
const FR = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' };
export const sanFr = (san) => san.replace(/[KQRBN]/g, (c) => FR[c]);

function materiel(c, couleur) {
  let s = 0;
  for (const ligne of c.board()) for (const p of ligne) if (p) s += (p.color === couleur ? 1 : -1) * VAL[p.type];
  return s;
}

/** Joue une ligne UCI depuis une FEN ; renvoie les coups SAN et la variation de matériel (pour `couleur`). */
export function jouerLigne(fen, pv, couleur, max = 6) {
  const c = new Chess(fen);
  const avant = materiel(c, couleur);
  const coups = [];
  let mat = false;
  for (const u of (pv || []).slice(0, max)) {
    let m;
    try { m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; }
    coups.push(m);
    if (c.isCheckmate()) { mat = true; break; }
  }
  // on n'arrête pas le calcul au milieu d'un échange : on prolonge tant que la dernière prise peut être reprise
  return { coups, delta: materiel(c, couleur) - avant, mat, chess: c };
}

/** Comme jouerLigne, mais sans s'arrêter au milieu d'un échange (on joue les reprises qui suivent, jusqu'à `plafond` coups). */
function jouerLigneComplete(fen, pv, couleur, max = 6, plafond = 8) {
  const c = new Chess(fen);
  const avant = materiel(c, couleur);
  const coups = [];
  let mat = false;
  for (const u of (pv || []).slice(0, plafond)) {
    if (coups.length >= max && !coups.at(-1)?.captured) break;
    let m;
    try { m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; }
    if (coups.length >= max && !m.captured) { c.undo(); break; }
    coups.push(m);
    if (c.isCheckmate()) { mat = true; break; }
  }
  return { coups, delta: materiel(c, couleur) - avant, mat, chess: c };
}

/** Pièces adverses vraiment menacées par `moi` : non défendues, ou attaquées par une pièce de moindre valeur. */
function menaces(c, moi) {
  const adv = moi === 'w' ? 'b' : 'w';
  const res = new Map();
  for (const ligne of c.board()) for (const p of ligne) {
    if (!p || p.color !== adv || p.type === 'k') continue;
    const att = c.attackers(p.square, moi);
    if (!att.length) continue;
    const plusFaible = Math.min(...att.map((s) => VAL[c.get(s).type] || 0));
    const defendue = c.attackers(p.square, adv).length > 0;
    if (!defendue || plusFaible < VAL[p.type]) res.set(p.square, { type: p.type, attaquants: att });
  }
  return res;
}

const fmtEval = (e, moi) => {
  if (!e) return '';
  const signe = moi === 'w' ? 1 : -1;
  if (e.mate !== undefined) return e.mate * signe > 0 ? `mat en ${Math.abs(e.mate)} pour toi` : `mat en ${Math.abs(e.mate)} contre toi`;
  const v = (e.cp * signe) / 100;
  return `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1).replace('.', ',')}`;
};

/**
 * Le meilleur coup expliqué par sa suite (revue d'après-partie seulement).
 * Renvoie { san, raison, ligne: [{ san, fen, de, vers, num }], fenDepart, evMeilleur, evJoue } ou null.
 */
export function expliquerMeilleur(m, fenAvant) {
  if (!m?.meilleur || m.meilleur === m.uci || !m.meilleurPv?.length) return null;
  const moi = m.couleur;
  const adv = moi === 'w' ? 'b' : 'w';
  const best = jouerLigneComplete(fenAvant, m.meilleurPv, moi, 6, 8);
  if (!best.coups.length) return null;
  const joue = jouerLigneComplete(fenAvant, [m.uci, ...(m.repliquePv || [])], moi, 6, 8);
  const p1 = best.coups[0];
  const bSan = sanFr(p1.san);

  // ---- ce que fait le coup lui-même (motif) ----
  const c0 = new Chess(fenAvant);
  const avant = menaces(c0, moi);
  const c1 = new Chess(fenAvant);
  c1.move({ from: p1.from, to: p1.to, promotion: p1.promotion });
  const apres = menaces(c1, moi);
  const nouvelles = [...apres].filter(([sq]) => !avant.has(sq));
  const echec = c1.isCheck();
  const piece = (sq, t) => `${NOM_DEF[t]} en ${sq}`;
  let motif = '';
  if (p1.san.includes('#')) motif = 'fait mat tout de suite';
  else if (p1.flags.includes('k') || p1.flags.includes('q')) motif = 'met ton roi à l’abri en roquant';
  else if (p1.promotion) motif = `va à dame (promotion)`;
  else if (echec && nouvelles.length) motif = `donne échec et attaque en même temps ${piece(nouvelles[0][0], nouvelles[0][1].type)} (double attaque)`;
  else if (nouvelles.length >= 2) motif = `attaque à la fois ${piece(nouvelles[0][0], nouvelles[0][1].type)} et ${piece(nouvelles[1][0], nouvelles[1][1].type)} (double attaque)`;
  else if (p1.captured) {
    const reprise = best.coups[1];
    const echange = reprise?.captured && reprise.to === p1.to && VAL[p1.piece] === VAL[p1.captured];
    const PLUR = { q: 'les dames', r: 'les tours', n: 'les cavaliers', b: 'les fous', p: 'les pions' };
    motif = echange ? `échange ${p1.piece === p1.captured ? PLUR[p1.captured] : 'les pièces'}` : `prend ${NOM_DEF[p1.captured]} en ${p1.to}`;
  }
  else if (echec) motif = 'donne échec';
  else if (nouvelles.length === 1) motif = `menace ${piece(nouvelles[0][0], nouvelles[0][1].type)}`;
  else {
    const rangDepart = moi === 'w' ? '1' : '8';
    const nCoup = +fenAvant.split(' ')[5] || 1;
    if ('nb'.includes(p1.piece) && p1.from[1] === rangDepart && nCoup <= 15) motif = 'développe une pièce';
    else if (p1.piece === 'p' && 'de'.includes(p1.to[0]) && nCoup <= 15) motif = 'prend le centre';
    else if (p1.piece === 'r' && !c1.board().some((l) => l.some((p) => p && p.type === 'p' && p.square[0] === p1.to[0]))) motif = 'place la tour sur la colonne ouverte';
  }

  // ---- ce que la suite permet (résultat) ----
  const ev = m.evalAvant;
  const matPour = ev?.mate !== undefined && ev.mate !== 0 && ((ev.mate > 0) === (moi === 'w'));
  let resultat = '';
  if (best.mat) resultat = `mate en ${Math.ceil(best.coups.length / 2)} coup${best.coups.length > 2 ? 's' : ''}`;
  else if (matPour) resultat = `mène à un mat en ${Math.abs(ev.mate)}`;
  else {
    const gain = best.delta - joue.delta;
    const gagne = nomPerte(best.delta);
    const perdu = nomPerte(-joue.delta);
    if (gain >= 1 && best.delta >= 1) resultat = `gagne ${gagne}${joue.delta <= -1 && perdu ? ` (ton coup, lui, perd ${perdu})` : ''}`;
    else if (gain >= 1 && joue.delta <= -1 && perdu) resultat = `évite de perdre ${perdu}`;
  }
  if (!resultat && !motif.startsWith('fait mat')) {
    // pas de gain de matériel visible : on dit ce que le coup garde
    const signe = moi === 'w' ? 1 : -1;
    const v = (e) => (e?.mate !== undefined ? (e.mate * signe > 0 ? 100 : -100) : (e?.cp || 0) * signe / 100);
    const vBest = v(m.evalAvant), ecart = vBest - v(m.evalApres);
    const mesCoups = best.coups.filter((_, k) => k % 2 === 0);
    if (Math.abs(vBest) < 0.3 && mesCoups.length >= 2 && mesCoups.every((x) => x.san.includes('+')) && ecart >= 1) {
      resultat = 'obtient la nulle par une série d’échecs (échec perpétuel)';
    } else if (ecart >= 1.5) {
      resultat = vBest >= 1 ? 'garde un net avantage' : vBest > -1 ? 'maintient l’équilibre' : 'limite les dégâts (ta position reste difficile)';
    } else if (ecart >= 0.5) {
      resultat = vBest >= 0.5 ? 'garde une meilleure position' : vBest > -1 ? 'tient mieux la position' : 'résiste mieux';
    } else resultat = 'est un peu plus précis';
  }
  if (motif.startsWith('échange') && /^(gagne|évite)/.test(resultat)) motif = ''; // « échange… et gagne » : le gain suffit
  const morceaux = [motif, resultat].filter(Boolean);
  const raison = `${bSan} ${morceaux.join(' et ')}.`;

  // ---- la suite à montrer : 2 ou 3 coups à toi, pas plus ----
  let n = best.mat ? best.coups.length : Math.min(5, best.coups.length);
  while (n < best.coups.length && best.coups[n - 1].captured && best.coups[n].captured) n++; // on finit l'échange
  const ligneCoups = best.coups.slice(0, n);
  const c = new Chess(fenAvant);
  const ligne = ligneCoups.map((x) => {
    const ply = (c.turn() === 'w' ? 0 : 1);
    const num = +c.fen().split(' ')[5];
    c.move({ from: x.from, to: x.to, promotion: x.promotion });
    return { san: sanFr(x.san), fen: c.fen(), de: x.from, vers: x.to, num: ply === 0 ? `${num}.` : `${num}…` };
  });
  return { san: bSan, raison, ligne, fenDepart: fenAvant, evMeilleur: fmtEval(m.evalAvant, moi), evJoue: fmtEval(m.evalApres, moi), adv };
}

const nomPerte = (d) =>(d >= 8 ? 'la dame' : d >= 5 ? 'une tour' : d >= 4 ? 'une pièce et un pion' : d === 2 ? 'la qualité' : d >= 3 ? 'une pièce' : d >= 1 ? 'un pion' : null);

/**
 * Explication d'un coup.
 * m : coup du rapport (categorie, couleur, uci, meilleur, meilleurPv, repliquePv, evalApres, evalAvant…)
 * fenAvant / fenApres : positions autour du coup.
 */
export function expliquer(m, fenAvant, fenApres, { sansMeilleur = false } = {}) {
  const moi = m.couleur;
  const phrases = [];
  const fautif = ['imprecision', 'erreur', 'gaffe', 'manque'].includes(m.categorie);

  // 1) ce que le coup permet à l'adversaire (réplique du moteur)
  if (fautif && m.repliquePv?.length) {
    const ev = m.evalApres;
    const matContre = ev?.mate !== undefined && ev.mate !== 0 && ((ev.mate < 0) === (moi === 'w'));
    if (matContre) {
      phrases.push(`Ce coup permet un mat en ${Math.abs(ev.mate)}.`);
    } else {
      const r = jouerLigne(fenApres, m.repliquePv, moi, 8);
      const p = nomPerte(-r.delta);
      const prem = r.coups[0];
      // (un simple échange n'est pas une perte : on ne parle de prise que si le bilan est négatif)
      const immediat = jouerLigne(fenApres, m.repliquePv, moi, 2);
      if (p && prem?.captured && -immediat.delta >= 1) {
        phrases.push(`L'adversaire prend ${NOM_DEF[prem.captured]} en ${prem.to} (${sanFr(prem.san)}) : tu perds ${p}.`);
      } else if (p) {
        const menace = prem?.san?.includes('+') ? ' (avec échec)' : '';
        phrases.push(`Après ${sanFr(prem?.san || '')}${menace}, l'adversaire gagne ${p} : ${r.coups.map((x) => sanFr(x.san)).join(' ')}.`);
      }
    }
  }

  // 2) ce que le meilleur coup offrait
  if (!sansMeilleur && m.meilleur && m.meilleur !== m.uci && m.categorie !== 'theorique') {
    const ev = m.evalAvant;
    const r = jouerLigne(fenAvant, m.meilleurPv, moi, 6);
    const best = r.coups[0] ? sanFr(r.coups[0].san) : '';
    const matPour = ev?.mate !== undefined && ev.mate !== 0 && ((ev.mate > 0) === (moi === 'w'));
    if (matPour && fautif) phrases.push(`Tu avais un mat en ${Math.abs(ev.mate)} avec ${best}.`);
    else if (r.delta >= 1 && fautif) phrases.push(`Avec ${best}, tu gagnais ${nomPerte(r.delta) || 'du matériel'}.`);
    else if (fautif && r.coups[0]?.captured) phrases.push(`Il fallait prendre ${NOM_DEF[r.coups[0].captured]} : ${best}.`);
  }

  // repli : faute positionnelle (pas de perte de matériel visible dans la ligne du moteur)
  if (!sansMeilleur && fautif && !phrases.length && m.evalAvant && m.evalApres) {
    const signe = moi === 'w' ? 1 : -1;
    const fmt = (e) => (e.mate !== undefined ? (e.mate * signe > 0 ? `mat en ${Math.abs(e.mate)} pour toi` : `mat en ${Math.abs(e.mate)} contre toi`)
      : `${e.cp * signe >= 0 ? '+' : '−'}${Math.abs(e.cp / 100).toFixed(1).replace('.', ',')}`);
    phrases.push(`Ta position passe de ${fmt(m.evalAvant)} à ${fmt(m.evalApres)} (de ton point de vue) : le coup ne perd pas de matériel tout de suite, mais affaiblit ta position ou laisse l'initiative à l'adversaire.`);
  }

  // 3) coups positifs
  if (m.categorie === 'brillant') phrases.push('Sacrifice correct : la pièce laissée en prise ne peut pas être gagnée sans dommage.');
  if (m.categorie === 'tresbon') phrases.push('C’était le seul coup qui gardait l’avantage ou évitait de perdre.');
  if (m.categorie === 'manque' && !phrases.length) phrases.push('L’adversaire venait de faire une faute : il y avait mieux à jouer pour en profiter.');

  return phrases.join(' ');
}
