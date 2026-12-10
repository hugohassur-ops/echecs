// Bruitages des coups (synthétisés ici avec Web Audio : aucun fichier son, aucun son copié)
// et voix du coach (synthèse vocale du navigateur, en français). Réglages gardés dans l'appareil.
import { Chess } from './lib/chess.js';

// ---------- réglages (par appareil) ----------
const lire = (k, defaut) => { try { const v = localStorage.getItem(k); return v == null ? defaut : v === '1'; } catch { return defaut; } };
const ecrire = (k, v) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch {} };
export const reglagesSon = {
  get sons() { return lire('entraineur-sons', true); },
  set sons(v) { ecrire('entraineur-sons', v); },
  get voix() { return lire('entraineur-voix', true); },
  set voix(v) { ecrire('entraineur-voix', v); if (!v) taire(); },
};

// ---------- moteur audio ----------
let ctx = null;
function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
// iPhone : le son n'est autorisé qu'après un premier geste de l'utilisateur
for (const ev of ['pointerdown', 'keydown', 'touchstart']) {
  window.addEventListener(ev, () => { if (reglagesSon.sons) audio(); }, { once: true, passive: true, capture: true });
}

let bruitBlanc = null;
function bruit(c) {
  if (bruitBlanc) return bruitBlanc;
  const b = c.createBuffer(1, Math.floor(c.sampleRate * 0.25), c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return (bruitBlanc = b);
}

/** « Toc » de bois : un claquement filtré + un petit corps grave. */
function toc(c, t, { freq = 1700, q = 6, volume = 0.5, duree = 0.07, corps = 190 } = {}) {
  const src = c.createBufferSource();
  src.buffer = bruit(c);
  const filtre = c.createBiquadFilter();
  filtre.type = 'bandpass'; filtre.frequency.value = freq; filtre.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(volume, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + duree);
  src.connect(filtre).connect(g).connect(c.destination);
  src.start(t); src.stop(t + duree + 0.02);
  if (corps) {
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(corps, t);
    o.frequency.exponentialRampToValueAtTime(corps * 0.6, t + duree);
    const go = c.createGain();
    go.gain.setValueAtTime(volume * 0.6, t);
    go.gain.exponentialRampToValueAtTime(0.001, t + duree * 1.4);
    o.connect(go).connect(c.destination);
    o.start(t); o.stop(t + duree * 1.5);
  }
}

/** Note brève (échec, promotion, fin de partie). */
function note(c, t, freq, { duree = 0.18, volume = 0.18, type = 'triangle' } = {}) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(volume, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.001, t + duree);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + duree + 0.02);
}

const SONS = {
  coup: (c, t) => toc(c, t),
  prise: (c, t) => { toc(c, t, { freq: 2600, q: 3, volume: 0.75, duree: 0.09, corps: 140 }); toc(c, t + 0.035, { freq: 1300, q: 5, volume: 0.45, duree: 0.07, corps: 0 }); },
  roque: (c, t) => { toc(c, t); toc(c, t + 0.11, { freq: 1500 }); },
  echec: (c, t) => { toc(c, t, { volume: 0.4 }); note(c, t + 0.01, 988, { duree: 0.16 }); note(c, t + 0.09, 1319, { duree: 0.2 }); },
  promotion: (c, t) => { toc(c, t); [659, 880, 1175].forEach((f, i) => note(c, t + 0.05 + i * 0.07, f, { duree: 0.16, volume: 0.14 })); },
  mat: (c, t) => { toc(c, t, { freq: 2200, volume: 0.6 }); [523, 659, 784].forEach((f) => note(c, t + 0.05, f, { duree: 0.7, volume: 0.1, type: 'sine' })); },
  erreur: (c, t) => { note(c, t, 220, { duree: 0.16, volume: 0.15, type: 'square' }); note(c, t + 0.12, 175, { duree: 0.2, volume: 0.13, type: 'square' }); },
};

/** Joue un bruitage : 'coup', 'prise', 'roque', 'echec', 'promotion', 'mat', 'erreur'. */
export function jouerSon(type) {
  if (!reglagesSon.sons || !SONS[type]) return;
  const c = audio();
  if (!c || c.state !== 'running') return;
  try { SONS[type](c, c.currentTime + 0.005); } catch {}
}

