// Échiquier d'analyse : on joue les coups qu'on veut, le moteur réfléchit en direct et montre ses meilleures options.
// Pour l'étude après la partie uniquement (jamais branché sur une partie chess.com en cours).
import { PIECES } from './pieces.js';
import { reconnaitre, modelesSvg } from './capture.js';
const DEPART = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const COULEURS_FLECHES = ['#81b64c', '#4f8fd6', '#c58af0', '#e8a33d', '#9aa0a6'];
const K = 0.003;
const win = (cp) => 50 + 50 * (2 / (1 + Math.exp(-K * Math.max(-1000, Math.min(1000, cp)))) - 1);
const enCp = (l) => (l.mate !== undefined ? (l.mate === 0 ? -10000 : Math.sign(l.mate) * (10000 - Math.abs(l.mate) * 10)) : l.cp);

let flux = null;        // EventSource de l'analyse en direct
let clavier = null;     // gestionnaire de touches de la page
let reglages = { lignes: 3, moteur: true, fleches: true };
try { Object.assign(reglages, JSON.parse(localStorage.getItem('analyse-reglages') || '{}')); } catch {}
const sauverReglages = () => { try { localStorage.setItem('analyse-reglages', JSON.stringify(reglages)); } catch {} };

/** À appeler en quittant la page : arrête le moteur et les raccourcis clavier. */
let nettoyages = [];    // écouteurs posés hors de la page (à retirer en la quittant)
export function fermerAnalyse() {
  flux?.close(); flux = null;
  nettoyages.forEach((f) => f()); nettoyages = [];
  if (clavier) { document.removeEventListener('keydown', clavier); clavier = null; }
}

