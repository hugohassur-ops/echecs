// Mats élémentaires et finales gagnantes : tu joues les blancs, Stockfish défend le roi noir.
// Positions de départ aléatoires, objectif « mat en N » calculé par le moteur, pat et règle des 50 coups surveillés.
const COL = 'abcdefgh';

export const SCENARIOS = [
  {
    id: 'deux-tours', nom: 'Deux tours', sous: 'Roi + 2 tours contre roi', niveau: 1, maxTheorique: 7, pieces: ['wK', 'wR', 'wR', 'bK'], icone: ['wR', 'wR'],
    methode: [
      'C’est le « mat de l’escalier » : les deux tours avancent à tour de rôle, rangée par rangée (ou colonne par colonne).',
      'Une tour coupe le roi adverse (il ne peut pas franchir sa rangée), l’autre donne échec sur la rangée suivante : le roi doit reculer.',
      'Si le roi adverse s’approche d’une tour, éloigne-la sur l’autre aile, le plus loin possible, sans changer de rangée.',
      'Le roi blanc n’est même pas nécessaire. Le mat se donne sur le bord.',
    ],
  },
  {
    id: 'dame', nom: 'Dame', sous: 'Roi + dame contre roi', niveau: 1, maxTheorique: 10, pieces: ['wK', 'wQ', 'bK'], icone: ['wQ'],
    methode: [
      'Rétrécis la « boîte » : place la dame à un saut de cavalier du roi adverse, puis suis-le en gardant cette distance. Il recule vers un bord.',
      'Quand le roi adverse est sur un bord, arrête de pousser avec la dame (risque de pat !) et amène ton roi à deux cases de lui.',
      'Mate : la dame donne échec sur le bord, protégée par ton roi (ou mat du couloir, rois face à face).',
      'Attention au PAT : avant chaque coup de dame, vérifie que le roi adverse a encore une case libre.',
    ],
  },
  {
    id: 'tour', nom: 'Tour', sous: 'Roi + tour contre roi', niveau: 2, maxTheorique: 16, pieces: ['wK', 'wR', 'bK'], icone: ['wR'],
    methode: [
      'La tour enferme le roi adverse dans un rectangle (une « boîte ») que tu rétrécis d’une rangée ou d’une colonne dès que possible.',
      'Ton roi doit aider : amène-le en face du roi adverse (opposition : une case entre les deux rois).',
      'Quand les rois sont face à face, l’échec de la tour sur la rangée le repousse d’une ligne.',
      'Si ce n’est pas le bon moment, fais un coup d’attente avec la tour (en restant sur la même ligne, loin du roi adverse). Le mat se donne sur le bord, rois en opposition.',
    ],
  },
  {
    id: 'deux-fous', nom: 'Deux fous', sous: 'Roi + 2 fous contre roi', niveau: 3, maxTheorique: 19, pieces: ['wK', 'wB', 'wB', 'bK'], icone: ['wB', 'wB'], fousOpposes: true,
    methode: [
      'Les deux fous côte à côte forment une barrière diagonale que le roi adverse ne peut pas traverser.',
      'Avec l’aide de ton roi, repousse le roi adverse vers un bord, puis vers n’importe quel coin.',
      'Le mat se donne dans le coin : un fou donne échec, l’autre et le roi couvrent les cases de fuite.',
      'Près du coin, le pat est fréquent : laisse toujours une case au roi adverse avant le coup final.',
    ],
  },
  {
    id: 'fou-cavalier', nom: 'Fou et cavalier', sous: 'Roi + fou + cavalier contre roi', niveau: 5, maxTheorique: 33, pieces: ['wK', 'wB', 'wN', 'bK'], icone: ['wB', 'wN'],
    methode: [
      'Le plus difficile des mats élémentaires : il n’est possible que dans un coin de la COULEUR DU FOU.',
      '1) Repousse le roi adverse vers un bord avec le roi, le fou et le cavalier qui collaborent.',
      '2) S’il se réfugie dans le mauvais coin, chasse-le le long du bord vers le bon coin avec la manœuvre en « W » du cavalier (méthode de Deletang), le fou contrôlant les cases de sa couleur.',
      'Il faut être efficace : avec une bonne technique, le mat arrive en moins de 34 coups, et la règle des 50 coups s’applique.',
    ],
  },
  {
    id: 'pion', nom: 'Roi et pion', sous: 'Promouvoir puis mater', niveau: 3, pieces: ['wK', 'wP', 'bK'], icone: ['wP'], gagnant: true,
    methode: [
      'Le roi doit être DEVANT son pion : c’est lui qui ouvre le chemin, le pion suit.',
      'Opposition : quand les rois se font face avec une case entre eux, celui qui ne doit pas jouer a l’avantage. Gagne l’opposition pour forcer le passage.',
      'Règle du carré : si le roi adverse est hors du carré du pion, le pion court seul à la promotion.',
      'Promeus en dame (attention au pat !), puis applique la méthode du mat avec la dame.',
    ],
  },
  {
    id: 'dame-pion', nom: 'Dame contre pion en 7e', sous: 'Roi + dame contre roi + pion', niveau: 4, pieces: ['wK', 'wQ', 'bK', 'bP7'], icone: ['wQ', 'bP'], gagnant: true,
    methode: [
      'Le pion noir est à une case de la promotion : il faut l’arrêter avant de mater.',
      'Approche-toi par échecs et clouages pour forcer le roi noir à se placer DEVANT son pion (sur la case de promotion).',
      'Chaque fois qu’il bloque son pion, tu gagnes un temps : rapproche ton roi.',
      'Quand ton roi est assez près, gagne le pion puis mate. (Contre un pion de fou ou de tour, la défense par le pat rend souvent la position nulle : ici, les positions proposées sont gagnantes.)',
    ],
  },
  {
    id: 'dame-tour', nom: 'Dame contre tour', sous: 'Roi + dame contre roi + tour', niveau: 5, maxTheorique: 35, pieces: ['wK', 'wQ', 'bK', 'bR'], icone: ['wQ', 'bR'], gagnant: true,
    methode: [
      'Finale gagnante mais longue : contre la meilleure défense, il faut jusqu’à 31 coups pour gagner la tour et 35 pour mater.',
      'But : séparer la tour de son roi. Repousse le roi noir vers un bord avec ton roi et ta dame en restant protégé des échecs de la tour.',
      'Vise la position de Philidor : la tour défend son roi depuis la case voisine ; un coup d’attente de la dame force la tour à s’éloigner.',
      'Dès que la tour s’éloigne, une fourchette d’échecs de la dame la gagne. Méfie-toi des pats et des échecs perpétuels de la tour.',
    ],
  },
];

