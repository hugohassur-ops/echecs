// Reconnaissance d'une position à partir d'une capture d'écran d'échiquier (100 % local, dans le navigateur).
// 1) repérer la grille 8×8   2) isoler la pièce de chaque case   3) la comparer à des modèles
// 4) déduire le sens de l'échiquier et le trait (case surlignée du dernier coup).
const N = 48;          // taille d'une case après mise à l'échelle
const G = 20;          // grille de la « signature » d'une pièce (G×G)
const COLONNES = 'abcdefgh';

function toile(l, h) { const c = document.createElement('canvas'); c.width = l; c.height = h; return c; }
const lum = (r, g, b) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;

/** Repère l'échiquier : cherche 9 lignes verticales et 9 horizontales régulièrement espacées. */
export function detecterEchiquier(source) {
  const ech = Math.min(1, 1000 / Math.max(source.width, source.height));
  const W = Math.round(source.width * ech), H = Math.round(source.height * ech);
  const cv = toile(W, H), cx = cv.getContext('2d', { willReadFrequently: true });
  cx.drawImage(source, 0, 0, W, H);
  const d = cx.getImageData(0, 0, W, H).data;
  const L = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) L[i] = lum(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  const V = new Float64Array(W), Hr = new Float64Array(H);
  for (let y = 1; y < H; y++) for (let x = 1; x < W; x++) {
    const i = y * W + x;
    V[x] += Math.min(0.25, Math.abs(L[i] - L[i - 1]));
    Hr[y] += Math.min(0.25, Math.abs(L[i] - L[i - W]));
  }
  const pic = (P, x) => Math.max(P[x - 1] || 0, P[x] || 0, P[x + 1] || 0);
  const meilleur = (P, n, s) => {
    let best = { score: -1, o: 0 };
    for (let o = 0; o + 8 * s < n; o++) {
      let sc = 0;
      for (let k = 0; k <= 8; k++) sc += pic(P, Math.round(o + k * s));
      if (sc > best.score) best = { score: sc, o };
    }
    return best;
  };
  let res = null;
  const smin = Math.max(10, Math.min(W, H) / 30), smax = Math.min(W, H) / 8;
  for (let s = smin; s <= smax; s += 0.5) {
    const bx = meilleur(V, W, s), by = meilleur(Hr, H, s);
    // score normalisé par la longueur des lignes (une grande grille a des lignes plus longues)
    const sc = bx.score + by.score;
    if (!res || sc > res.sc) res = { sc, x: bx.o, y: by.o, s };
  }
  if (!res) return null;
  // affinage : position exacte de chaque ligne, puis régression linéaire
  const affiner = (P, o, s) => {
    const xs = [];
    for (let k = 0; k <= 8; k++) {
      const c = Math.round(o + k * s);
      let m = c;
      for (let j = c - 2; j <= c + 2; j++) if ((P[j] || 0) > (P[m] || 0)) m = j;
      xs.push(m);
    }
    const km = 4, xm = xs.reduce((a, b) => a + b, 0) / 9;
    let num = 0, den = 0;
    xs.forEach((x, k) => { num += (k - km) * (x - xm); den += (k - km) ** 2; });
    const pente = num / den;
    return { o: xm - pente * km, s: pente };
  };
  const ax = affiner(V, res.x, res.s), ay = affiner(Hr, res.y, res.s);
  const s = (ax.s + ay.s) / 2;
  return { x: ax.o / ech, y: ay.o / ech, taille: (8 * s) / ech };
}

