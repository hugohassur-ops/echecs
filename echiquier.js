// Échiquier : grille 8×8 de cases égales + pièces SVG en position absolue + flèches.
import { PIECES } from './pieces.js';
import { sonEntre } from './sons.js';

const COLONNES = 'abcdefgh';

/** FEN → liste { type: 'wN', case: 'g1' } */
function lirePlacement(fen) {
  const res = [];
  fen.split(' ')[0].split('/').forEach((rang, r) => {
    let c = 0;
    for (const ch of rang) {
      if (/\d/.test(ch)) { c += +ch; continue; }
      const couleur = ch === ch.toUpperCase() ? 'w' : 'b';
      res.push({ type: couleur + ch.toUpperCase(), case: COLONNES[c] + (8 - r) });
      c++;
    }
  });
  return res;
}

export class Echiquier {
  constructor(racine, { retourne = false } = {}) {
    this.racine = racine;
    this.retourne = retourne;
    this.elements = []; // { el, type, case }
    racine.innerHTML = '';
    racine.classList.add('plateau');
    this.cases = document.createElement('div');
    this.cases.className = 'cases';
    this.couchePieces = document.createElement('div');
    this.couchePieces.className = 'pieces';
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('class', 'fleches');
    this.svg.setAttribute('viewBox', '0 0 8 8');
    this.badge = document.createElement('div');
    this.badge.className = 'badge-coup';
    this.badge.hidden = true;
    this.marques = document.createElement('div');
    this.marques.className = 'marques';
    // tes annotations (clic droit) : cases colorées sous les pièces, flèches au-dessus de tout
    this.coucheCases = document.createElement('div');
    this.coucheCases.className = 'cases-perso';
    this.svgPerso = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svgPerso.setAttribute('class', 'fleches fleches-perso');
    this.svgPerso.setAttribute('viewBox', '0 0 8 8');
    this.annotations = { fleches: new Map(), cases: new Map() };
    racine.append(this.cases, this.coucheCases, this.marques, this.couchePieces, this.svg, this.svgPerso, this.badge);
    this.dessinerCases();
    // Interaction : clic sur une pièce puis sur une case (ou glisser-déposer).
    // Clic droit (glisser) : flèche ; clic droit sur une case : case colorée ; clic gauche : tout effacer.
    // Maj = vert, Ctrl = rouge, Alt = bleu (comme sur chess.com).
    this.racine.addEventListener('pointerdown', (e) => {
      if (e.button === 2) return this.debutAnnotation(e);
      if (e.button !== 0) return;
      this.effacerAnnotations();
      this.surPointeur(e);
    });
    this.racine.addEventListener('contextmenu', (e) => e.preventDefault());
    this.racine.addEventListener('pointermove', (e) => this.apercuAnnotation(e));
  }

  // ---------- annotations au clic droit ----------
  couleurAnnotation(e, surCase) {
    if (e.shiftKey) return '#4f9a3a';
    if (e.ctrlKey || e.metaKey) return '#d9473a';
    if (e.altKey) return '#3d86c6';
    return surCase ? '#e0533d' : '#f0a020';
  }

  debutAnnotation(e) {
    e.preventDefault();
    if (this.sansAnnotations?.()) return; // ex. éditeur de position : le clic droit y efface une pièce
    const sq = this.caseSous(e);
    if (!sq) return;
    this.droit = { de: sq, couleur: this.couleurAnnotation(e, false), couleurCase: this.couleurAnnotation(e, true) };
    const fin = (ev) => {
      if (ev.button !== 2) return;
      window.removeEventListener('pointerup', fin);
      const d = this.droit;
      this.droit = null;
      const vers = this.caseSous(ev);
      if (!d || !vers) { this.dessinerAnnotations(); return; }
      if (vers === d.de) {
        // même case : la colorer (ou l'effacer si elle l'est déjà dans cette couleur)
        const ex = this.annotations.cases.get(vers);
        if (ex === d.couleurCase) this.annotations.cases.delete(vers); else this.annotations.cases.set(vers, d.couleurCase);
      } else {
        const cle = d.de + vers;
        const ex = this.annotations.fleches.get(cle);
        if (ex?.couleur === d.couleur) this.annotations.fleches.delete(cle);
        else this.annotations.fleches.set(cle, { de: d.de, vers, couleur: d.couleur });
      }
      this.dessinerAnnotations();
    };
    window.addEventListener('pointerup', fin);
  }

