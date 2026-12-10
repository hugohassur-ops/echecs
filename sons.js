// Bruitages des coups (synthétisés ici avec Web Audio : aucun fichier son, aucun son copié)
// et voix du coach (synthèse vocale du navigateur, en français). Réglages gardés dans l'appareil.
// chess.js chargé à part (le module reste importable sans lui, par exemple dans les tests Node)
let Chess = null;
import('./lib/chess.js').then((m) => { Chess = m.Chess; }).catch(() => {});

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
if (typeof window !== 'undefined') for (const ev of ['pointerdown', 'keydown', 'touchstart']) {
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

/**
 * Pièce en bois posée sur l'échiquier : un claquement très bref (l'impact) suivi de quelques
 * résonances amorties du bois (synthèse « modale »), comme le son sec et feutré des sites d'échecs.
 */
function bois(c, t, { hauteur = 1, volume = 0.6, sec = 1 } = {}) {
  const sortie = c.createBiquadFilter();
  sortie.type = 'lowpass'; sortie.frequency.value = 5200;
  const maitre = c.createGain(); maitre.gain.value = volume;
  sortie.connect(maitre).connect(c.destination);
  // 1) impact : souffle très court, aigu
  const src = c.createBufferSource();
  src.buffer = bruit(c);
  const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500;
  const gi = c.createGain();
  gi.gain.setValueAtTime(0.55 * sec, t);
  gi.gain.exponentialRampToValueAtTime(0.001, t + 0.006);
  src.connect(hp).connect(gi).connect(sortie);
  src.start(t); src.stop(t + 0.02);
  // 2) corps : résonances du bois (fréquence, amplitude, durée)
  for (const [f, a, d] of [[640, 1, 0.085], [1230, 0.55, 0.05], [1980, 0.3, 0.032], [3050, 0.16, 0.018], [180, 0.35, 0.06]]) {
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f * hauteur, t);
    o.frequency.exponentialRampToValueAtTime(f * hauteur * 0.97, t + d);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(a * 0.5, t + 0.0012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d * sec);
    o.connect(g).connect(sortie);
    o.start(t); o.stop(t + d * sec + 0.02);
  }
}

/** Cloche douce (fin de partie, promotion) : une note avec ses harmoniques. */
function cloche(c, t, freq, { duree = 0.9, volume = 0.12 } = {}) {
  for (const [r, a] of [[1, 1], [2.01, 0.35], [3.02, 0.15], [4.17, 0.08]]) {
    const o = c.createOscillator();
    o.type = 'sine'; o.frequency.value = freq * r;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(volume * a, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duree / r);
    o.connect(g).connect(c.destination);
    o.start(t); o.stop(t + duree + 0.05);
  }
}

/** Bourdonnement bref et grave (coup refusé dans un exercice). */
function buzz(c, t) {
  const o = c.createOscillator(); o.type = 'square'; o.frequency.value = 150;
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.12, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  o.connect(f).connect(g).connect(c.destination);
  o.start(t); o.stop(t + 0.25);
}