/** Signature d'une case (pièce isolée du fond, normalisée en taille). */
export function signature(d, largeur, x0, y0) {
  const px = (x, y) => { const i = ((y0 + y) * largeur + (x0 + x)) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  // fond : médiane d'une couronne près du bord de la case
  const cr = [[], [], []];
  for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) {
    const b = Math.min(x, y, N - 1 - x, N - 1 - y);
    if (b > 5) continue;
    const p = px(x, y);
    cr[0].push(p[0]); cr[1].push(p[1]); cr[2].push(p[2]);
  }
  const med = (a) => { a.sort((u, v) => u - v); return a[a.length >> 1]; };
  const fond = [med(cr[0]), med(cr[1]), med(cr[2])];
  // masque de la pièce : loin de la couleur du fond, et pas une surcouche colorée (flèche, surlignage)
  const masque = new Float32Array(N * N), clair = new Float32Array(N * N);
  let n = 0, total = 0, x1 = N, y1 = N, x2 = -1, y2 = -1;
  const rayon2 = (0.47 * N) ** 2;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = x + 0.5 - N / 2, dy = y + 0.5 - N / 2;
    if (dx * dx + dy * dy > rayon2) continue;
    // coin supérieur droit ignoré : chess.com y pose ses icônes (?, ??, !, ★…) qui chevauchent la pièce
    if ((x + 0.5 - N) ** 2 + (y + 0.5) ** 2 < (0.34 * N) ** 2) continue;
    total++;
    const [r, g, b] = px(x, y);
    const diff = Math.hypot(r - fond[0], g - fond[1], b - fond[2]);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const sat = mx ? (mx - mn) / mx : 0;
    if (diff > 42 && !(sat > 0.38 && mx > 80)) {
      const i = y * N + x;
      masque[i] = 1; clair[i] = lum(r, g, b) * 2 - 1; n++;
      if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y;
    }
  }
  const part = n / total;
  if (part < 0.05 || x2 < 0) return { vide: true, part, fond };
  // normalisation : la boîte englobante de la pièce est ramenée sur une grille G×G (proportions gardées)
  const w = x2 - x1 + 1, h = y2 - y1 + 1, cote = Math.max(w, h);
  const ox = x1 - (cote - w) / 2, oy = y1 - (cote - h) / 2;
  const f = new Float32Array(2 * G * G + 2), cpt = new Float32Array(G * G);
  let sommeClair = 0;
  for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) {
    const i = y * N + x;
    if (!masque[i]) continue;
    const gx = Math.min(G - 1, Math.floor(((x - ox) / cote) * G)), gy = Math.min(G - 1, Math.floor(((y - oy) / cote) * G));
    f[gy * G + gx] += 1; f[G * G + gy * G + gx] += clair[i]; cpt[gy * G + gx]++;
    sommeClair += clair[i];
  }
  const aire = (cote / G) ** 2;
  for (let k = 0; k < G * G; k++) {
    if (cpt[k]) f[G * G + k] /= cpt[k];
    f[k] = Math.min(1, f[k] / aire);
  }
  f[2 * G * G] = (h / w) * 2;          // proportions
  f[2 * G * G + 1] = part * 6;         // taille relative
  return { vide: false, part, fond, f: Array.from(f, (v) => Math.round(v * 100) / 100), clair: sommeClair / n };
}

/** Découpe l'échiquier en 64 cases et calcule leurs signatures. */
export function extraireCases(source, cadre) {
  const cv = toile(8 * N, 8 * N), cx = cv.getContext('2d', { willReadFrequently: true });
  cx.imageSmoothingQuality = 'high';
  cx.drawImage(source, cadre.x, cadre.y, cadre.taille, cadre.taille, 0, 0, 8 * N, 8 * N);
  const d = cx.getImageData(0, 0, 8 * N, 8 * N).data;
  const cases = [];
  for (let l = 0; l < 8; l++) for (let c = 0; c < 8; c++) cases.push({ l, c, ...signature(d, 8 * N, c * N, l * N) });
  return { cases, apercu: cv.toDataURL('image/png') };
}

/** Modèles calculés à partir des pièces SVG de l'application (secours pour les thèmes inconnus). */
export async function modelesSvg(PIECES) {
  const res = [];
  for (const [code, svg] of Object.entries(PIECES)) {
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace('<svg ', '<svg width="45" height="45" '));
    await img.decode();
    for (const fondCase of ['#f0d9b5', '#b58863', '#ebecd0', '#739552']) {
      const cv = toile(N, N), cx = cv.getContext('2d', { willReadFrequently: true });
      cx.fillStyle = fondCase; cx.fillRect(0, 0, N, N);
      cx.drawImage(img, 2, 2, N - 4, N - 4);
      const s = signature(cx.getImageData(0, 0, N, N).data, N, 0, 0);
      if (!s.vide) res.push({ p: code, f: s.f, source: 'svg' });
    }
  }
  return res;
}