  apercuAnnotation(e) {
    if (!this.droit || !(e.buttons & 2)) return;
    const vers = this.caseSous(e);
    if (vers === this.droit.vers) return;
    this.droit.vers = vers;
    this.dessinerAnnotations();
  }

  effacerAnnotations() {
    if (!this.annotations.fleches.size && !this.annotations.cases.size) return;
    this.annotations.fleches.clear();
    this.annotations.cases.clear();
    this.dessinerAnnotations();
  }

  dessinerAnnotations() {
    this.coucheCases.innerHTML = '';
    for (const [sq, couleur] of this.annotations.cases) {
      const [x, y] = this.xy(sq);
      const d = document.createElement('div');
      d.style.transform = `translate(${x * 100}%, ${y * 100}%)`;
      d.style.background = couleur;
      this.coucheCases.appendChild(d);
    }
    this.svgPerso.innerHTML = '';
    for (const f of this.annotations.fleches.values()) this.dessinerFleche(f.de, f.vers, f.couleur, 0.8);
    // flèche en cours de tracé
    if (this.droit?.vers && this.droit.vers !== this.droit.de) this.dessinerFleche(this.droit.de, this.droit.vers, this.droit.couleur, 0.55);
  }

  /** Flèche « chess.com » : corps épais + pointe ; en L pour un saut de cavalier. */
  dessinerFleche(de, vers, couleur, opacite) {
    const ns = 'http://www.w3.org/2000/svg';
    const [x1, y1] = this.xy(de).map((v) => v + 0.5);
    const [x2, y2] = this.xy(vers).map((v) => v + 0.5);
    const dx = x2 - x1, dy = y2 - y1;
    const cavalier = (Math.abs(dx) === 1 && Math.abs(dy) === 2) || (Math.abs(dx) === 2 && Math.abs(dy) === 1);
    const pts = [[x1, y1]];
    if (cavalier) pts.push(Math.abs(dy) === 2 ? [x1, y2] : [x2, y1]); // d'abord les 2 cases, puis la case de côté
    const [ax, ay] = pts.at(-1);
    const L = Math.hypot(x2 - ax, y2 - ay);
    const ux = (x2 - ax) / L, uy = (y2 - ay) / L, nx = -uy, ny = ux;
    const corps = 0.2, tete = 0.44, largeTete = 0.52;
    const pointe = [x2 - ux * 0.12, y2 - uy * 0.12];
    const base = [pointe[0] - ux * tete, pointe[1] - uy * tete];
    const g = document.createElementNS(ns, 'g');
    g.setAttribute('opacity', opacite);
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', `M${pts.map(([x, y]) => `${x},${y}`).join(' L')} L${base[0]},${base[1]}`);
    p.setAttribute('fill', 'none'); p.setAttribute('stroke', couleur); p.setAttribute('stroke-width', corps);
    p.setAttribute('stroke-linejoin', 'miter'); p.setAttribute('stroke-linecap', 'butt');
    const t = document.createElementNS(ns, 'polygon');
    t.setAttribute('points', [pointe, [base[0] + nx * largeTete / 2, base[1] + ny * largeTete / 2], [base[0] - nx * largeTete / 2, base[1] - ny * largeTete / 2]].map((q) => q.join(',')).join(' '));
    t.setAttribute('fill', couleur);
    g.append(p, t);
    this.svgPerso.appendChild(g);
  }

  /**
   * Active le jeu à la souris. legaux(case) → [{ to, promotion? }] ; onCoup({ from, to, promotion }).
   */
  interactif(legaux, onCoup) { this.legaux = legaux; this.onCoup = onCoup; this.deselectionner(); }
  figer() { this.legaux = null; this.onCoup = null; this.deselectionner(); }