const lireProgres = () => { try { return JSON.parse(localStorage.getItem('mats-progres') || '{}'); } catch { return {}; } };
const ecrireProgres = (p) => { try { localStorage.setItem('mats-progres', JSON.stringify(p)); } catch {} };

/** Position aléatoire valide (blancs au trait, aucun roi en échec, rois non adjacents). */
export function genererPosition(sc, Chess, alea = Math.random) {
  for (let essai = 0; essai < 5000; essai++) {
    const pris = new Set(), cases = {};
    let ok = true;
    for (const p of sc.pieces) {
      let sq, tentatives = 0;
      do {
        let f = Math.floor(alea() * 8), r = Math.floor(alea() * 8);
        if (p === 'bP7') { r = 1; f = Math.floor(alea() * 8); }                     // pion noir en 2e rangée (sa 7e)
        if (p === 'wP') r = 1 + Math.floor(alea() * 4);                              // pion blanc en 2e-5e rangée
        if (p === 'bK' && !sc.gagnant) { f = 1 + Math.floor(alea() * 6); r = 1 + Math.floor(alea() * 6); } // roi noir loin des bords
        sq = COL[f] + (r + 1);
        tentatives++;
      } while (pris.has(sq) && tentatives < 50);
      if (pris.has(sq)) { ok = false; break; }
      pris.add(sq);
      cases[sq] = p === 'bP7' ? 'bP' : p;
    }
    if (!ok) continue;
    if (sc.fousOpposes) {
      const fous = Object.entries(cases).filter(([, p]) => p === 'wB').map(([s]) => (COL.indexOf(s[0]) + +s[1]) % 2);
      if (fous[0] === fous[1]) continue;
    }
    const rois = Object.entries(cases).filter(([, p]) => p[1] === 'K').map(([s]) => s);
    if (Math.abs(COL.indexOf(rois[0][0]) - COL.indexOf(rois[1][0])) <= 1 && Math.abs(+rois[0][1] - +rois[1][1]) <= 1) continue;
    const fen = placement(cases) + ' w - - 0 1';
    try {
      const c = new Chess(fen);
      if (c.inCheck() || c.isGameOver()) continue;
      const inverse = new Chess(fen.replace(' w ', ' b '));
      if (inverse.inCheck()) continue;                // le roi noir ne doit pas être en échec
      return fen;
    } catch { continue; }
  }
  throw new Error('Impossible de générer une position');
}