const distance = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) { const e = a[i] - b[i]; s += e * e; } return s; };

/** Associe chaque case à la pièce la plus proche parmi les modèles. */
export function classer(cases, modeles) {
  return cases.map((q) => {
    if (q.vide) return { ...q, piece: null, confiance: 1 };
    // couleur : clarté moyenne de la pièce ; puis forme parmi les modèles de cette couleur
    const couleur = q.clair >= 0 ? 'w' : 'b';
    const candidats = modeles.filter((m) => m.p[0] === couleur);
    let best = null, second = null;
    for (const m of candidats.length ? candidats : modeles) {
      const dist = distance(q.f, m.f);
      if (!best || dist < best.dist) { if (best && best.p !== m.p) second = best; best = { p: m.p, dist }; }
      else if ((!second || dist < second.dist) && m.p !== best.p) second = { p: m.p, dist };
    }
    // marge relative avec la 2e pièce la plus proche
    const marge = second ? (second.dist - best.dist) / (second.dist + 1e-6) : 1;
    return { ...q, piece: best?.p || null, dist: best?.dist ?? 0, marge };
  });
}

/**
 * Reconstruit la position : sens de l'échiquier (côté blancs ou noirs en bas) et trait
 * (la case d'arrivée du dernier coup est surlignée : la couleur de la pièce qui s'y trouve vient de jouer).
 */
export function reconstruire(classees) {
  let score = 0;
  for (const q of classees) {
    if (!q.piece) continue;
    const bas = q.l >= 4 ? 1 : -1;
    const poids = q.piece[1] === 'P' ? 2 : 1;
    score += (q.piece[0] === 'w' ? bas : -bas) * poids;
  }
  const retourne = score < 0; // blancs en haut
  const nomCase = (q) => (retourne ? COLONNES[7 - q.c] + (q.l + 1) : COLONNES[q.c] + (8 - q.l));
  const cases = {};
  for (const q of classees) if (q.piece) cases[nomCase(q)] = q.piece;
  // cases surlignées : fond différent des deux couleurs habituelles de l'échiquier
  const ref = [0, 1].map((parite) => {
    const f = classees.filter((q) => (q.l + q.c) % 2 === parite).map((q) => q.fond);
    return [0, 1, 2].map((k) => f.map((x) => x[k]).sort((a, b) => a - b)[f.length >> 1]);
  });
  // (les cases normales s'écartent de moins de 12 ; un surlignage orangé sur case foncée donne ≈ 26)
  const surlignees = classees.filter((q) => Math.hypot(...q.fond.map((v, k) => v - ref[(q.l + q.c) % 2][k])) > 18);
  const arrivee = surlignees.filter((q) => q.piece);
  let trait = retourne ? 'b' : 'w', traitDeduit = false;
  if (surlignees.length >= 1 && surlignees.length <= 3 && arrivee.length === 1) {
    trait = arrivee[0].piece[0] === 'w' ? 'b' : 'w';
    traitDeduit = true;
  }
  // cases à vérifier : hésitation entre deux pièces, ou ressemblance nettement moins bonne que les autres
  const dists = classees.filter((q) => q.piece).map((q) => q.dist).sort((a, b) => a - b);
  const mediane = dists[dists.length >> 1] || 0;
  const incertaines = classees.filter((q) => q.piece && (q.marge < 0.15 || q.dist > 2.5 * mediane)).map(nomCase);
  return { cases, retourne, trait, traitDeduit, incertaines, carte: classees.map((q) => ({ case: nomCase(q), f: q.f, piece: q.piece })) };
}

/** Pipeline complet : image → position reconnue. */
export async function reconnaitre(image, modeles) {
  const bmp = image instanceof ImageBitmap ? image : await createImageBitmap(image);
  const cadre = detecterEchiquier(bmp);
  if (!cadre || cadre.taille < 80) throw new Error('Échiquier introuvable dans l’image');
  const { cases, apercu } = extraireCases(bmp, cadre);
  const classees = classer(cases, modeles);
  return { ...reconstruire(classees), apercu, cadre };
}
