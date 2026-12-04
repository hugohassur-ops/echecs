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

const nomPerte = (d) => (d >= 8 ? 'la dame' : d >= 5 ? 'une tour' : d >= 4 ? 'une pièce et un pion' : d === 2 ? 'la qualité' : d >= 3 ? 'une pièce' : d >= 1 ? 'un pion' : null);

/**
 * Explication d'un coup.
 * m : coup du rapport (categorie, couleur, uci, meilleur, meilleurPv, repliquePv, evalApres, evalAvant…)
 * fenAvant / fenApres : positions autour du coup.
 */
export function expliquer(m, fenAvant, fenApres) {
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
  if (m.meilleur && m.meilleur !== m.uci && m.categorie !== 'theorique') {
    const ev = m.evalAvant;
    const r = jouerLigne(fenAvant, m.meilleurPv, moi, 6);
    const best = r.coups[0] ? sanFr(r.coups[0].san) : '';
    const matPour = ev?.mate !== undefined && ev.mate !== 0 && ((ev.mate > 0) === (moi === 'w'));
    if (matPour && fautif) phrases.push(`Tu avais un mat en ${Math.abs(ev.mate)} avec ${best}.`);
    else if (r.delta >= 1 && fautif) phrases.push(`Avec ${best}, tu gagnais ${nomPerte(r.delta) || 'du matériel'}.`);
    else if (fautif && r.coups[0]?.captured) phrases.push(`Il fallait prendre ${NOM_DEF[r.coups[0].captured]} : ${best}.`);
  }

  // repli : faute positionnelle (pas de perte de matériel visible dans la ligne du moteur)
  if (fautif && !phrases.length && m.evalAvant && m.evalApres) {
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