function placement(cases) {
  return [8, 7, 6, 5, 4, 3, 2, 1].map((r) => {
    let s = '', vide = 0;
    for (const f of COL) {
      const p = cases[f + r];
      if (!p) { vide++; continue; }
      if (vide) { s += vide; vide = 0; }
      s += p[0] === 'w' ? p[1] : p[1].toLowerCase();
    }
    return s + (vide || '');
  }).join('/');
}

/** Étoiles selon le nombre de coups joués comparé à l'optimum du moteur. */
export function etoiles(coups, optimum, indices, maxTheorique = null) {
  // mat trop lointain pour que le moteur le voie : on compare au maximum théorique de la finale
  if (!optimum && maxTheorique) optimum = Math.round(maxTheorique * 0.85);
  if (!optimum) return indices ? 1 : coups <= 40 ? 2 : 1;
  let e = coups <= optimum + 2 ? 3 : coups <= Math.round(optimum * 1.5) + 4 ? 2 : 1;
  if (indices) e = Math.max(1, e - 1);
  return e;
}

// ---------------- pages ----------------
export function vueListeMats(vue, ctx) {
  const { esc } = ctx;
  const prog = lireProgres();
  const icone = (codes) => codes.map((c) => `<span class="mini-piece">${ctx.PIECES[c]}</span>`).join('');
  vue.innerHTML = `
  <div class="entete-page"><div><a class="retour" href="#/entrainement">← Entraînement</a><h1>Mats élémentaires</h1></div>
    <div class="discret petit-texte">Tu as les blancs, Stockfish défend. Positions aléatoires : chaque essai est différent.</div></div>
  <div class="grille-mats">${SCENARIOS.map((s) => {
    const p = prog[s.id];
    return `<a class="carte-mat" href="#/entrainement/mats/${s.id}">
      <div class="cm-icone"><span class="mini-piece">${ctx.PIECES.wK}</span>${icone(s.icone)}<span class="cm-contre">contre</span><span class="mini-piece">${ctx.PIECES.bK}</span></div>
      <div class="cm-nom">${esc(s.nom)}</div><div class="discret petit-texte">${esc(s.sous)}</div>
      <div class="cm-pied"><span class="niveau" title="Difficulté">${'●'.repeat(s.niveau)}${'○'.repeat(5 - s.niveau)}</span>
        <span class="etoiles">${p ? '★'.repeat(p.etoiles) + '☆'.repeat(3 - p.etoiles) : '☆☆☆'}</span>
        ${p ? `<span class="discret petit-texte">${p.reussites} réussite${p.reussites > 1 ? 's' : ''}</span>` : ''}</div>
    </a>`;
  }).join('')}</div>
  <p class="discret petit-texte" style="margin-top:14px">Conseil : fais-les dans l’ordre. Deux cavaliers seuls ne peuvent pas forcer le mat : c’est pour ça qu’ils n’y sont pas.</p>`;
}