/** Le bon bruit pour un coup chess.js (verbose) dans la position d'arrivée `apres`. */
export function sonDuCoup(m, apres) {
  if (apres?.isCheckmate?.()) return 'mat';
  if (apres?.inCheck?.()) return 'echec';
  if (m.promotion) return 'promotion';
  if (m.flags.includes('k') || m.flags.includes('q')) return 'roque';
  if (m.captured) return 'prise';
  return 'coup';
}

/**
 * Bruitage d'un changement de position sur un échiquier : on retrouve le coup joué entre les deux
 * positions (en avant, ou en arrière quand on recule d'un coup). Un saut de plusieurs coups est silencieux.
 */
export function sonEntre(fenAvant, fenApres) {
  if (!reglagesSon.sons || !fenAvant || !fenApres) return;
  const pl = (f) => f.split(' ')[0];
  if (pl(fenAvant) === pl(fenApres)) return;
  const chercher = (de, vers) => {
    let c;
    try { c = new Chess(de); } catch { return null; }
    for (const m of c.moves({ verbose: true })) {
      c.move(m);
      if (pl(c.fen()) === pl(vers)) { const s = sonDuCoup(m, c); c.undo(); return s; }
      c.undo();
    }
    return null;
  };
  const s = chercher(fenAvant, fenApres) || chercher(fenApres, fenAvant);
  if (s) jouerSon(s);
}

// ---------- voix du coach ----------
const PIECE_VOIX = { R: 'roi', D: 'dame', T: 'tour', F: 'fou', C: 'cavalier' };
/** Transforme la notation (« Cxd4+ », « O-O », « exd5 ») en mots à prononcer. */
export function pourLaVoix(texte) {
  return texte
    .replace(/O-O-O/g, 'grand roque').replace(/O-O/g, 'petit roque')
    .replace(/(?<![,\d])\b\d+(\.|…)\s*(?=[RDTFCa-hO])/g, '')            // numéros de coups (pas « −1,9. »)
    .replace(/\s[?!]{1,2}(?=\s|$)/g, '').replace(/→/g, ' à ')
    .replace(/\b([RDTFC])?([a-h])?([1-8])?(x)?([a-h][1-8])(=([DTFC]))?([+#])?/g, (tout, p, col, rang, x, arr, _, promo, fin, pos, s) => {
      // « ta dame en f3 » : une case, pas un coup
      if (!p && !x && !promo && !fin && /\b(en|sur|case|la case)\s$/.test(s.slice(Math.max(0, pos - 9), pos))) return arr.toUpperCase().split('').join(' ');
      const mots = [];
      mots.push(p ? PIECE_VOIX[p] : (x ? `pion ${(col || '').toUpperCase()}`.trim() : 'pion'));
      if (x) mots.push('prend');
      mots.push(arr.toUpperCase().split('').join(' '));
      if (promo) mots.push(`promotion en ${PIECE_VOIX[promo]}`);
      if (fin === '+') mots.push('échec');
      if (fin === '#') mots.push('mat');
      return mots.join(' ');
    })
    .replace(/[−]/g, 'moins ').replace(/\+(\d)/g, 'plus $1')
    .replace(/ +/g, ' ');
}

let voixFr = null;
function choisirVoix() {
  const voix = window.speechSynthesis?.getVoices?.() || [];
  voixFr = voix.find((v) => /^fr(-|_)FR/i.test(v.lang) && /amelie|amélie|thomas|audrey|marie|google/i.test(v.name))
    || voix.find((v) => /^fr(-|_)FR/i.test(v.lang)) || voix.find((v) => /^fr/i.test(v.lang)) || null;
}
if (window.speechSynthesis) { choisirVoix(); window.speechSynthesis.addEventListener?.('voiceschanged', choisirVoix); }

/** Fait dire un texte au coach (le précédent est interrompu). */
export function dire(texte) {
  if (!reglagesSon.voix || !window.speechSynthesis || !texte) return;
  taire();
  const u = new SpeechSynthesisUtterance(pourLaVoix(texte));
  u.lang = 'fr-FR';
  if (voixFr) u.voice = voixFr;
  u.rate = 1.05;
  window.speechSynthesis.speak(u);
}
export function taire() { try { window.speechSynthesis?.cancel(); } catch {} }