export async function vueAnalyse(vue, ctx, chemin = '') {
  fermerAnalyse();
  const { api, esc, etat, Echiquier, Chess, sanFr, formatEval, CAT, toast } = ctx;
  const theme = etat.params?.theme || 'vert';

  // ----- arbre des coups -----
  let compteur = 0;
  const noeud = (fen, parent = null, coup = null) => ({ id: ++compteur, fen, parent, enfants: [], san: coup?.san, uci: coup ? coup.from + coup.to + (coup.promotion || '') : null, de: coup?.from, vers: coup?.to, lignes: null, prof: 0, qualite: null });
  let racine = noeud(DEPART);
  let courant = racine;
  let titre = 'Position de départ';

  // ----- chargement : depuis une partie, une FEN ou vide -----
  const [type, a, b] = chemin.split('/').filter(Boolean);
  if (type === 'partie' && a) {
    try {
      const d = await api('/api/partie/' + encodeURIComponent(a));
      const r = d.rapport;
      racine = noeud(r.fens[0]);
      let n = racine;
      r.coups.forEach((m, i) => {
        const c = new Chess(r.fens[i]);
        const mv = c.move({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), promotion: m.uci[4] });
        const e = noeud(r.fens[i + 1], n, mv);
        n.enfants.push(e); n = e;
      });
      courant = racine;
      for (let k = 0; k < +(b || 0) && courant.enfants[0]; k++) courant = courant.enfants[0];
      titre = `${d.partie.blancs} – ${d.partie.noirs}`;
    } catch { toast('Partie introuvable', 'Analyse depuis la position de départ.'); }
  } else if (type === 'fen' && a) {
    try { racine = noeud(new Chess(decodeURIComponent(a)).fen()); courant = racine; titre = 'Position importée'; } catch {}
  }

  let retourne = false;
  if (type === 'partie' && etat.pseudo && titre.toLowerCase().split(' – ')[1] === etat.pseudo.toLowerCase()) retourne = true;

  vue.innerHTML = `
  <div class="entete-page"><h1>Analyse</h1>
    <div class="discret" id="al-titre">${esc(titre)}</div></div>
  <div class="analyse analyse-libre">
    <div class="zone-plateau">
      <div class="barre-eval" id="al-barre"><div class="blanc"></div><div class="chiffre" id="al-chiffre"></div></div>
      <div class="colonne-plateau theme-${theme} plateau-theme-${theme}">
        <div class="ouverture-al" id="al-ouverture"></div>
        <div class="cadre"><div id="al-plateau"></div></div>
        <div class="commandes">
          <button class="bouton" id="al-debut" title="Début (↑)">⏮</button>
          <button class="bouton" id="al-prec" title="Coup précédent (←)">◀</button>
          <button class="bouton" id="al-suiv" title="Coup suivant (→)">▶</button>
          <button class="bouton" id="al-fin" title="Fin (↓)">⏭</button>
          <button class="bouton" id="al-tourner" title="Retourner l'échiquier (F)">⇅</button>
          <button class="bouton" id="al-meilleur" title="Jouer le meilleur coup (Espace)">★</button>
        </div>
        <div class="commandes secondaires">
          <button class="bouton petit" id="al-capture" title="Reproduire la position d'une capture d'écran (ou Ctrl+V, ou glisser l'image sur l'échiquier)">📷 Capture d’écran</button>
          <input type="file" id="al-fichier-capture" accept="image/*" hidden>
          <button class="bouton petit" id="al-editer" title="Ajouter / retirer des pièces, choisir qui a le trait">✏️ Modifier la position</button>
          <button class="bouton petit fantome" id="al-tourner2" title="Retourner l'échiquier (F)">⇅ Retourner</button>
          <button class="bouton petit fantome" id="al-nouveau">Nouvelle analyse</button>
          <button class="bouton petit fantome" id="al-importer">Coller FEN / PGN</button>
          <button class="bouton petit fantome" id="al-fen">Copier la FEN</button>
          <button class="bouton petit fantome" id="al-pgn">Copier le PGN</button>
          <button class="bouton petit fantome" id="al-suppr">Supprimer la suite</button>
        </div>
      </div>
    </div>
    <aside class="panneau">
      <div class="carte editeur" id="al-editeur" hidden>
        <h3>Modifier la position</h3>
        <div class="ed-capture" id="ed-capture" hidden>
          <img id="ed-apercu" alt="Capture importée">
          <div>
            <div id="ed-capture-msg"></div>
            <button class="bouton petit" id="ed-inverser" title="Si la capture était vue côté noirs (ou blancs) et que la lecture s'est trompée de sens">↻ Inverser le sens</button>
          </div>
        </div>
        <p class="discret petit-texte" style="margin:0 0 8px">Choisis une pièce puis clique sur une case pour la poser (re-clique pour l’enlever).
          Clic droit ou gomme pour retirer. Avec la main, fais glisser une pièce pour la déplacer.</p>
        <div class="palette" id="ed-palette"></div>
        <div class="ed-ligne"><span class="ed-lib">Trait</span>
          <div class="segment" id="ed-trait"><button data-v="w"><span class="pion w"></span> Blancs jouent</button><button data-v="b"><span class="pion b"></span> Noirs jouent</button></div></div>
        <div class="ed-ligne"><span class="ed-lib">Roques</span>
          <div class="ed-roques">
            <label><input type="checkbox" data-r="K"> Blancs O-O</label><label><input type="checkbox" data-r="Q"> Blancs O-O-O</label>
            <label><input type="checkbox" data-r="k"> Noirs O-O</label><label><input type="checkbox" data-r="q"> Noirs O-O-O</label>
          </div></div>
        <div class="ed-ligne ed-boutons">
          <button class="bouton petit" id="ed-depart">Position de départ</button>
          <button class="bouton petit" id="ed-vider">Vider l’échiquier</button>
          <button class="bouton petit" id="ed-tourner">⇅ Retourner</button>
        </div>
        <input class="ed-fen" id="ed-fen" spellcheck="false" title="FEN de la position (modifiable)">
        <div class="ed-erreur" id="ed-erreur"></div>
        <div class="ligne-actions">
          <button class="bouton fantome" id="ed-annuler">Annuler</button>
          <span class="espace"></span>
          <button class="bouton principal" id="ed-valider">Analyser cette position</button>
        </div>
      </div>
      <div class="carte moteur-al">
        <div class="moteur-entete">
          <label class="interrupteur"><input type="checkbox" id="al-moteur" ${reglages.moteur ? 'checked' : ''}><span></span> Stockfish 19</label>
          <span class="eval-grande" id="al-eval">…</span>
          <span class="discret petit-texte" id="al-prof"></span>
          <select id="al-nb" title="Nombre de lignes">${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${n === reglages.lignes ? 'selected' : ''}>${n} ligne${n > 1 ? 's' : ''}</option>`).join('')}</select>
        </div>
        <div id="al-lignes" class="lignes-al"></div>
      </div>
      <div class="carte detail" id="al-qualite"></div>
      <div class="carte coups-al" id="al-coups"></div>
      <p class="discret petit-texte">Joue des coups sur l’échiquier : le moteur réfléchit en direct sur chaque position.
        ← → pour naviguer, Espace pour jouer le meilleur coup. Outil d’étude : à ne pas utiliser pendant une partie en cours.</p>
    </aside>
  </div>
  <dialog id="al-dlg" class="dialogue"><form method="dialog">
    <h2>Coller une FEN ou un PGN</h2>
    <textarea id="al-texte" rows="8" placeholder="FEN (ex. r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3) ou PGN complet"></textarea>
    <div class="ligne-actions"><span class="espace"></span><button class="bouton fantome" value="annuler">Annuler</button><button class="bouton principal" value="ok">Charger</button></div>
  </form></dialog>`;
  const $ = (s) => vue.querySelector(s);
  const plateau = new Echiquier($('#al-plateau'), { retourne });
  $('#al-barre').classList.toggle('retourne', retourne);
  $('#al-plateau').classList.add('jouable');

  // ----- affichage -----
  function cheminDe(n) { const l = []; while (n.parent) { l.unshift(n); n = n.parent; } return l; }

  function aller(n, animer = true) {
    const adjacent = n.parent === courant || courant.parent === n;
    courant = n;
    plateau.position(n.fen, { animer: animer && adjacent });
    plateau.surbrillance(n.de, n.vers);
    const q = n.qualite && CAT[n.qualite.categorie];
    plateau.marquer(q ? n.vers : null, q?.symbole, q?.couleur);
    plateau.interactif((sq) => { try { return new Chess(n.fen).moves({ square: sq, verbose: true }); } catch { return []; } }, (mv) => jouer(mv));
    rendreCoups();
    rendreQualite();
    afficherLignes(n);
    lancerMoteur(n);
    ouverture(n);
  }

  function jouer(mv) {
    const c = new Chess(courant.fen);
    let m;
    try { m = c.move(mv); } catch { return; }
    const uci = m.from + m.to + (m.promotion || '');
    let e = courant.enfants.find((x) => x.uci === uci);
    if (!e) { e = noeud(c.fen(), courant, m); courant.enfants.push(e); evaluerQualite(e); }
    aller(e);
  }

  // ----- qualité du coup joué (même barème que la revue de partie) -----
  function categorieDe(perte, rang1) {
    if (rang1 || perte <= 0.05) return 'meilleur';
    if (perte <= 2) return 'excellent';
    if (perte <= 5) return 'bon';
    if (perte <= 10) return 'imprecision';
    if (perte <= 20) return 'erreur';
    return 'gaffe';
  }
  function evaluerQualite(n) {
    const p = n.parent;
    if (!p?.lignes?.length || p.prof < 12) return;
    const best = p.lignes[0];
    const rang = p.lignes.findIndex((l) => l.pv[0] === n.uci);
    if (rang >= 0) {
      const perte = Math.max(0, win(enCp(best)) - win(enCp(p.lignes[rang])));
      n.qualite = { categorie: categorieDe(perte, rang === 0), perte, meilleur: best.pv[0] };
    } else if (n.lignes?.length && n.prof >= 12) {
      const perte = Math.max(0, win(enCp(best)) - (100 - win(enCp(n.lignes[0]))));
      n.qualite = { categorie: categorieDe(perte, false), perte, meilleur: best.pv[0] };
    } else if (new Chess(n.fen).isCheckmate()) n.qualite = { categorie: 'meilleur', perte: 0 };
  }

  function rendreQualite() {
    const n = courant, el = $('#al-qualite');
    if (!n.parent) { el.innerHTML = '<div class="discret">Joue un coup sur l’échiquier, ou clique une ligne du moteur.</div>'; return; }
    if (!n.qualite) { el.innerHTML = `<div class="titre">${esc(sanFr(n.san))} <span class="discret" style="font-weight:500">· le moteur évalue ce coup…</span></div>`; return; }
    const c = CAT[n.qualite.categorie];
    let mieux = '';
    if (n.qualite.meilleur && n.qualite.meilleur !== n.uci) {
      try { const m = new Chess(n.parent.fen).move({ from: n.qualite.meilleur.slice(0, 2), to: n.qualite.meilleur.slice(2, 4), promotion: n.qualite.meilleur[4] }); mieux = ` Le moteur préférait <b>${esc(sanFr(m.san))}</b>.`; } catch {}
    }
    el.innerHTML = `<div class="titre"><span class="icone-cat" style="background:${c.couleur}">${esc(c.symbole)}</span>
      <span style="color:${c.couleur}">${esc(sanFr(n.san))} : ${esc(c.nom)}</span></div>
      <div class="texte">${n.qualite.categorie === 'meilleur' ? 'C’est le premier choix du moteur.' : `Perte : <b>${n.qualite.perte.toFixed(1).replace('.', ',')}</b> point${n.qualite.perte >= 2 ? 's' : ''} de gain attendu.`}${mieux}</div>`;
  }

  // ----- arbre des coups (variantes entre parenthèses, comme sur Lichess) -----
  function rendreCoups() {
    const html = [];
    const coupHtml = (n, avecNum) => {
      const ply = cheminDe(n).length - 1;
      const blancs = new Chess(n.parent.fen).turn() === 'w';
      const num = blancs ? `${Math.floor(ply / 2) + 1}. ` : avecNum ? `${Math.floor(ply / 2) + 1}… ` : '';
      const q = n.qualite && CAT[n.qualite.categorie];
      const marque = q && ['imprecision', 'erreur', 'gaffe', 'meilleur'].includes(n.qualite.categorie) ? `<span class="pastille-q" style="background:${q.couleur}" title="${esc(q.nom)}">${esc(q.symbole)}</span>` : '';
      return `<span class="coup-al ${n === courant ? 'actif' : ''}" data-id="${n.id}">${num}${esc(sanFr(n.san))}${marque}</span>`;
    };
    const ligne = (depart, avecNum, profondeur) => {
      let n = depart, premier = true;
      while (n) {
        html.push(coupHtml(n, avecNum || premier));
        premier = false;
        const p = n;
        n = n.enfants[0];
        const variantes = p.enfants.slice(1);
        for (const v of variantes) { html.push(`<span class="variante v${Math.min(profondeur, 3)}">(`); ligne(v, true, profondeur + 1); html.push(')</span>'); }
        if (variantes.length) avecNum = true; else avecNum = false;
      }
    };
    for (const [i, e] of racine.enfants.entries()) {
      if (i > 0) html.push('<span class="variante v1">(');
      ligne(e, true, 1);
      if (i > 0) html.push(')</span>');
    }
    $('#al-coups').innerHTML = html.length ? `<div class="arbre">${html.join(' ')}</div>` : '<div class="discret">Aucun coup pour l’instant.</div>';
    const actif = $('#al-coups .coup-al.actif');
    if (actif) {
      const boite = $('#al-coups'), rb = boite.getBoundingClientRect(), ra = actif.getBoundingClientRect();
      if (ra.top < rb.top || ra.bottom > rb.bottom) boite.scrollTop += ra.top - rb.top - rb.height / 2;
    }
  }
  const trouver = (id, n = racine) => { if (n.id === id) return n; for (const e of n.enfants) { const r = trouver(id, e); if (r) return r; } return null; };
  $('#al-coups').onclick = (e) => { const c = e.target.closest('.coup-al'); if (c) aller(trouver(+c.dataset.id)); };

  // ----- moteur en direct -----
  function lancerMoteur(n) {
    flux?.close(); flux = null;
    if (!reglages.moteur) { $('#al-lignes').innerHTML = '<div class="discret">Moteur en pause.</div>'; $('#al-prof').textContent = ''; return; }
    if (n.prof >= 30) return; // déjà analysée à fond
    const url = `/api/direct?fen=${encodeURIComponent(n.fen)}&multipv=${reglages.lignes}`;
    const es = window.serveurLocal ? window.serveurLocal.flux(url) : new EventSource(url);
    flux = es;
    es.addEventListener('info', (ev) => {
      const d = JSON.parse(ev.data);
      if (d.fin) { n.lignes = []; n.fin = d.fin; }
      else if (d.lignes.length && d.profondeur >= n.prof) { n.lignes = d.lignes; n.prof = d.profondeur; n.nps = d.nps; }
      if (d.fini) { es.close(); if (flux === es) flux = null; }
      // la qualité de ce coup et de ses fils dépend de cette analyse
      if (!n.qualite) evaluerQualite(n);
      n.enfants.forEach((e) => { if (!e.qualite) evaluerQualite(e); });
      if (n === courant) { afficherLignes(n); rendreQualite(); }
      if (n.qualite && n === courant) { const q = CAT[n.qualite.categorie]; plateau.marquer(n.vers, q.symbole, q.couleur); rendreCoups(); }
    });
    es.onerror = () => { es.close(); if (flux === es) flux = null; };
  }

  function afficherLignes(n) {
    const box = $('#al-lignes');
    const traitBlanc = n.fen.split(' ')[1] === 'w';
    if (n.fin) {
      $('#al-eval').textContent = n.fin === 'mat' ? (traitBlanc ? '0-1' : '1-0') : '½-½';
      box.innerHTML = `<div class="discret">${n.fin === 'mat' ? 'Échec et mat.' : 'Partie nulle (pat ou matériel insuffisant).'}</div>`;
      plateau.fleches([]); barre(n.fin === 'mat' ? (traitBlanc ? -1000 : 1000) : 0, null);
      return;
    }
    if (!n.lignes?.length) { box.innerHTML = reglages.moteur ? '<div class="discret">Le moteur réfléchit…</div>' : ''; $('#al-eval').textContent = '…'; plateau.fleches([]); return; }
    const vers = (l) => (l.mate !== undefined ? { mate: traitBlanc ? l.mate : -l.mate } : { cp: traitBlanc ? l.cp : -l.cp });
    const html = n.lignes.slice(0, reglages.lignes).map((l, i) => {
      const c = new Chess(n.fen);
      const sans = [];
      for (const u of l.pv.slice(0, 12)) { try { const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); sans.push(m.san); } catch { break; } }
      const num0 = +n.fen.split(' ')[5];
      const texte = sans.map((s, k) => {
        const blanc = traitBlanc ? k % 2 === 0 : k % 2 === 1;
        const num = num0 + Math.floor((k + (traitBlanc ? 0 : 1)) / 2);
        return (blanc ? `${num}. ` : k === 0 ? `${num}… ` : '') + sanFr(s);
      }).join(' ');
      return `<div class="ligne-al" data-i="${i}" style="--c:${COULEURS_FLECHES[i]}">
        <span class="eval-mini ${evalClasse(vers(l))}">${formatEval(vers(l))}</span><span class="pv-al">${esc(texte)}</span></div>`;
    }).join('');
    box.innerHTML = html;
    $('#al-eval').textContent = formatEval(vers(n.lignes[0]));
    $('#al-prof').textContent = `profondeur ${n.prof}${n.nps ? ` · ${(n.nps / 1e6).toFixed(1).replace('.', ',')} M nœuds/s` : ''}`;
    const v0 = vers(n.lignes[0]);
    barre(v0.mate !== undefined ? (v0.mate > 0 ? 1000 : -1000) : v0.cp, v0);
    if (reglages.fleches) {
      plateau.fleches(n.lignes.slice(0, reglages.lignes).map((l, i) => ({
        de: l.pv[0].slice(0, 2), vers: l.pv[0].slice(2, 4), couleur: COULEURS_FLECHES[i], opacite: i === 0 ? 0.9 : 0.6 - i * 0.08,
      })).reverse());
    }
  }
  const evalClasse = (v) => (v.mate !== undefined ? (v.mate > 0 ? 'pos' : 'neg') : v.cp > 50 ? 'pos' : v.cp < -50 ? 'neg' : '');
  function barre(cp, v) {
    const w = 50 + 50 * (2 / (1 + Math.exp(-0.00368 * Math.max(-1000, Math.min(1000, cp)))) - 1);
    $('#al-barre .blanc').style.height = `${w}%`;
    const ch = $('#al-chiffre');
    ch.textContent = v ? (v.mate !== undefined ? `M${Math.abs(v.mate)}` : (Math.abs(v.cp) / 100).toFixed(1).replace('.', ',')) : '';
    const blancMieux = w >= 50;
    ch.style.bottom = blancMieux ? '4px' : ''; ch.style.top = blancMieux ? '' : '4px';
    ch.style.color = blancMieux ? '#23201b' : '#f3ead6';
  }

  // ----- nom d'ouverture -----
  let dernierNom = '';
  async function ouverture(n) {
    if (cheminDe(n).length > 30) { $('#al-ouverture').textContent = dernierNom; return; }
    try {
      const o = await api('/api/ouverture?fen=' + encodeURIComponent(n.fen));
      if (n !== courant) return;
      if (o.nom) dernierNom = `${o.eco} · ${o.nom}`;
      if (!n.parent) dernierNom = '';
      $('#al-ouverture').textContent = dernierNom;
    } catch {}
  }

  // ----- clic sur une ligne du moteur : on joue son premier coup -----
  $('#al-lignes').addEventListener('click', (e) => {
    const l = e.target.closest('.ligne-al');
    const pv = l && courant.lignes?.[+l.dataset.i]?.pv;
    if (pv) jouer({ from: pv[0].slice(0, 2), to: pv[0].slice(2, 4), promotion: pv[0][4] });
  });

  // ----- commandes -----
  const suivant = () => courant.enfants[0] && aller(courant.enfants[0]);
  const precedent = () => courant.parent && aller(courant.parent);
  const debut = () => aller(racine, false);
  const fin = () => { let n = courant; while (n.enfants[0]) n = n.enfants[0]; aller(n, false); };
  const meilleur = () => { const u = courant.lignes?.[0]?.pv?.[0]; if (u) jouer({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); };
  const tourner = () => { retourne = !retourne; plateau.orienter(retourne); $('#al-barre').classList.toggle('retourne', retourne); };
  $('#al-debut').onclick = debut; $('#al-prec').onclick = precedent; $('#al-suiv').onclick = suivant; $('#al-fin').onclick = fin;
  $('#al-tourner').onclick = tourner; $('#al-tourner2').onclick = tourner; $('#al-meilleur').onclick = meilleur;

  // ----- éditeur de position -----
  let edition = null; // { cases: { e1: 'wK', … }, trait, roques: Set, outil }
  const OUTILS = ['main', 'gomme', 'wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];
  const NOMS_OUTILS = { main: 'Déplacer', gomme: 'Gomme', K: 'roi', Q: 'dame', R: 'tour', B: 'fou', N: 'cavalier', P: 'pion' };
  $('#ed-palette').innerHTML = OUTILS.map((o) => `<button class="outil" data-o="${o}" title="${o.length === 2 ? `${o[0] === 'w' ? 'Blanc' : 'Noir'} : ${NOMS_OUTILS[o[1]]}` : NOMS_OUTILS[o]}">${
    o === 'main' ? '✋' : o === 'gomme' ? '🧽' : PIECES[o]}</button>`).join('');

  const lireCases = (fen) => {
    const cases = {};
    fen.split(' ')[0].split('/').forEach((rang, r) => {
      let c = 0;
      for (const ch of rang) {
        if (/\d/.test(ch)) { c += +ch; continue; }
        cases['abcdefgh'[c] + (8 - r)] = (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase();
        c++;
      }
    });
    return cases;
  };
  const placement = (cases) => [8, 7, 6, 5, 4, 3, 2, 1].map((r) => {
    let s = '', vide = 0;
    for (const f of 'abcdefgh') {
      const p = cases[f + r];
      if (!p) { vide++; continue; }
      if (vide) { s += vide; vide = 0; }
      s += p[0] === 'w' ? p[1] : p[1].toLowerCase();
    }
    return s + (vide || '');
  }).join('/');
  // un roque n'est possible que si le roi et la tour sont sur leurs cases d'origine
  const ROQUES = { K: ['e1', 'wK', 'h1', 'wR'], Q: ['e1', 'wK', 'a1', 'wR'], k: ['e8', 'bK', 'h8', 'bR'], q: ['e8', 'bK', 'a8', 'bR'] };
  const roquesPossibles = () => 'KQkq'.split('').filter((r) => edition.roques.has(r)
    && edition.cases[ROQUES[r][0]] === ROQUES[r][1] && edition.cases[ROQUES[r][2]] === ROQUES[r][3]).join('') || '-';
  const fenEdition = () => `${placement(edition.cases)} ${edition.trait} ${roquesPossibles()} - 0 1`;

  function verifier() {
    const pieces = Object.values(edition.cases);
    const nb = (p) => pieces.filter((x) => x === p).length;
    if (nb('wK') !== 1 || nb('bK') !== 1) return 'Il faut exactement un roi blanc et un roi noir.';
    if (Object.entries(edition.cases).some(([sq, p]) => p[1] === 'P' && (sq[1] === '1' || sq[1] === '8'))) return 'Un pion ne peut pas être sur la 1re ou la 8e rangée.';
    if (nb('wP') > 8 || nb('bP') > 8) return 'Pas plus de 8 pions par camp.';
    try { new Chess(fenEdition()); } catch (e) { return 'Position invalide : ' + e.message; }
    // le camp qui n'a pas le trait ne peut pas être en échec (sinon son roi pourrait être pris)
    const inverse = fenEdition().replace(/ [wb] /, edition.trait === 'w' ? ' b ' : ' w ');
    try { if (new Chess(inverse).inCheck()) return `Les ${edition.trait === 'w' ? 'noirs' : 'blancs'} sont en échec alors que c’est aux ${edition.trait === 'w' ? 'blancs' : 'noirs'} de jouer : impossible.`; } catch {}
    return null;
  }

  function dessinerEdition() {
    const fen = fenEdition();
    plateau.position(fen, { animer: false });
    plateau.surbrillance(); plateau.marquer(); plateau.fleches([]);
    $('#ed-fen').value = fen;
    vue.querySelectorAll('#ed-palette .outil').forEach((b) => b.classList.toggle('actif', b.dataset.o === edition.outil));
    vue.querySelectorAll('#ed-trait button').forEach((b) => b.classList.toggle('actif', b.dataset.v === edition.trait));
    vue.querySelectorAll('.ed-roques input').forEach((i) => {
      const [k, pk, t, pt] = ROQUES[i.dataset.r];
      const possible = edition.cases[k] === pk && edition.cases[t] === pt;
      i.disabled = !possible;
      i.checked = possible && edition.roques.has(i.dataset.r);
    });
    const err = verifier();
    $('#ed-erreur').textContent = err || '';
    $('#ed-valider').disabled = !!err;
    barre(0, null);
    // cases à vérifier après lecture d'une capture
    for (const [sq, el] of Object.entries(plateau.caseEl)) el.classList.toggle('a-verifier', !!edition.capture?.aVerifier.has(sq));
    if (edition.capture) {
      const n = edition.capture.aVerifier.size;
      $('#ed-capture-msg').innerHTML = `Position lue sur ta capture.${n ? ` <b>${n} case${n > 1 ? 's' : ''} à vérifier</b> (entourée${n > 1 ? 's' : ''}).` : ''}
        ${edition.capture.traitDeduit ? '' : ' Vérifie aussi qui a le trait.'} Corrige si besoin, puis « Analyser ».`;
    }
  }

  function ouvrirEditeur(depuis = null) {
    flux?.close(); flux = null;
    const [, trait, roques] = courant.fen.split(' ');
    edition = { cases: lireCases(courant.fen), trait, roques: new Set(roques === '-' ? [] : roques.split('')), outil: edition?.outil || 'main', capture: null };
    if (depuis) {
      edition.cases = { ...depuis.cases };
      edition.trait = depuis.trait;
      edition.roques = new Set('KQkq'); // filtrés selon la place des rois et des tours
      edition.capture = { ...depuis, aVerifier: new Set(depuis.incertaines), inverse: false };
      if (retourne !== depuis.retourne) { retourne = depuis.retourne; plateau.orienter(retourne); $('#al-barre').classList.toggle('retourne', retourne); }
      $('#ed-apercu').src = depuis.apercu;
    }
    $('#ed-capture').hidden = !depuis;
    plateau.figer();
    $('#al-editeur').hidden = false;
    vue.querySelectorAll('.moteur-al, #al-qualite, #al-coups').forEach((e) => { e.hidden = true; });
    $('#al-editer').classList.add('actif');
    dessinerEdition();
  }
  function fermerEditeur() {
    edition = null;
    Object.values(plateau.caseEl).forEach((el) => el.classList.remove('a-verifier'));
    $('#al-editeur').hidden = true;
    vue.querySelectorAll('.moteur-al, #al-qualite, #al-coups').forEach((e) => { e.hidden = false; });
    $('#al-editer').classList.remove('actif');
  }

  // clics sur l'échiquier pendant l'édition
  let saisie = null;
  plateau.sansAnnotations = () => !!edition; // pas de flèches au clic droit pendant l'édition
  $('#al-plateau').addEventListener('contextmenu', (e) => { if (edition) e.preventDefault(); });
  $('#al-plateau').addEventListener('pointerdown', (e) => {
    if (!edition) return;
    const sq = plateau.caseSous(e);
    if (!sq) return;
    e.preventDefault();
    edition.capture?.aVerifier.delete(sq);
    if (e.button === 2 || edition.outil === 'gomme') { delete edition.cases[sq]; dessinerEdition(); return; }
    if (edition.outil === 'main') { if (edition.cases[sq]) saisie = sq; return; }
    if (edition.cases[sq] === edition.outil) delete edition.cases[sq];
    else {
      // un seul roi par camp : poser un roi déplace l'ancien
      if (edition.outil[1] === 'K') for (const [k, p] of Object.entries(edition.cases)) if (p === edition.outil) delete edition.cases[k];
      edition.cases[sq] = edition.outil;
    }
    dessinerEdition();
  });
  const lacher = (e) => {
    if (!edition || !saisie) return;
    const sq = plateau.caseSous(e);
    // relâchée hors de l'échiquier : la pièce est retirée (comme sur Lichess)
    if (!sq) delete edition.cases[saisie];
    else if (sq !== saisie) { edition.cases[sq] = edition.cases[saisie]; delete edition.cases[saisie]; }
    saisie = null;
    dessinerEdition();
  };
  window.addEventListener('pointerup', lacher);
  nettoyages.push(() => window.removeEventListener('pointerup', lacher));

  $('#al-editer').onclick = () => (edition ? fermerEditeur() || aller(courant, false) : ouvrirEditeur());
  $('#ed-palette').onclick = (e) => { const b = e.target.closest('.outil'); if (b) { edition.outil = b.dataset.o; dessinerEdition(); } };
  $('#ed-trait').onclick = (e) => { const b = e.target.closest('button'); if (b) { edition.trait = b.dataset.v; dessinerEdition(); } };
  vue.querySelector('.ed-roques').onchange = (e) => { const r = e.target.dataset.r; if (e.target.checked) edition.roques.add(r); else edition.roques.delete(r); dessinerEdition(); };
  $('#ed-depart').onclick = () => { edition.cases = lireCases(DEPART); edition.trait = 'w'; edition.roques = new Set('KQkq'); dessinerEdition(); };
  $('#ed-vider').onclick = () => { edition.cases = {}; edition.roques = new Set(); dessinerEdition(); };
  $('#ed-tourner').onclick = () => { tourner(); dessinerEdition(); };
  $('#ed-fen').onchange = (e) => {
    try {
      const f = e.target.value.trim().split(/\s+/);
      edition.cases = lireCases(f[0]); edition.trait = f[1] === 'b' ? 'b' : 'w';
      edition.roques = new Set(!f[2] || f[2] === '-' ? [] : f[2].split(''));
      dessinerEdition();
    } catch { $('#ed-erreur').textContent = 'FEN illisible.'; }
  };
  $('#ed-annuler').onclick = () => { fermerEditeur(); aller(courant, false); };
  $('#ed-inverser').onclick = () => {
    // rotation de 180° : a1 ↔ h8 (la capture était vue de l'autre côté)
    const tournees = {};
    for (const [sq, p] of Object.entries(edition.cases)) tournees['abcdefgh'[7 - 'abcdefgh'.indexOf(sq[0])] + (9 - +sq[1])] = p;
    edition.cases = tournees;
    edition.capture.inverse = !edition.capture.inverse;
    edition.capture.aVerifier = new Set([...edition.capture.aVerifier].map((sq) => 'abcdefgh'[7 - 'abcdefgh'.indexOf(sq[0])] + (9 - +sq[1])));
    tourner();
    dessinerEdition();
  };

  /** Apprentissage : les cases corrigées (ou douteuses) deviennent de nouveaux modèles pour les prochaines captures. */
  function apprendre() {
    const cap = edition.capture;
    if (!cap) return;
    const miroir = (sq) => 'abcdefgh'[7 - 'abcdefgh'.indexOf(sq[0])] + (9 - +sq[1]);
    const exemples = [];
    for (const k of cap.carte) {
      if (!k.f) continue; // case vide sur la capture
      const sq = cap.inverse ? miroir(k.case) : k.case;
      const final = edition.cases[sq];
      if (!final) continue;
      if (final !== k.piece || cap.incertaines.includes(k.case)) exemples.push({ p: final, f: k.f });
    }
    if (exemples.length) {
      api('/api/gabarits', { method: 'POST', body: { exemples } }).then(() => { modelesCache = null; }).catch(() => {});
      toast('Merci !', `${exemples.length} case${exemples.length > 1 ? 's' : ''} corrigée${exemples.length > 1 ? 's' : ''} : la prochaine lecture de ce thème sera plus juste.`, { duree: 4000 });
    }
  }

  $('#ed-valider').onclick = () => {
    if (verifier()) return;
    const fen = new Chess(fenEdition()).fen();
    const depuisCapture = !!edition.capture;
    apprendre();
    fermerEditeur();
    racine = noeud(fen); courant = racine;
    $('#al-titre').textContent = depuisCapture ? 'Position lue sur une capture' : 'Position modifiée';
    history.replaceState(null, '', '#/analyse/fen/' + encodeURIComponent(fen));
    aller(racine, false);
  };
  // ----- capture d'écran → position -----
  let modelesCache = null;
  async function importerCapture(image) {
    toast('Lecture de la capture…', 'Repérage de l’échiquier et des pièces.', { duree: 2500 });
    try {
      if (!modelesCache) {
        const [{ modeles }, svg] = await Promise.all([api('/api/gabarits'), modelesSvg(PIECES)]);
        modelesCache = [...modeles, ...svg];
      }
      const r = await reconnaitre(image, modelesCache);
      ouvrirEditeur(r);
    } catch (e) {
      toast('Capture illisible', `${e.message}. Essaie une capture centrée sur l’échiquier, ou place les pièces avec « Modifier la position ».`, { duree: 7000 });
    }
  }
  $('#al-capture').onclick = () => $('#al-fichier-capture').click();
  $('#al-fichier-capture').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importerCapture(f); };
  const coller = (e) => {
    const img = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (!img) return;
    e.preventDefault();
    importerCapture(img.getAsFile());
  };
  document.addEventListener('paste', coller);
  nettoyages.push(() => document.removeEventListener('paste', coller));
  const zonePlateau = vue.querySelector('.zone-plateau');
  zonePlateau.addEventListener('dragover', (e) => { if ([...e.dataTransfer.items].some((i) => i.type.startsWith('image/'))) { e.preventDefault(); zonePlateau.classList.add('depot'); } });
  zonePlateau.addEventListener('dragleave', () => zonePlateau.classList.remove('depot'));
  zonePlateau.addEventListener('drop', (e) => {
    zonePlateau.classList.remove('depot');
    const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('image/'));
    if (f) { e.preventDefault(); importerCapture(f); }
  });

  $('#al-moteur').onchange = (e) => { reglages.moteur = e.target.checked; sauverReglages(); lancerMoteur(courant); afficherLignes(courant); };
  $('#al-nb').onchange = (e) => {
    reglages.lignes = +e.target.value; sauverReglages();
    const reset = (n) => { n.prof = 0; n.lignes = null; n.enfants.forEach(reset); };
    reset(racine); aller(courant, false);
  };
  $('#al-nouveau').onclick = () => { location.hash = '#/analyse'; vueAnalyse(vue, ctx, ''); };
  $('#al-suppr').onclick = () => { courant.enfants = []; rendreCoups(); };
  $('#al-fen').onclick = async () => { try { await navigator.clipboard.writeText(courant.fen); toast('FEN copiée', courant.fen, { duree: 3000 }); } catch {} };
  $('#al-pgn').onclick = async () => {
    const c = new Chess(racine.fen);
    for (const n of cheminDe(courant)) c.move(n.san);
    try { await navigator.clipboard.writeText(c.pgn()); toast('PGN copié', 'Ligne actuelle copiée dans le presse-papiers.', { duree: 3000 }); } catch {}
  };
  $('#al-importer').onclick = () => { $('#al-texte').value = ''; $('#al-dlg').showModal(); };
  $('#al-dlg').addEventListener('close', () => {
    if ($('#al-dlg').returnValue !== 'ok') return;
    const t = $('#al-texte').value.trim();
    if (!t) return;
    try {
      if (/^[rnbqkpRNBQKP1-8/]+ [wb] /.test(t)) { location.hash = '#/analyse/fen/' + encodeURIComponent(new Chess(t).fen()); return; }
      const c = new Chess(); c.loadPgn(t);
      const hist = c.history({ verbose: true });
      const depart = c.getHeaders().FEN || DEPART;
      racine = noeud(depart); let n = racine;
      for (const h of hist) { const e = noeud(h.after, n, h); n.enfants.push(e); n = e; }
      $('#al-titre').textContent = [c.getHeaders().White, c.getHeaders().Black].filter(Boolean).join(' – ') || 'PGN importé';
      aller(racine, false);
    } catch (e) { toast('Impossible de lire ce texte', 'Colle une FEN valide ou un PGN complet.'); }
  });

  clavier = (e) => {
    if (edition || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || $('#al-dlg').open) return;
    const k = e.key;
    if (k === 'ArrowRight') suivant(); else if (k === 'ArrowLeft') precedent();
    else if (k === 'ArrowUp' || k === 'Home') debut(); else if (k === 'ArrowDown' || k === 'End') fin();
    else if (k === ' ') meilleur(); else if (k === 'f' || k === 'F') tourner();
    else return;
    e.preventDefault();
  };
  document.addEventListener('keydown', clavier);
  aller(courant, false);
  // capture collée depuis une autre page (ex. l'accueil) : on la lit tout de suite
  if (window.__captureEnAttente) { const img = window.__captureEnAttente; window.__captureEnAttente = null; importerCapture(img); }
}