export async function vueMat(vue, ctx, id) {
  const { api, esc, etat, Echiquier, Chess, sanFr, toast } = ctx;
  const sc = SCENARIOS.find((s) => s.id === id);
  if (!sc) { location.hash = '#/entrainement/mats'; return; }
  const theme = etat.params?.theme || 'vert';
  vue.innerHTML = `
  <div class="entete-page"><div><a class="retour" href="#/entrainement/mats">← Mats élémentaires</a><h1>${esc(sc.nom)}</h1>
    <div class="discret">${esc(sc.sous)} · difficulté ${'●'.repeat(sc.niveau)}${'○'.repeat(5 - sc.niveau)}</div></div></div>
  <div class="entrainement">
    <div class="colonne-plateau theme-${theme} plateau-theme-${theme}">
      <div class="consigne" id="mt-consigne"></div>
      <div class="cadre"><div id="mt-plateau"></div></div>
    </div>
    <aside class="carte ex-panneau">
      <div class="pb-course" id="mt-compteurs"></div>
      <div id="mt-etat" class="pb-infos"></div>
      <div class="ligne-actions">
        <button class="bouton" id="mt-indice">💡 Indice</button>
        <button class="bouton" id="mt-annuler" title="Annuler ton dernier coup">↶ Annuler</button>
        <button class="bouton" id="mt-reessayer" title="Reprendre cette même position depuis le début">↺ Réessayer</button>
        <span class="espace"></span>
        <button class="bouton principal" id="mt-nouvelle">Nouvelle position</button>
      </div>
      <details class="methode" open><summary>📘 La méthode</summary><ol>${sc.methode.map((m) => `<li>${esc(m)}</li>`).join('')}</ol></details>
    </aside>
  </div>`;
  const $ = (s) => vue.querySelector(s);
  const plateau = new Echiquier($('#mt-plateau'));
  $('#mt-plateau').classList.add('jouable');
  let jeu, optimum = null, coups = 0, indices = 0, fini = false, historique = [], reflexion = false, fenDepart = null;
  const consigne = (html, cls = '') => { const c = $('#mt-consigne'); c.className = 'consigne ' + cls; c.innerHTML = html; };
  const compteurs = () => {
    if (jeu) vue.dataset.fen = jeu.fen(); // position courante (utile pour le débogage et les tests)
    $('#mt-compteurs').innerHTML = `<div><small>Tes coups</small><b>${coups}</b></div><div><small>Objectif</small><b title="${optimum ? 'Calculé par Stockfish' : 'Maximum théorique de cette finale (meilleure défense)'}">${optimum ? `mat en ${optimum}` : sc.maxTheorique ? `≤ ${sc.maxTheorique} coups` : '…'}</b></div>
      <div><small>Indices</small><b>${indices}</b></div><div><small>50 coups</small><b>${Math.floor((jeu?.fen().split(' ')[4] || 0) / 2)}/50</b></div>`;
  };
  const evaluer = (fen, profondeur = 16) => api('/api/evaluer', { method: 'POST', body: { fen, profondeur, multipv: 1 } });

  async function nouvelle() {
    fini = false; coups = 0; indices = 0; historique = []; optimum = null;
    consigne('Préparation d’une position…');
    let fen = genererPosition(sc, Chess);
    // finales « gagnantes » : on vérifie avec le moteur que la position est bien gagnée pour les blancs
    if (sc.gagnant) {
      for (let k = 0; k < 8; k++) {
        const e = await evaluer(fen, 18);
        const l = e.lines?.[0];
        if (l && ((l.mate ?? 0) > 0 || (l.cp ?? 0) >= 500)) break;
        fen = genererPosition(sc, Chess);
      }
    }
    fenDepart = fen;
    reprendre();
    try { const e = await evaluer(fen, 22); if (jeu.fen() === fen && e.lines?.[0]?.mate > 0) { optimum = e.lines[0].mate; compteurs(); } } catch {}
  }

  // même position, depuis le début (compteurs remis à zéro, l'objectif du moteur est gardé)
  function reprendre() {
    if (!fenDepart) return;
    fini = false; coups = 0; indices = 0; historique = [];
    jeu = new Chess(fenDepart);
    plateau.position(fenDepart, { animer: false }); plateau.surbrillance(); plateau.marquer(); plateau.fleches([]);
    $('#mt-etat').innerHTML = '';
    compteurs();
    consigne('<span class="pion w"></span> Les blancs jouent : <b>mate le roi noir</b>');
    jouable();
  }

  function jouable() {
    plateau.interactif((sq) => { if (fini || reflexion) return []; try { return jeu.moves({ square: sq, verbose: true }); } catch { return []; } }, jouer);
  }

  function terminer(ok, msg) {
    fini = true; plateau.figer();
    if (ok) {
      const e = etoiles(coups, optimum, indices, sc.maxTheorique);
      const p = lireProgres();
      const ancien = p[sc.id] || { etoiles: 0, reussites: 0, meilleur: null };
      p[sc.id] = { etoiles: Math.max(ancien.etoiles, e), reussites: ancien.reussites + 1, meilleur: ancien.meilleur ? Math.min(ancien.meilleur, coups) : coups };
      ecrireProgres(p);
      consigne(`✓ Échec et mat en <b>${coups}</b> coup${coups > 1 ? 's' : ''} ! ${'★'.repeat(e)}${'☆'.repeat(3 - e)}`, 'ok');
      $('#mt-etat').innerHTML = `<div class="ex-retour ok">${optimum ? `Le moteur matait en ${optimum} coups.` : sc.maxTheorique ? `Avec la meilleure défense, cette finale se gagne toujours en ${sc.maxTheorique} coups au plus.` : ''} ${e === 3 ? 'Technique parfaite.' : 'Recommence pour viser 3 étoiles.'}</div>`;
    } else {
      consigne(`✗ ${msg}`, 'ko');
      $('#mt-etat').innerHTML = `<div class="ex-retour ko">${esc(msg)} Clique « Nouvelle position » ou annule ton dernier coup.</div>`;
    }
  }

  async function jouer(mv) {
    if (fini || reflexion) return;
    let m;
    try { m = jeu.move(mv); } catch { return; }
    historique.push(m);
    coups++;
    plateau.position(jeu.fen()); plateau.surbrillance(m.from, m.to); plateau.fleches([]);
    compteurs();
    if (jeu.isCheckmate()) return terminer(true);
    if (jeu.isStalemate()) return terminer(false, 'Pat ! Le roi noir n’a plus de coup légal sans être en échec : partie nulle.');
    if (jeu.isInsufficientMaterial()) return terminer(false, 'Matériel insuffisant pour mater : partie nulle.');
    if (jeu.isThreefoldRepetition()) return terminer(false, 'Triple répétition : partie nulle.');
    if (jeu.isDrawByFiftyMoves()) return terminer(false, 'Règle des 50 coups : partie nulle.');
    // réponse du roi noir (Stockfish)
    reflexion = true;
    consigne('Le roi noir cherche à s’échapper…');
    try {
      const e = await evaluer(jeu.fen(), 14);
      const u = e.lines?.[0]?.pv?.[0];
      if (!u) throw new Error();
      const r = jeu.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      historique.push(r);
      plateau.position(jeu.fen()); plateau.surbrillance(r.from, r.to);
      const l = e.lines[0];
      // position après la réponse : le moteur indique « mat en N » restant (de son point de vue, négatif = il se fait mater)
      if (l.mate !== undefined && l.mate < 0) $('#mt-etat').innerHTML = `<div class="discret">Mat forcé en ${-l.mate} (meilleur jeu).</div>`;
      else if (l.mate === undefined && l.cp > -300) $('#mt-etat').innerHTML = '<div class="ex-retour ko">Attention : la position n’est plus gagnante (matériel perdu ?).</div>';
    } catch { toast('Moteur indisponible', 'Réessaie dans un instant.'); }
    reflexion = false;
    compteurs();
    if (jeu.isGameOver()) {
      if (jeu.isCheckmate()) return terminer(false, 'Les noirs t’ont maté !');
      return terminer(false, jeu.isInsufficientMaterial() ? 'Le roi noir a pris ta pièce : matériel insuffisant, partie nulle.' : 'Partie nulle.');
    }
    consigne(`<span class="pion w"></span> À toi : <b>${jeu.inCheck() ? 'tu es en échec !' : 'continue'}</b>`);
  }

  $('#mt-indice').onclick = async () => {
    if (fini || reflexion || !jeu) return;
    indices++; compteurs();
    const e = await evaluer(jeu.fen(), 18);
    const u = e.lines?.[0]?.pv?.[0];
    if (u) {
      plateau.fleches([{ de: u.slice(0, 2), vers: u.slice(2, 4), couleur: '#81b64c', opacite: 0.9 }]);
      try { toast('Indice', `Le moteur joue ${sanFr(new Chess(jeu.fen()).move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san)}.`, { duree: 3000 }); } catch {}
    }
  };
  $('#mt-annuler').onclick = () => {
    if (reflexion || historique.length < 1) return;
    // annule la réponse noire puis ton coup
    if (historique.length >= 2 && historique.at(-1).color === 'b') { jeu.undo(); historique.pop(); }
    jeu.undo(); historique.pop(); coups = Math.max(0, coups - 1); fini = false;
    plateau.position(jeu.fen()); plateau.surbrillance(); plateau.fleches([]);
    consigne('<span class="pion w"></span> Coup annulé : à toi.');
    $('#mt-etat').innerHTML = '';
    compteurs(); jouable();
  };
  $('#mt-nouvelle').onclick = nouvelle;
  await nouvelle();
}