const SONS = {
  // déplacement : un « toc » sec et feutré
  coup: (c, t) => bois(c, t),
  // prise : deux pièces qui se heurtent, plus fort et plus clair
  prise: (c, t) => { bois(c, t, { hauteur: 1.32, volume: 0.85, sec: 1.2 }); bois(c, t + 0.022, { hauteur: 0.92, volume: 0.55 }); },
  // roque : le roi puis la tour
  roque: (c, t) => { bois(c, t); bois(c, t + 0.13, { hauteur: 0.93, volume: 0.5 }); },
  // échec : un coup plus vif et plus aigu, avec une petite note d'alerte
  echec: (c, t) => { bois(c, t, { hauteur: 1.18, volume: 0.75, sec: 1.3 }); cloche(c, t + 0.015, 1568, { duree: 0.28, volume: 0.07 }); },
  // promotion : le pion posé puis deux notes qui montent
  promotion: (c, t) => { bois(c, t); cloche(c, t + 0.06, 784, { duree: 0.5, volume: 0.08 }); cloche(c, t + 0.16, 1175, { duree: 0.6, volume: 0.08 }); },
  // échec et mat / fin de partie : le coup, puis un accord de cloche
  mat: (c, t) => { bois(c, t, { hauteur: 1.18, volume: 0.8, sec: 1.3 }); [523, 659, 784].forEach((f, i) => cloche(c, t + 0.09 + i * 0.03, f, { duree: 1.3, volume: 0.08 })); },
  erreur: (c, t) => buzz(c, t),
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
    if (!Chess) return null;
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
// Synthèse vocale de l'appareil (gratuite, hors ligne). Sa qualité dépend des voix installées : on prend
// automatiquement la plus naturelle (voix « naturelles » de Microsoft Edge, voix Premium / améliorées
// d'Apple, Google), et l'utilisateur peut en choisir une autre dans les paramètres.
const PIECE_VOIX = { R: 'roi', D: 'dame', T: 'tour', F: 'fou', C: 'cavalier' };
// les lettres des colonnes, écrites comme on les prononce (sinon « e4 » devient « euh quatre »)
const LETTRE = { a: 'a', b: 'bé', c: 'cé', d: 'dé', e: 'é', f: 'èf', g: 'gé', h: 'hache' };
const CHIFFRE = { 1: 'un', 2: 'deux', 3: 'trois', 4: 'quatre', 5: 'cinq', 6: 'six', 7: 'sept', 8: 'huit' };
const caseVoix = (sq) => `${LETTRE[sq[0]]} ${CHIFFRE[sq[1]]}`;

/** Transforme la notation (« Cxd4+ », « O-O », « exd5 ») en mots faciles à prononcer. */
export function pourLaVoix(texte) {
  return texte
    .replace(/O-O-O/g, 'grand roque').replace(/O-O/g, 'petit roque')
    .replace(/(?<![,\d])\b\d+(\.|…)\s*(?=[RDTFCa-hpg])/g, '')           // numéros de coups (pas « −1,9. »)
    .replace(/\s[?!]{1,2}(?=\s|$)/g, '.').replace(/→/g, ', puis ')
    .replace(/\(([^)]*)\)/g, ', $1,')                                     // parenthèses : simple pause
    .replace(/\b([RDTFC])?([a-h])?([1-8])?(x)?([a-h][1-8])(=([DTFC]))?([+#])?/g, (tout, p, col, rang, x, arr, _, promo, fin) => {
      const mots = [];
      if (p) mots.push(PIECE_VOIX[p]);
      else if (x) mots.push(`le pion ${LETTRE[col] || ''}`);
      if (x) mots.push('prend');
      mots.push(caseVoix(arr));
      if (promo) mots.push(`, promotion en ${PIECE_VOIX[promo]}`);
      if (fin === '+') mots.push(', échec');
      if (fin === '#') mots.push(', échec et mat');
      return mots.join(' ');
    })
    .replace(/−(\d)/g, 'moins $1').replace(/\+(\d)/g, 'plus $1').replace(/(\d),(\d)/g, '$1 virgule $2')
    .replace(/\s*:\s*/g, ' : ').replace(/[«»“”"]/g, '').replace(/…/g, '.')
    .replace(/ +/g, ' ').replace(/ ([,.])/g, '$1').replace(/,\s*,/g, ',').replace(/,\s*\./g, '.').trim();
}

/** Note d'une voix : plus elle est haute, plus la voix est naturelle. */
function noteVoix(v) {
  let n = 0;
  if (/^fr[-_]FR/i.test(v.lang)) n += 40; else if (/^fr/i.test(v.lang)) n += 15; else return -1;
  if (/natural|naturel|neural|premium|enhanced|amélior|siri/i.test(v.name)) n += 100;
  if (/online/i.test(v.name)) n += 30;                     // voix neuronales de Microsoft Edge
  if (/google/i.test(v.name)) n += 35;
  if (/denise|henri|vivienne|eloise|remy|rémy|amélie|amelie|thomas|audrey|aurélie|aurelie|marie|daniel/i.test(v.name)) n += 15;
  // voix anciennes ou « fantaisie » (très robotiques)
  if (/hortense|julie|paul|desktop|compact|eloquence|grandma|grandpa|eddy|flo\b|reed|rocko|sandy|shelley|jacques|bad news|bells|bubbles|jester|organ|trinoids|whisper|zarvox|superstar|wobble|albert|boing|cellos|fred|junior|kathy|ralph/i.test(v.name)) n -= 60;
  if (!v.localService) n += 5;
  return n;
}
export function voixDisponibles() {
  if (typeof window === 'undefined' || !window.speechSynthesis) return [];
  return window.speechSynthesis.getVoices().filter((v) => noteVoix(v) >= 0).sort((a, b) => noteVoix(b) - noteVoix(a));
}
function voixChoisie() {
  const liste = voixDisponibles();
  let nom = null;
  try { nom = localStorage.getItem('entraineur-voix-nom'); } catch {}
  return liste.find((v) => v.name === nom) || liste[0] || null;
}
export function choisirVoixParNom(nom) { try { localStorage.setItem('entraineur-voix-nom', nom || ''); } catch {} }
export function nomVoixActuelle() { return voixChoisie()?.name || ''; }
export const voixNaturelle = (v) => !!v && /natural|naturel|neural|premium|enhanced|amélior|siri|online|google/i.test(v.name);
if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.getVoices(); // lance le chargement de la liste

/**
 * Fait dire un texte au coach, phrase par phrase (pauses naturelles entre les phrases) ;
 * la lecture précédente est interrompue.
 */
export function dire(texte, { forcer = false } = {}) {
  if ((!reglagesSon.voix && !forcer) || typeof window === 'undefined' || !window.speechSynthesis || !texte) return;
  taire();
  const voix = voixChoisie();
  const phrases = pourLaVoix(texte).match(/[^.!?]+[.!?]*/g) || [];
  for (const p of phrases) {
    const s = p.trim();
    if (!s || !/[a-zà-ÿ0-9]/i.test(s)) continue;
    const u = new SpeechSynthesisUtterance(s);
    u.lang = voix?.lang || 'fr-FR';
    if (voix) u.voice = voix;
    u.rate = voixNaturelle(voix) ? 1 : 0.9; // une voix simple articule mieux un peu plus lentement
    u.pitch = 1;
    window.speechSynthesis.speak(u);
  }
}
export function taire() { try { window.speechSynthesis?.cancel(); } catch {} }