  caseSous(e) {
    const r = this.racine.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * 8), y = Math.floor(((e.clientY - r.top) / r.height) * 8);
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    const c = this.retourne ? 7 - x : x, rg = this.retourne ? y : 7 - y;
    return COLONNES[c] + (rg + 1);
  }

  surPointeur(e) {
    if (!this.legaux) return;
    const sq = this.caseSous(e);
    if (!sq) return;
    if (this.selection && this.cibles?.some((m) => m.to === sq)) { this.jouer(this.selection, sq); return; }
    const coups = this.legaux(sq);
    if (!coups.length) { this.deselectionner(); return; }
    this.selection = sq;
    this.cibles = coups;
    this.afficherMarques();
    // glisser-déposer
    const el = this.elements.find((x) => x.case === sq)?.el;
    if (!el) return;
    const r = this.racine.getBoundingClientRect();
    el.style.transition = 'none'; el.style.zIndex = 5;
    const deplacer = (ev) => {
      const x = (ev.clientX - r.left) / r.width * 8 - 0.5, y = (ev.clientY - r.top) / r.height * 8 - 0.5;
      el.style.transform = `translate(${x * 100}%, ${y * 100}%)`;
    };
    const lacher = (ev) => {
      window.removeEventListener('pointermove', deplacer); window.removeEventListener('pointerup', lacher);
      el.style.transition = ''; el.style.zIndex = '';
      const cible = this.caseSous(ev);
      if (cible && cible !== sq && this.cibles?.some((m) => m.to === cible)) this.jouer(sq, cible, true);
      else this.placer(el, sq);
    };
    window.addEventListener('pointermove', deplacer);
    window.addEventListener('pointerup', lacher);
  }

  jouer(de, vers) {
    const promo = this.cibles.find((m) => m.to === vers && m.promotion) ? 'q' : undefined;
    this.deselectionner();
    const version = this.versionPosition;
    this.onCoup?.({ from: de, to: vers, promotion: promo });
    // coup refusé (la page n'a pas affiché de nouvelle position) : chaque pièce retourne sur sa case,
    // sinon la pièce glissée restait là où on l'avait lâchée, par-dessus une autre
    setTimeout(() => { if (this.versionPosition === version) this.recaler(); }, 0);
  }

  /** Replace toutes les pièces sur leur case (après un glisser-déposer refusé). */
  recaler() {
    for (const e of this.elements) { e.el.style.transition = ''; e.el.style.zIndex = ''; this.placer(e.el, e.case); }
  }

  deselectionner() { this.selection = null; this.cibles = null; this.afficherMarques(); }

  afficherMarques() {
    this.marques.innerHTML = '';
    if (!this.selection) return;
    const ajout = (sq, cls) => {
      const [x, y] = this.xy(sq);
      const d = document.createElement('div');
      d.className = cls;
      d.style.transform = `translate(${x * 100}%, ${y * 100}%)`;
      this.marques.appendChild(d);
    };
    ajout(this.selection, 'marque-sel');
    for (const m of this.cibles) ajout(m.to, this.elements.some((x) => x.case === m.to) ? 'marque-prise' : 'marque-point');
  }

  /** Coordonnées d'affichage (0..7) d'une case selon l'orientation. */
  xy(sq) {
    const c = COLONNES.indexOf(sq[0]), r = +sq[1] - 1;
    return this.retourne ? [7 - c, r] : [c, 7 - r];
  }

  dessinerCases() {
    this.cases.innerHTML = '';
    this.caseEl = {};
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const c = this.retourne ? 7 - x : x;
        const r = this.retourne ? y : 7 - y;
        const sq = COLONNES[c] + (r + 1);
        const d = document.createElement('div');
        d.className = 'case ' + ((c + r) % 2 === 1 ? 'claire' : 'foncee');
        if (x === 0) d.insertAdjacentHTML('beforeend', `<span class="coord rangee">${r + 1}</span>`);
        if (y === 7) d.insertAdjacentHTML('beforeend', `<span class="coord colonne">${COLONNES[c]}</span>`);
        this.cases.appendChild(d);
        this.caseEl[sq] = d;
      }
    }
  }

  placer(el, sq) {
    const [x, y] = this.xy(sq);
    el.style.transform = `translate(${x * 100}%, ${y * 100}%)`;
  }

  /** Affiche une position ; anime les pièces qui bougent (appariement par type au plus proche). */
  position(fen, { animer = true } = {}) {
    this.versionPosition = (this.versionPosition || 0) + 1;
    // un coup a été joué (ou on change de position) : tes flèches de réflexion disparaissent
    const placement = fen.split(' ')[0];
    if (this._placement && placement !== this._placement) this.effacerAnnotations();
    // bruitage du coup (un saut de plusieurs coups reste silencieux)
    if (animer && this._fen && !this.silencieux) sonEntre(this._fen, fen);
    this._fen = fen;
    this._placement = placement;
    this.racine.classList.toggle('sans-anim', !animer);
    const cibles = lirePlacement(fen);
    const libres = [...this.elements];
    const garde = [];
    const restantes = [];
    // 1) pièces déjà en place
    for (const t of cibles) {
      const i = libres.findIndex((e) => e.type === t.type && e.case === t.case);
      if (i >= 0) {
        const e = libres.splice(i, 1)[0];
        // remet la pièce sur sa case : après un coup refusé, la pièce glissée était restée là où on l'avait lâchée
        this.placer(e.el, e.case);
        e.el.style.transition = ''; e.el.style.zIndex = '';
        garde.push(e);
      } else restantes.push(t);
    }
    // 2) pièces qui se déplacent : même type, case la plus proche
    for (const t of restantes) {
      const [tx, ty] = this.xy(t.case);
      let best = -1, dist = Infinity;
      libres.forEach((e, i) => {
        if (e.type !== t.type) return;
        const [x, y] = this.xy(e.case);
        const d = Math.hypot(x - tx, y - ty);
        if (d < dist) { dist = d; best = i; }
      });
      let e;
      if (best >= 0) e = libres.splice(best, 1)[0];
      else {
        const el = document.createElement('div');
        el.className = 'piece';
        el.innerHTML = PIECES[t.type];
        e = { el, type: t.type, case: t.case };
        this.placer(el, t.case);
        if (animer) { el.style.opacity = '0'; requestAnimationFrame(() => { el.style.opacity = ''; }); }
        this.couchePieces.appendChild(el);
      }
      e.case = t.case;
      this.placer(e.el, t.case);
      garde.push(e);
    }
    // 3) pièces prises
    for (const e of libres) {
      if (animer) { e.el.classList.add('sortie'); setTimeout(() => e.el.remove(), 220); } else e.el.remove();
    }
    this.elements = garde;
  }

  orienter(retourne) {
    if (retourne === this.retourne) return;
    this.retourne = retourne;
    this.dessinerCases();
    this.elements.forEach((e) => this.placer(e.el, e.case));
    if (this._dernier) this.surbrillance(...this._dernier);
    if (this._badge) this.marquer(...this._badge);
    if (this._fleches) this.fleches(this._fleches);
    this.dessinerAnnotations();
  }

  surbrillance(de, vers) {
    this._dernier = [de, vers];
    Object.values(this.caseEl).forEach((d) => d.classList.remove('dernier'));
    if (de) this.caseEl[de]?.classList.add('dernier');
    if (vers) this.caseEl[vers]?.classList.add('dernier');
  }

  /** Pastille de catégorie dans le coin de la case d'arrivée. */
  marquer(sq, symbole, couleur) {
    this._badge = [sq, symbole, couleur];
    if (!sq) { this.badge.hidden = true; return; }
    const [x, y] = this.xy(sq);
    this.badge.hidden = false;
    this.badge.textContent = symbole;
    this.badge.style.background = couleur;
    this.badge.style.left = `${(x + 1) * 12.5}%`;
    this.badge.style.top = `${y * 12.5}%`;
    this.badge.style.animation = 'none';
    void this.badge.offsetWidth;
    this.badge.style.animation = '';
  }

  /** fleches : [{ de, vers, couleur, opacite }] */
  fleches(liste = []) {
    this._fleches = liste;
    const ns = 'http://www.w3.org/2000/svg';
    this.svg.innerHTML = '';
    const defs = document.createElementNS(ns, 'defs');
    this.svg.appendChild(defs);
    liste.forEach((f, i) => {
      const id = 'pointe' + i;
      const m = document.createElementNS(ns, 'marker');
      m.setAttribute('id', id); m.setAttribute('viewBox', '0 0 10 10');
      m.setAttribute('refX', '5'); m.setAttribute('refY', '5');
      m.setAttribute('markerWidth', '3.2'); m.setAttribute('markerHeight', '3.2'); m.setAttribute('orient', 'auto');
      m.innerHTML = `<path d="M0,0 L10,5 L0,10 z" fill="${f.couleur}"/>`;
      defs.appendChild(m);
      const [x1, y1] = this.xy(f.de).map((v) => v + 0.5);
      const [x2, y2] = this.xy(f.vers).map((v) => v + 0.5);
      const L = Math.hypot(x2 - x1, y2 - y1);
      const k = (L - 0.42) / L;
      const l = document.createElementNS(ns, 'line');
      l.setAttribute('x1', x1); l.setAttribute('y1', y1);
      l.setAttribute('x2', x1 + (x2 - x1) * k); l.setAttribute('y2', y1 + (y2 - y1) * k);
      l.setAttribute('stroke', f.couleur); l.setAttribute('stroke-width', '0.17');
      l.setAttribute('stroke-linecap', 'round'); l.setAttribute('opacity', f.opacite ?? 0.85);
      l.setAttribute('marker-end', `url(#${id})`);
      this.svg.appendChild(l);
    });
  }
}
