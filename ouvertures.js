// Entraînement aux ouvertures : catalogue ECO complet, apprentissage guidé, entraînement de mémoire (révision espacée).
// Chaque coup vient du catalogue de référence (Lichess, CC0) et a été vérifié par Stockfish 19.
import { dire as direVoix, jouerSon } from './sons.js';
const cleFen = (fen) => fen.split(' ').slice(0, 4).join(' ');
/** La voix du coach lit un message affiché (sans les balises). */
const parler = (html) => direVoix(String(html).replace(/<[^>]+>/g, '').replace(/[⚠✓✗≈🎉⏳📖🎯]/gu, '').replace(/\s+/g, ' ').trim());
let filtreCatalogue = { q: '', camp: 'w', tri: 'recommandees' };

/** Tes résultats réels avec cette ouverture (au moins 5 parties). */
function mesResultats(f, camp) {
  const s = f.mesParties?.[camp];
  if (!s || s.n < 5) return null;
  return { n: s.n, score: s.pts / s.n };
}
// familles « fourre-tout » (débuts sans système précis) et réponses à un gambit adverse : pas de vraies ouvertures à choisir
const GENERIQUES = ['queens-pawn-game', 'kings-pawn-game', 'indian-defense'];
const reponseAGambit = (f) => /Gambit (Accepted|Declined)|Countergambit (Accepted|Declined)|Gambit, with /.test(f.nom);
// une note n'est fiable que si l'ouverture a assez de variantes étudiées
// (« Queen's Indian Defense, with e3 » n'est qu'un morceau de l'ouest-indienne : pas une ouverture à part)
const fiable = (f) => f.variantes >= 8 && !GENERIQUES.includes(f.id) && !reponseAGambit(f) && !f.nom.includes(', ');

/** Score de recommandation : efficace, à ta portée, assez étudiée, et tes propres résultats quand il y en a. */
function scoreReco(f, camp) {
  const n = f.notes || {};
  let s = (n.efficacite ?? 1) - 0.6 * ((n.difficulte ?? 3) - 1) + 0.4 * Math.log10(f.variantes);
  if (!fiable(f)) s -= 3;
  const r = mesResultats(f, camp);
  if (r) s += (r.score - 0.5) * 2;
  return s;
}
const recommandee = (f) => fiable(f) && (f.notes?.efficacite ?? 0) >= 3 && (f.notes?.difficulte ?? 5) <= 3;
const etoilesHtml = (e) => { if (e == null) return ''; const plein = Math.floor(e), demi = e % 1 ? 1 : 0; return '★'.repeat(plein) + (demi ? '⯪' : '') + '☆'.repeat(5 - plein - demi); };
const pointsHtml = (d) => (d == null ? '' : '●'.repeat(d) + '○'.repeat(5 - d));

const fmtEval = (cp) => (cp == null ? '' : Math.abs(cp) >= 1900 ? (cp > 0 ? '+M' : '−M') : `${cp >= 0 ? '+' : '−'}${(Math.abs(cp) / 100).toFixed(2).replace('.', ',')}`);
const VERDICTS = {
  bon: { lib: 'Théorique et sain', classe: 'v-bon', sym: '✓' },
  douteux: { lib: 'Théorique mais douteux', classe: 'v-douteux', sym: '?!' },
  mauvais: { lib: 'Théorique mais objectivement mauvais', classe: 'v-mauvais', sym: '?' },
};

// ---------------- Catalogue ----------------
export async function vueCatalogue(vue, ctx) {
  const { api, esc } = ctx;
  vue.innerHTML = '<div class="chargement discret">Chargement des ouvertures…</div>';
  const { familles } = await api('/api/ouvertures');
  const aReviser = familles.flatMap((f) => ['w', 'b'].filter((c) => f.revision?.[c]?.aReviser).map((c) => ({ f, c, n: f.revision[c].aReviser })));
  const carte = (f) => {
    const camp = f.camp;
    const s = f.mesParties?.[camp];
    const r = mesResultats(f, camp);
    const n = f.notes || {};
    const badges = [
      recommandee(f) ? '<span class="badge-ouv reco" title="Efficace (★★★ ou plus) et à ta portée (difficulté 3 ou moins)">Recommandée pour toi</span>' : '',
      r && r.score >= 0.55 ? `<span class="badge-ouv fort" title="${r.n} parties, ${Math.round(r.score * 100)} % des points">Ton point fort</span>` : '',
      r && r.score <= 0.4 ? `<span class="badge-ouv faible" title="${r.n} parties, ${Math.round(r.score * 100)} % des points">À retravailler</span>` : '',
      reponseAGambit(f) ? '<span class="badge-ouv neutre" title="Ce n’est pas une ouverture qu’on choisit : c’est la façon de répondre quand l’adversaire joue ce gambit">Réponse à un gambit</span>' : '',
      f.variantes < 8 && !reponseAGambit(f) ? '<span class="badge-ouv neutre" title="Peu de variantes dans la théorie : notes à prendre avec prudence">Peu étudiée</span>' : '',
    ].join('');
    return `<a class="carte-ouv" href="#/entrainement/ouvertures/${f.id}">
      <div class="co-tete"><span class="co-eco">${esc(f.eco)}</span>${f.fiche ? '<span title="Fiche explicative">📘</span>' : ''}</div>
      <div class="co-nom">${esc(f.nomFr)}</div>
      <div class="co-coups">${esc(f.coupsBase.map((x, i) => (i % 2 ? '' : `${i / 2 + 1}.`) + ctx.sanFr(x)).join(' '))}</div>
      <div class="co-notes">
        <span title="Efficacité : évaluation Stockfish en fin de théorie, de ton point de vue (${n.detail?.evalFin != null ? fmtEval(n.detail.evalFin * (camp === 'w' ? 1 : -1)) : '?'} pour les blancs)">Efficacité <b class="etoiles">${etoilesHtml(n.efficacite)}</b></span>
        <span title="Difficulté : ${n.detail?.positions ?? '?'} positions à connaître, variantes de ${n.detail?.longueur ?? '?'} coups en moyenne">Difficulté <b class="niveau">${pointsHtml(n.difficulte)}</b></span>
      </div>
      ${badges ? `<div class="co-badges">${badges}</div>` : ''}
      <div class="co-pied"><span>${f.variantes} variante${f.variantes > 1 ? 's' : ''}</span>${s?.n ? `<span class="mini-stat">${s.n} partie${s.n > 1 ? 's' : ''} · ${Math.round((100 * s.pts) / s.n)} %</span>` : ''}</div>
    </a>`;
  };
  const TRIS = {
    recommandees: (a, b) => scoreReco(b, b.camp) - scoreReco(a, a.camp),
    efficaces: (a, b) => (b.notes?.efficacite ?? 0) - (a.notes?.efficacite ?? 0) || (a.notes?.difficulte ?? 5) - (b.notes?.difficulte ?? 5),
    faciles: (a, b) => (a.notes?.difficulte ?? 5) - (b.notes?.difficulte ?? 5) || (b.notes?.efficacite ?? 0) - (a.notes?.efficacite ?? 0),
    variantes: (a, b) => b.variantes - a.variantes,
    alpha: (a, b) => a.nomFr.localeCompare(b.nomFr, 'fr'),
  };
  const rendre = () => {
    const camp = filtreCatalogue.camp;
    const q = filtreCatalogue.q.trim().toLowerCase();
    const duCamp = familles.filter((f) => f.camp === camp);
    const repertoire = duCamp.filter((f) => f.mesParties?.[camp]?.n)
      .sort((a, b) => (GENERIQUES.includes(b.id) ? b.mesParties[camp].n / 3 : b.mesParties[camp].n) - (GENERIQUES.includes(a.id) ? a.mesParties[camp].n / 3 : a.mesParties[camp].n)).slice(0, 8);
    const liste = duCamp.filter((f) => !q || f.nomFr.toLowerCase().includes(q) || f.nom.toLowerCase().includes(q) || f.eco.toLowerCase().includes(q))
      .sort(TRIS[filtreCatalogue.tri]);
    vue.querySelector('#co-repertoire').innerHTML = repertoire.length
      ? `<h2 class="titre-section">Ton répertoire ${camp === 'w' ? 'avec les blancs' : 'avec les noirs'} <span class="discret">(d’après tes parties chess.com)</span></h2><div class="grille-ouv">${repertoire.map(carte).join('')}</div>` : '';
    vue.querySelector('#co-grille').innerHTML = liste.map(carte).join('') || '<div class="vide">Aucune ouverture ne correspond.</div>';
    vue.querySelector('#co-compte').textContent = `${liste.length} ouverture${liste.length > 1 ? 's' : ''}`;
    vue.querySelector('#co-titre').textContent = camp === 'w' ? 'Toutes les ouvertures des blancs' : 'Toutes les défenses des noirs';
  };
  vue.innerHTML = `
  <div class="entete-page"><div><a class="retour" href="#/entrainement">← Entraînement</a><h1>Ouvertures</h1></div>
    <div class="discret petit-texte">${familles.length} ouvertures · ${familles.reduce((a, f) => a + f.variantes, 0)} variantes nommées (catalogue ECO Lichess), chaque coup vérifié par Stockfish 19</div></div>
  <nav class="onglets onglets-camp" id="co-camp">
    <a data-v="w" class="${filtreCatalogue.camp === 'w' ? 'actif' : ''}"><span class="pion w"></span> Mes ouvertures avec les blancs</a>
    <a data-v="b" class="${filtreCatalogue.camp === 'b' ? 'actif' : ''}"><span class="pion b"></span> Mes défenses avec les noirs</a>
  </nav>
  ${aReviser.length ? `<section class="carte bloc revision-jour"><h3>À réviser aujourd’hui</h3>
    <div class="puces">${aReviser.map(({ f, c, n }) => `<a class="bouton petit" href="#/entrainement/ouvertures/${f.id}/${c}/entrainer">${esc(f.nomFr)} ${c === 'w' ? '<span class="pion w"></span>' : '<span class="pion b"></span>'} · ${n} position${n > 1 ? 's' : ''}</a>`).join('')}</div></section>` : ''}
  <section id="co-repertoire"></section>
  <section><h2 class="titre-section" id="co-titre"></h2>
    <div class="filtres">
      <input type="search" id="co-q" placeholder="Rechercher (ex. sicilienne, Caro, C41)…" value="${esc(filtreCatalogue.q)}">
      <label class="tri-ouv">Trier par
        <select id="co-tri">${[['recommandees', 'Recommandées pour toi'], ['efficaces', 'Les plus efficaces'], ['faciles', 'Les plus faciles'], ['variantes', 'Les plus riches en variantes'], ['alpha', 'Ordre alphabétique']]
          .map(([v, l]) => `<option value="${v}" ${filtreCatalogue.tri === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <span class="compteur" id="co-compte"></span>
    </div>
    <p class="legende-ouv discret petit-texte"><b>Efficacité ★</b> : évaluation de Stockfish en fin de variante théorique, de ton point de vue, comparée à une ouverture classique (et pénalisée si la théorie contient des coups douteux).
      <b>Difficulté ●</b> : nombre de positions à connaître pour ton camp (+1 si l’ouverture est très tranchante ou très longue).
      <b>Recommandée pour toi</b> : efficacité ★★★ ou plus, difficulté 3 ou moins. Tes résultats réels comptent dans le tri dès 5 parties.</p>
    <div class="grille-ouv" id="co-grille"></div></section>`;
  vue.querySelector('#co-q').oninput = (e) => { filtreCatalogue.q = e.target.value; rendre(); };
  vue.querySelector('#co-tri').onchange = (e) => { filtreCatalogue.tri = e.target.value; rendre(); };
  vue.querySelector('#co-camp').onclick = (e) => {
    const b = e.target.closest('a'); if (!b) return;
    filtreCatalogue.camp = b.dataset.v;
    vue.querySelectorAll('#co-camp a').forEach((x) => x.classList.toggle('actif', x === b));
    rendre();
  };
  rendre();
}

// ---------------- Une ouverture : apprendre / je joue seul ----------------
// Le serveur envoie le RÉPERTOIRE : la théorie du catalogue, approfondie par Stockfish (au moins jusqu'au
// 9e coup), avec à ton tour LE coup à apprendre (`principal`) et au tour de l'adversaire toutes ses
// réponses sensées (la préférée de Stockfish en premier) et celles qu'on t'a jouées sur chess.com.
const LIB_MOTEUR = {
  bon: { lib: 'Bon coup (Stockfish)', classe: 'v-bon', sym: '✓' },
  douteux: { lib: 'Coup douteux (Stockfish)', classe: 'v-douteux', sym: '?!' },
  mauvais: { lib: 'Erreur (Stockfish)', classe: 'v-mauvais', sym: '?' },
};
const verdictDe = (n) => (n.verdict ? (n.moteur ? LIB_MOTEUR : VERDICTS)[n.verdict] : null);

export async function vueOuverture(vue, ctx, id, campDemande, modeDemande) {
  const { api, esc, etat, Echiquier, Chess, sanFr, toast } = ctx;
  vue.innerHTML = '<div class="chargement discret">Chargement de l’arbre des variantes…</div>';
  const url = `/api/ouvertures/${encodeURIComponent(id)}${campDemande ? `?camp=${campDemande}` : ''}`;
  let A = await api(url);
  const camp = A.campChoisi;
  const mode = modeDemande === 'entrainer' ? 'entrainer' : 'apprendre';
  const theme = etat.params?.theme || 'vert';
  const revision = new Map(A.revision.map((r) => [r.cle, r]));

  const aMoi = (n) => n.fen.split(' ')[1] === camp;
  const principalDe = (n) => n.enfants.find((e) => e.uci === n.principal) || n.enfants.find((e) => e.verdict !== 'mauvais') || n.enfants[0];
  const numero = (n) => `${Math.ceil(n.ply / 2)}${n.ply % 2 ? '.' : '…'}`;
  const sanEnFr = (n) => sanFr(n.san);
  const coupTxt = (n) => `${numero(n)} ${sanEnFr(n)}`;
  const adv = camp === 'w' ? 'les noirs' : 'les blancs';

  // ---- arbre et variantes du répertoire ----
  let parents = new Map(), depart = null, variantes = [];
  const nomsDe = (n) => { const l = []; let x = n; while (x) { if (x.noms?.length) l.push(...x.noms); x = parents.get(x); } return l; };
  const dernierNom = (n) => { let x = n; while (x) { if (x.noms?.length) return x.noms[0]; x = parents.get(x); } return null; };
  function indexer() {
    parents = new Map();
    const ind = (n) => { for (const e of n.enfants) { parents.set(e, n); ind(e); } };
    ind(A.racine);
    // les variantes commencent à la fin des coups qui définissent l'ouverture
    let n = A.racine;
    for (const san of A.coupsBase) { const e = n.enfants.find((x) => x.san === san); if (!e) break; n = e; }
    if (!n.enfants.length) { n = A.racine; while (n.enfants.length === 1) n = n.enfants[0]; }
    depart = n;
    // une variante = à ton tour le coup appris, au tour de l'adversaire chacune de ses réponses
    variantes = [];
    const parcours = (x, chemin) => {
      const suite = !x.enfants.length ? [] : aMoi(x) ? [principalDe(x)] : x.enfants;
      if (!suite.length) { variantes.push({ chemin, feuille: x }); return; }
      for (const e of suite) parcours(e, [...chemin, e]);
    };
    parcours(depart, []);
    for (const v of variantes) {
      v.cle = v.chemin.map((x) => x.uci).join(' ');
      // là où l'adversaire ne joue pas la réponse préférée de Stockfish
      v.ecarts = v.chemin.filter((x) => { const p = parents.get(x); return !aMoi(p) && p.enfants.length > 1 && p.enfants[0] !== x; });
    }
  }
  indexer();
  const descVariante = (v) => (v.ecarts.length ? `si ${v.ecarts.map(coupTxt).join(', puis ')}` : 'ligne principale (réponses préférées de Stockfish)');

  const cleVues = `ouv-vues-${id}-${camp}`;
  let vues;
  try { vues = new Set(JSON.parse(localStorage.getItem(cleVues) || '[]')); } catch { vues = new Set(); }
  const marquerVue = (v) => { if (!v || vues.has(v.cle)) return; vues.add(v.cle); localStorage.setItem(cleVues, JSON.stringify([...vues])); };
  const prochaineNonVue = (apres) => {
    for (let k = 1; k <= variantes.length; k++) { const i = (apres + k) % variantes.length; if (!vues.has(variantes[i].cle)) return i; }
    return -1;
  };
  let iVar = Math.max(0, variantes.findIndex((v) => !vues.has(v.cle)));

  const fiches = Object.entries(A.fiches || {});
  vue.innerHTML = `
  <div class="entete-page"><div><a class="retour" href="#/entrainement/ouvertures">← Toutes les ouvertures</a>
    <h1>${esc(A.nomFr)}</h1>
    <div class="discret">${esc(A.eco)} · ${A.variantes} variantes nommées · ${esc(A.coupsBase.map((s, i) => (i % 2 ? '' : `${i / 2 + 1}.`) + sanFr(s)).join(' '))}</div></div>
    <div class="choix-ouv">
      <div class="camp-ouv">${camp === 'w' ? '<span class="pion w"></span> Tu joues les blancs · Stockfish joue les noirs' : '<span class="pion b"></span> Tu joues les noirs · Stockfish joue les blancs'}
        <a href="#/entrainement/ouvertures/${id}/${camp === 'w' ? 'b' : 'w'}/${mode}" class="petit-texte" title="Préparer l’autre côté : savoir répondre quand l’adversaire joue cette ouverture">${camp === A.camp ? '↔ Apprendre à l’affronter' : '↔ Revenir à ton côté'}</a></div>
      <div class="segment" id="ov-mode">
        <button data-v="apprendre" class="${mode === 'apprendre' ? 'actif' : ''}" title="Les flèches te montrent tes coups, variante par variante">📖 Apprendre</button>
        <button data-v="entrainer" class="${mode === 'entrainer' ? 'actif' : ''}" title="Tu joues l’ouverture de mémoire, chaque erreur est corrigée">🎯 Je joue seul</button></div>
    </div>
  </div>
  ${A.notes && camp === A.camp ? `<div class="notes-ouv carte">
    <div><small>Efficacité</small><b class="etoiles">${etoilesHtml(A.notes.efficacite)}</b>
      <span class="discret petit-texte">Stockfish en fin de théorie : ${fmtEval(A.notes.detail.evalFin * (camp === 'w' ? 1 : -1))} (blancs) · ${A.notes.detail.coupsDouteux} % de tes coups théoriques douteux</span></div>
    <div><small>Difficulté</small><b class="niveau">${pointsHtml(A.notes.difficulte)}</b>
      <span class="discret petit-texte">${A.notes.detail.positions} positions à connaître · variantes de ${A.notes.detail.longueur} coups en moyenne${A.notes.detail.dispersion > 110 ? ' · ouverture très tranchante' : ''}</span></div>
    ${recommandee(A) ? '<span class="badge-ouv reco">Recommandée pour toi</span>' : ''}
  </div>` : ''}
  <div class="approf carte" id="ov-approf"></div>
  ${fiches.length ? `<details class="carte fiche-ouv" ${mode === 'apprendre' && fiches.length === 1 && !document.documentElement.classList.contains('iphone') ? 'open' : ''}><summary>📘 Comprendre ${fiches.length > 1 ? 'ces ouvertures' : 'cette ouverture'}</summary>
    ${fiches.map(([, f]) => `<div class="fiche"><h4>${esc(f.titre)}</h4><p>${esc(f.idee)}</p>
      <p><b>Plans des blancs :</b> ${esc(f.blancs)}</p><p><b>Plans des noirs :</b> ${esc(f.noirs)}</p>
      <p class="retenir"><b>À retenir :</b> ${esc(f.retenir)}</p></div>`).join('')}</details>` : ''}
  <div class="entrainement">
    <div class="colonne-plateau theme-${theme} plateau-theme-${theme}">
      <div class="consigne" id="ov-consigne"></div>
      <div class="cadre"><div id="ov-plateau"></div></div>
      <div class="commandes">
        <button class="bouton" id="ov-debut" title="${mode === 'apprendre' ? 'Remettre l’échiquier au début de cette variante' : 'Rejouer la même ligne depuis le 1er coup'}">↺ Recommencer</button>
        <button class="bouton" id="ov-retour" title="Coup précédent (←)">◀</button>
        <button class="bouton" id="ov-auto" title="Coup suivant (→)">▶</button>
        <button class="bouton" id="ov-suivante" title="${mode === 'apprendre' ? 'Passer à la variante suivante : l’adversaire jouera un autre coup' : 'Nouvelle ligne'}">⏭ ${mode === 'apprendre' ? 'Variante suivante' : 'Ligne suivante'}</button>
        <button class="bouton" id="ov-tourner" title="Retourner l'échiquier">⇅</button>
      </div>
    </div>
    <aside class="carte ex-panneau" id="ov-panneau"></aside>
  </div>`;
  const $ = (s) => vue.querySelector(s);
  const elPlateau = $('#ov-plateau');
  const actif = () => vue.contains(elPlateau); // false dès qu'on a quitté la page
  const plateau = new Echiquier(elPlateau, { retourne: camp === 'b' });
  elPlateau.classList.add('jouable');
  $('#ov-mode').onclick = (e) => { const b = e.target.closest('button'); if (b) location.hash = `#/entrainement/ouvertures/${id}/${camp}/${b.dataset.v}`; };
  $('#ov-tourner').onclick = () => plateau.orienter(!plateau.retourne);

  let noeud = A.racine;
  const session = { reussis: 0, erreurs: 0, deja: new Set() };
  const consigne = (html, cls = '') => {
    const c = $('#ov-consigne'); c.className = 'consigne ' + cls; c.innerHTML = html;
    if (cls === 'ko') jouerSon('erreur');
    if (cls === 'ko' || cls === 'ok') parler(html); // erreurs et fins de variante : lues à voix haute
  };

  let navManuelle = false; // retour en arrière : on ne relance pas aussitôt la réponse automatique
  function afficher(n, animer = true, manuel = false) {
    noeud = n;
    navManuelle = manuel;
    plateau.position(n.fen, { animer });
    plateau.surbrillance(n.uci?.slice(0, 2), n.uci?.slice(2, 4));
    plateau.marquer(); plateau.fleches([]);
    plateau.figer();
    if (mode === 'apprendre') panneauApprendre(); else panneauEntrainer();
  }

  function jouable(onCoup) {
    plateau.interactif((sq) => { try { return new Chess(noeud.fen).moves({ square: sq, verbose: true }); } catch { return []; } }, onCoup);
  }
  const uciDe = (mv) => { const c = new Chess(noeud.fen); const m = c.move(mv); return m.from + m.to + (m.promotion || ''); };
  const sanDeUci = (fen, u) => { try { return sanFr(new Chess(fen).move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { return u; } };

  function enregistrer(n, reussi) {
    const cle = cleFen(n.fen);
    if (session.deja.has(cle)) return; // une seule note par position et par série
    session.deja.add(cle);
    const r = revision.get(cle) || { boite: 0 };
    revision.set(cle, { ...r, boite: reussi ? (r.boite || 0) + 1 : 0, prochaine: Date.now() + (reussi ? 86400000 : 0) });
    api('/api/ouvertures/revision', { method: 'POST', body: { famille: id, camp, resultats: [{ cle, reussi }] } }).catch(() => {});
  }

  // ---- texte commun : nom de la position, verdict du dernier coup, évaluation ----
  function infosPosition(n) {
    const nom = dernierNom(n);
    const v = verdictDe(n);
    let mieux = '';
    if (n.san && n.verdict && n.verdict !== 'bon') {
      const p = parents.get(n);
      if (p?.meilleur && p.meilleur !== n.uci) mieux = sanDeUci(p.fen, p.meilleur);
      else if (p && p.enfants[0] !== n) mieux = sanEnFr(p.enfants[0]);
    }
    return `
      ${nom ? `<div class="ov-nom"><span class="co-eco">${esc(nom.eco)}</span> ${esc(nom.nomFr)}</div>` : ''}
      ${n.san ? `<div class="ov-dernier">Dernier coup : <b>${coupTxt(n)}</b>
        ${v ? `<span class="verdict ${v.classe}" title="Avis de Stockfish">${v.sym} ${v.lib}${n.perte ? ` (−${(n.perte / 100).toFixed(1).replace('.', ',')})` : ''}</span>` : ''}
        ${n.vu ? `<span class="tag-vu" title="D’après tes parties chess.com">👤 joué ${n.vu} fois contre toi</span>` : ''}
        ${mieux ? `<div class="discret petit-texte">Le moteur préfère ${esc(mieux)}.</div>` : ''}</div>` : ''}
      ${n.eval != null ? `<div class="ov-eval">Évaluation Stockfish : <b>${fmtEval(n.eval)}</b> <span class="discret">(point de vue des blancs)</span></div>` : ''}`;
  }

  function listeSuites(n, moi, choixSF = null) {
    const suites = n.enfants;
    const total = suites.reduce((a, e) => a + e.poids, 0) || 1;
    const principal = moi ? principalDe(n) : null;
    return `<div class="suites">${suites.map((e, i) => {
      const v = verdictDe(e);
      const nom = e.noms?.[0]?.nomFr || '';
      const info = e.moteur
        ? (e.vu ? `<span class="s-poids tag-vu" title="Coup joué contre toi dans tes parties chess.com">👤 ${e.vu}× contre toi</span>`
          : '<span class="s-poids" title="Coup ajouté par Stockfish, au-delà de la théorie nommée">⚙ Stockfish</span>')
        : `<span class="s-poids" title="Part des variantes du catalogue qui passent par ce coup">${Math.round((100 * e.poids) / total)} %${e.vu ? ` · 👤 ${e.vu}×` : ''}</span>`;
      return `<button class="suite ${(moi ? e === principal : i === 0) ? 'principale' : ''}" data-suite="${i}">
        <span class="s-coup">${coupTxt(e)}</span>
        ${v ? `<span class="verdict ${v.classe}" title="${v.lib}">${v.sym}</span>` : '<span></span>'}
        <span class="s-eval">${fmtEval(e.eval)}</span>
        ${info}
        ${moi && e === principal ? '<span class="s-nom choix-sf">★ le coup à apprendre</span>' : ''}
        ${!moi && i === 0 && suites.length > 1 ? '<span class="s-nom">Réponse préférée de Stockfish</span>' : ''}
        ${nom ? `<span class="s-nom">${esc(nom)}</span>` : ''}
        ${e === choixSF ? '<span class="s-nom choix-sf">▶ joué dans cette variante</span>' : ''}
      </button>`;
    }).join('')}</div>`;
  }

  // ================= APPRENDRE : variante par variante =================
  const explores = new Set();
  // Réponse de Stockfish hors variante suivie : sa préférée d'abord, puis celles qu'il n'a pas encore montrées
  function choixStockfish(n) {
    const saines = n.enfants.filter((e) => e.verdict !== 'mauvais');
    const l = (saines.length ? saines : n.enfants).slice().sort((a, b) => (a.perte ?? 999) - (b.perte ?? 999) || b.poids - a.poids);
    return l.find((e) => !explores.has(e) && (e.perte ?? 0) <= (l[0].perte ?? 0) + 60) || l[0];
  }
  function suivantVariante(n) {
    const v = variantes[iVar];
    if (!v) return null;
    if (n === depart) return v.chemin[0] || null;
    const k = v.chemin.indexOf(n);
    return k >= 0 ? v.chemin[k + 1] || null : null;
  }
  // on suit une autre branche : la variante en cours devient celle qui y passe (de préférence pas encore vue)
  function synchroVariante(e) {
    if (variantes[iVar]?.chemin.includes(e)) return;
    let k = variantes.findIndex((v) => v.chemin.includes(e) && !vues.has(v.cle));
    if (k < 0) k = variantes.findIndex((v) => v.chemin.includes(e));
    if (k >= 0) iVar = k;
  }
  function lancerVariante(i) {
    if (i < 0 || !variantes[i]) return;
    iVar = i;
    explores.clear();
    afficher(depart, false);
  }

  function enteteVariante() {
    const v = variantes[iVar];
    if (!v) return '';
    const nbVues = variantes.filter((x) => vues.has(x.cle)).length;
    return `<div class="ov-var"><div class="ov-var-tete"><b>Variante ${iVar + 1} / ${variantes.length}</b>
        <span class="discret petit-texte">${nbVues} vue${nbVues > 1 ? 's' : ''} sur ${variantes.length}</span></div>
      <div class="petit-texte">${esc(descVariante(v))}</div>
      <div class="barre-progres"><span style="width:${(100 * nbVues) / variantes.length}%"></span></div></div>`;
  }
  function listeVariantes() {
    return `<details class="ov-liste-var"><summary>Toutes les variantes à connaître (${variantes.length})</summary><ol>${variantes.map((v, i) => {
      const nom = dernierNom(v.feuille);
      return `<li class="${i === iVar ? 'actuelle' : ''} ${vues.has(v.cle) ? 'vue' : ''}" data-var="${i}">
        <span>${vues.has(v.cle) ? '✓' : '○'}</span><span>${i + 1}. ${esc(descVariante(v))}${nom ? ` <i class="discret">· ${esc(nom.nomFr)}</i>` : ''}</span></li>`;
    }).join('')}</ol></details>`;
  }

  function panneauApprendre() {
    const n = noeud;
    const suites = n.enfants;
    const v = variantes[iVar];
    if (!suites.length && !n.enAttente && v && v.feuille === n) marquerVue(v);
    let html = enteteVariante() + infosPosition(n);
    // l'adversaire vient de s'écarter de la réponse préférée de Stockfish : c'est là qu'il faut connaître la parade
    const p = parents.get(n);
    if (p && !aMoi(p) && p.enfants.length > 1 && p.enfants[0] !== n) {
      html += `<div class="ov-ecart">⚠ L’adversaire n’a pas joué ${esc(coupTxt(p.enfants[0]))} (choix de Stockfish) mais <b>${esc(coupTxt(n))}</b>${n.vu ? ` — on te l’a déjà joué ${n.vu} fois` : ''}.${suites.length ? ' Voici la réponse à connaître.' : ''}</div>`;
      parler(`Attention : l’adversaire n’a pas joué ${coupTxt(p.enfants[0])}, le choix de Stockfish, mais ${coupTxt(n)}.${suites.length ? ' Voici la réponse à connaître : regarde bien la flèche, c’est le coup qui punit cet écart.' : ''}`);
    }
    if (!suites.length && n.enAttente) {
      // Stockfish n'a pas encore analysé la suite : la variante s'allongera toute seule
      html += '<div class="ov-ecart">⏳ Stockfish prolonge encore cette variante (quelques secondes à quelques minutes). Elle continuera ici automatiquement ; en attendant, passe à la suivante (⏭).</div>';
      consigne('⏳ Suite en cours de calcul par Stockfish…', 'info');
    } else if (!suites.length) {
      const k = prochaineNonVue(iVar);
      html += `<div class="ex-retour ok"><b>✓ Fin de la variante.</b> ${esc(nomsDe(n)[0]?.nomFr || '')}</div>
        ${n.moteur ? '<p class="discret petit-texte">Cette variante a été prolongée par Stockfish au-delà de la théorie nommée.</p>' : ''}
        <div class="ligne-actions">${k >= 0 ? '<button class="bouton principal" id="ov-var-fin">Variante suivante ⏭</button>' : ''}
          <button class="bouton" id="ov-rejouer">Rejouer celle-ci</button></div>
        ${k < 0 ? '<div class="ex-retour ok">🎉 Tu as vu toutes les variantes ! Passe en « 🎯 Je joue seul » pour vérifier que tu les connais par cœur.</div>' : ''}
        <p class="discret petit-texte">Pour creuser : <a href="#/analyse/fen/${encodeURIComponent(n.fen)}">analyse la position</a> avec le moteur.</p>`;
      consigne(k >= 0 ? '✓ Variante terminée. Passe à la suivante (⏭) : l’adversaire y jouera un autre coup.' : '✓ Toutes les variantes sont vues.', 'ok');
    } else if (aMoi(n)) {
      const principal = principalDe(n);
      consigne(`<span class="pion ${camp}"></span> À toi : joue <b>${esc(sanEnFr(principal))}</b>`);
      plateau.fleches([{ de: principal.uci.slice(0, 2), vers: principal.uci.slice(2, 4), couleur: '#81b64c', opacite: 0.85 }]);
      html += `<h3>${suites.length > 1 ? 'Le coup à apprendre et les autres coups théoriques' : 'Le coup à apprendre'}</h3>${listeSuites(n, true)}`;
      jouable((mv) => {
        const u = uciDe(mv);
        const e = suites.find((x) => x.uci === u);
        if (!e) {
          if (n.alternatives?.includes(u)) return consigne(`≈ Coup correct aussi d’après Stockfish, mais on apprend <b>${esc(sanEnFr(principal))}</b> ici : joue-le.`, 'info');
          return consigne(`✗ Ce n’est pas le coup à apprendre ici. Joue <b>${esc(sanEnFr(principal))}</b>.`, 'ko');
        }
        enregistrer(n, true);
        synchroVariante(e);
        afficher(e);
      });
    } else {
      // c'est Stockfish qui joue l'adversaire, en suivant la variante en cours
      const choix = suivantVariante(n) || choixStockfish(n);
      html += `<h3>Réponses de l’adversaire à connaître</h3>${listeSuites(n, false, choix)}
        <p class="discret petit-texte">Stockfish joue ${adv}. Chaque variante suit une de ces réponses : ⏭ pour passer à la suivante, ou clique une réponse pour l’étudier tout de suite.</p>`;
      if (navManuelle) {
        consigne(`Choisis la réponse ${camp === 'w' ? 'des noirs' : 'des blancs'} à étudier, ou ▶ pour laisser Stockfish jouer.`);
        jouable((mv) => { const e = suites.find((x) => x.uci === uciDe(mv)); if (e) { synchroVariante(e); afficher(e); } });
      } else {
        consigne(suites.length > 1 && choix !== suites[0] ? `Stockfish (${adv}) joue cette fois une autre réponse…` : `Stockfish (${adv}) réfléchit…`);
        setTimeout(() => {
          if (noeud === n && !navManuelle && actif()) { explores.add(choix); synchroVariante(choix); afficher(choix); }
        }, 900);
      }
    }
    html += listeVariantes();
    const pan = $('#ov-panneau');
    const ouverte = pan.querySelector('.ov-liste-var')?.open;
    pan.innerHTML = html;
    if (ouverte) pan.querySelector('.ov-liste-var').open = true;
    pan.querySelectorAll('[data-suite]').forEach((b) => {
      b.onclick = () => { const e = suites[+b.dataset.suite]; if (aMoi(n)) enregistrer(n, true); else explores.add(e); synchroVariante(e); afficher(e); };
    });
    pan.querySelectorAll('[data-var]').forEach((li) => { li.onclick = () => lancerVariante(+li.dataset.var); });
    $('#ov-var-fin')?.addEventListener('click', () => lancerVariante(prochaineNonVue(iVar)));
    $('#ov-rejouer')?.addEventListener('click', () => lancerVariante(iVar));
  }

  // ================= JE JOUE SEUL : de mémoire, corrigé à chaque erreur =================
  // Seules les variantes déjà VUES en « Apprendre » sont proposées : on ne te demande jamais une
  // réponse que tu n'as pas encore apprise. Une variante vue entre aussitôt dans l'entraînement.
  let connus = new Set(); // positions (nœuds) des variantes vues, plus les coups qui définissent l'ouverture
  function calculerConnus() {
    connus = new Set();
    for (let x = depart; x; x = parents.get(x)) connus.add(x);
    for (const v of variantes) if (vues.has(v.cle)) v.chemin.forEach((x) => connus.add(x));
    // variante vue avant que Stockfish ne l'allonge : on garde la partie déjà vue
    for (const cle of vues) {
      if (!cle || variantes.some((v) => v.cle === cle)) continue;
      let x = depart;
      for (const u of cle.split(' ')) { x = x.enfants.find((e) => e.uci === u); if (!x) break; connus.add(x); }
    }
  }
  const nbVues = () => variantes.filter((v) => vues.has(v.cle)).length;
  const aucuneVue = () => ![...vues].some((cle) => cle.length);
  // au-delà, tu n'as encore rien appris : la ligne s'arrête là
  const finConnue = (n) => !n.enfants.length || (aMoi(n) ? !connus.has(principalDe(n)) : !n.enfants.some((e) => connus.has(e)));

  // l'adversaire choisit ses réponses (parmi celles que tu as vues) en privilégiant les positions à revoir
  const aRevoir = (n) => { const r = revision.get(cleFen(n.fen)); return !r || r.boite === 0 || (r.prochaine || 0) <= Date.now(); };
  let poidsRevision = new Map();
  const calculerPoids = (n) => {
    let p = aMoi(n) && n.enfants.length ? (aRevoir(n) ? 3 : 0.3) : 0;
    for (const e of (aMoi(n) && n.enfants.length ? [principalDe(n)] : n.enfants).filter((x) => connus.has(x))) p += calculerPoids(e);
    poidsRevision.set(n, p);
    return p;
  };
  // réponses adverses de la ligne en cours (pour « ↺ Recommencer » : rejouer exactement la même ligne)
  let choixLigne = [], rejeu = null;
  function choisirReponse(n) {
    const options = n.enfants.filter((e) => connus.has(e));
    const l = options.length ? options : n.enfants;
    const force = rejeu && l.find((e) => rejeu.has(cleFen(e.fen)));
    if (force) return force;
    const w = l.map((e) => ((poidsRevision.get(e) || 0) + e.poids * 0.2 + (e.vu || 0) * 0.5 + 0.3) * (e.verdict === 'mauvais' && !e.vu ? 0.4 : 1));
    let r = Math.random() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < l.length; i++) { r -= w[i]; if (r <= 0) return l[i]; }
    return l[0];
  }

  let ligne = { trouves: 0, erreurs: 0 };
  let rechargementEnAttente = false;
  async function nouvelleLigne(memeLigne = false) {
    if (rechargementEnAttente) { rechargementEnAttente = false; await recharger(); }
    calculerConnus();
    rejeu = memeLigne && choixLigne.length ? new Set(choixLigne) : null;
    if (!memeLigne) choixLigne = [];
    ligne = { trouves: 0, erreurs: 0 };
    poidsRevision = new Map();
    calculerPoids(A.racine);
    afficher(A.racine, false);
  }

  function panneauEntrainer() {
    const n = noeud;
    const lienApprendre = `#/entrainement/ouvertures/${id}/${camp}/apprendre`;
    if (aucuneVue()) {
      // rien d'appris : on ne demande pas de réponses inconnues
      consigne('📖 Apprends d’abord au moins une variante.', 'info');
      $('#ov-panneau').innerHTML = `<div class="ov-var"><div class="ov-var-tete"><b>🎯 Je joue seul</b></div>
        <div class="petit-texte">Tu n’as encore vu aucune variante de cette ouverture${camp === A.camp ? '' : ' de ce côté'}. Ici, tu ne t’entraînes
          que sur les variantes déjà vues en « Apprendre » : chaque variante terminée là-bas s’ajoute aussitôt à ton entraînement.</div></div>
        <div class="ligne-actions"><a class="bouton principal" href="${lienApprendre}">📖 Apprendre la première variante</a></div>`;
      return;
    }
    let html = `<div class="ov-var"><div class="ov-var-tete"><b>🎯 Je joue seul</b>
        <span class="discret petit-texte">${[...revision.values()].filter((r) => r.boite >= 3).length} positions maîtrisées</span></div>
      <div class="petit-texte discret">Joue ${camp === 'w' ? 'les blancs' : 'les noirs'} de mémoire depuis le 1er coup, sans flèche. Stockfish joue ${adv}, uniquement dans les variantes que tu as déjà vues, et revient surtout sur ce que tu connais mal. Chaque erreur est corrigée.</div>
      <div class="ex-progres"><span>Variantes vues : <b>${nbVues()}</b> / ${variantes.length}</span>
        ${nbVues() < variantes.length ? `<a href="${lienApprendre}">Apprendre la suite →</a>` : '<span>toutes ✓</span>'}</div>
      <div class="barre-progres"><span style="width:${(100 * nbVues()) / variantes.length}%"></span></div>
      <div class="ex-progres"><span id="ov-compte">Cette ligne : <b>${ligne.trouves}</b> ✓ · <b>${ligne.erreurs}</b> ✗</span><span>Séance : ${session.reussis} ✓ · ${session.erreurs} ✗</span></div></div>`;
    html += infosPosition(n);
    const p = parents.get(n);
    if (p && !aMoi(p) && p.enfants.length > 1 && p.enfants[0] !== n && !finConnue(n)) {
      html += `<div class="ov-ecart">⚠ L’adversaire s’écarte : ${esc(coupTxt(n))} au lieu de ${esc(coupTxt(p.enfants[0]))}. Connais-tu la réponse ?</div>`;
      parler(`L’adversaire s’écarte : ${coupTxt(n)} au lieu de ${coupTxt(p.enfants[0])}. Connais-tu la réponse ?`);
    }
    if (finConnue(n)) {
      const parfait = !ligne.erreurs;
      const suiteInconnue = n.enfants.length > 0; // la variante continue, mais tu n'en as pas vu la suite
      consigne(parfait ? '✓ Ligne parfaite, sans aucune erreur !' : `Ligne terminée avec ${ligne.erreurs} erreur${ligne.erreurs > 1 ? 's' : ''} : ces positions reviendront en priorité.`, parfait ? 'ok' : '');
      html += `<div class="ex-retour ${parfait ? 'ok' : ''}"><b>${parfait ? 'Bravo !' : 'Ligne terminée.'}</b> ${esc(nomsDe(n)[0]?.nomFr || '')}<br>
        ${ligne.trouves} coup${ligne.trouves > 1 ? 's' : ''} trouvé${ligne.trouves > 1 ? 's' : ''} · ${ligne.erreurs} erreur${ligne.erreurs > 1 ? 's' : ''}</div>
        ${suiteInconnue ? `<p class="discret petit-texte">C’est la fin de ce que tu as vu dans cette variante ; la suite est à découvrir dans <a href="${lienApprendre}">📖 Apprendre</a>.</p>` : ''}
        <div class="ligne-actions"><button class="bouton principal" id="ov-ligne-suiv">Ligne suivante ⏭</button></div>`;
      $('#ov-panneau').innerHTML = html;
      $('#ov-ligne-suiv').onclick = () => nouvelleLigne();
      return;
    }
    if (!aMoi(n)) {
      $('#ov-panneau').innerHTML = html;
      consigne(`Stockfish (${adv}) réfléchit…`);
      setTimeout(() => {
        if (noeud !== n || !actif()) return;
        const e = choisirReponse(n);
        if (!choixLigne.includes(cleFen(e.fen))) choixLigne.push(cleFen(e.fen));
        afficher(e);
      }, 550);
      return;
    }
    consigne(`<span class="pion ${camp}"></span> À toi : <b>quel est ton coup ?</b>`);
    html += '<div class="ligne-actions"><button class="bouton petit" id="ov-indice">💡 Indice</button><button class="bouton petit" id="ov-voir">Voir le coup</button></div><div id="ov-correction"></div>';
    $('#ov-panneau').innerHTML = html;
    const principal = principalDe(n);
    // autres coups théoriques : pas une erreur, mais on reste dans les variantes que tu as apprises
    const autresTheo = n.enfants.filter((e) => e !== principal && !e.moteur && e.verdict === 'bon');
    let rate = false, verifie = false;
    const compterErreur = () => {
      if (rate) return;
      rate = true; session.erreurs++; ligne.erreurs++; enregistrer(n, false);
      const cpt = $('#ov-compte');
      if (cpt) cpt.innerHTML = `Cette ligne : <b>${ligne.trouves}</b> ✓ · <b>${ligne.erreurs}</b> ✗`;
    };
    const montrer = () => plateau.fleches([{ de: principal.uci.slice(0, 2), vers: principal.uci.slice(2, 4), couleur: '#81b64c', opacite: 0.9 }]);
    $('#ov-indice').onclick = () => { compterErreur(); plateau.surbrillance(principal.uci.slice(0, 2)); consigne('💡 La pièce à jouer est en surbrillance.'); };
    $('#ov-voir').onclick = () => { compterErreur(); montrer(); consigne(`Le coup à jouer : <b>${esc(sanEnFr(principal))}</b>. Joue-le pour continuer.`, 'ko'); };
    jouable(async (mv) => {
      const u = uciDe(mv);
      const e = n.enfants.find((x) => x.uci === u);
      const joue = sanDeUci(n.fen, u);
      if (e === principal) {
        if (!rate) { session.reussis++; ligne.trouves++; enregistrer(n, true); }
        return afficher(e);
      }
      if (e && autresTheo.includes(e)) {
        return consigne(`≈ ${esc(joue)} est théorique aussi, mais dans les variantes que tu as apprises on joue <b>${esc(sanEnFr(principal))}</b> : joue-le (pas compté comme erreur).`, 'info');
      }
      if (n.alternatives?.includes(u)) {
        return consigne(`≈ ${esc(joue)} est correct aussi d’après Stockfish, mais le coup appris ici est <b>${esc(sanEnFr(principal))}</b> : joue-le (pas compté comme erreur).`, 'info');
      }
      // coup hors répertoire : Stockfish dit ce qu'il vaut (≈ 0,3 s), et la réponse qui le punit
      if (verifie) return;
      verifie = true;
      consigne(`Stockfish regarde ${esc(joue)}…`);
      let pourToi = null, punition = null;
      try {
        const c = new Chess(n.fen);
        c.move(mv);
        const r = await api('/api/evaluer', { method: 'POST', body: { fen: c.fen(), profondeur: 14, multipv: 1 } });
        const l = r.lines?.[0];
        pourToi = r.fin === 'mat' ? 2000 : l ? -(l.mate !== undefined ? Math.sign(l.mate) * (2000 - Math.abs(l.mate)) : l.cp) : null;
        punition = l?.pv?.[0] ? sanDeUci(c.fen(), l.pv[0]) : null;
      } catch {}
      verifie = false;
      if (noeud !== n || !actif()) return;
      const attendu = principal.eval != null ? (camp === 'w' ? principal.eval : -principal.eval) : null;
      const sortie = n.ply < A.coupsBase.length; // le coup qui définit l'ouverture n'a pas été joué
      const valable = pourToi != null && attendu != null && pourToi >= attendu - 25;
      if (valable && !sortie) {
        return consigne(`≈ ${esc(joue)} se joue aussi (Stockfish : ${fmtEval(pourToi)} pour toi), mais le coup appris ici est <b>${esc(sanEnFr(principal))}</b> : joue-le (pas compté comme erreur).`, 'info');
      }
      compterErreur();
      montrer();
      consigne(sortie ? `✗ ${esc(joue)} sort de l’ouverture que tu travailles. Ici, on joue <b>${esc(sanEnFr(principal))}</b> : rejoue-le.`
        : `✗ ${esc(joue)} n’est pas le bon coup. Il fallait <b>${esc(sanEnFr(principal))}</b> : rejoue-le.`, 'ko');
      const zone = $('#ov-correction');
      if (pourToi == null) { zone.innerHTML = ''; return; }
      const consigneTxt = $('#ov-consigne').innerHTML;
      setTimeout(() => parler(consigneTxt + ' ' + zone.innerHTML), 0);
      zone.innerHTML = valable
        ? `<div class="ov-correction">${esc(joue)} n’est pas mauvais en soi (Stockfish : ${fmtEval(pourToi)} pour toi), mais ce n’est plus la ligne que tu travailles : <b>${esc(A.nomFr)}</b>.</div>`
        : `<div class="ov-correction"><b>Pourquoi ?</b> Après ${esc(joue)}, Stockfish donne <b>${fmtEval(pourToi)}</b> pour toi${attendu != null ? `, contre <b>${fmtEval(attendu)}</b> avec ${esc(sanEnFr(principal))} (${((attendu - pourToi) / 100).toFixed(1).replace('.', ',')} pion${attendu - pourToi >= 200 ? 's' : ''} de moins)` : ''}.${punition ? ` La meilleure réponse adverse serait <b>${esc(punition)}</b>.` : ''}</div>`;
    });
  }

  // ---- approfondissement par Stockfish (en fond, la première fois) ----
  let versionArbre = A.approfondissement?.version ?? 0;
  let dernierRechargement = Date.now();
  function majApprof(st) {
    const el = $('#ov-approf');
    if (!el || !st) return;
    if (st.etat === 'fini') {
      el.className = 'approf carte fini';
      el.innerHTML = st.erreur ? `⚠ Approfondissement interrompu : ${esc(st.erreur)}`
        : `🔬 <span><b>${variantes.length} variante${variantes.length > 1 ? 's' : ''} à connaître</b>, approfondies par Stockfish (profondeur ${st.profondeur}) jusqu’au 9<sup>e</sup> coup au moins : à chaque coup adverse, ses réponses sensées et celles qu’on t’a jouées sur chess.com.</span>`;
      return;
    }
    const pct = st.total ? Math.round((100 * st.pretes) / st.total) : 0;
    el.className = 'approf carte encours';
    el.innerHTML = `<div>🔬 <b>Stockfish approfondit les variantes</b> (profondeur ${st.profondeur}) : ${st.faites} positions analysées · ${pct} % des variantes prêtes</div>
      <div class="barre-progres"><span style="width:${pct}%"></span></div>
      <div class="discret petit-texte">Tu peux commencer tout de suite : les variantes s’allongent au fur et à mesure. Ça ne se fait qu’une fois : ensuite, l’ouverture s’ouvre instantanément.</div>`;
  }
  async function recharger() {
    const chemin = [];
    for (let x = noeud; x && parents.get(x); x = parents.get(x)) chemin.unshift(x.uci);
    const ancienne = variantes[iVar]?.cle;
    const B = await api(url).catch(() => null);
    if (!B || !actif()) return;
    A = B;
    versionArbre = B.approfondissement?.version ?? versionArbre;
    dernierRechargement = Date.now();
    indexer();
    let n = A.racine;
    for (const u of chemin) { const e = n.enfants.find((y) => y.uci === u); if (!e) break; n = e; }
    const k = ancienne != null ? variantes.findIndex((v) => v.cle.startsWith(ancienne)) : -1;
    iVar = k >= 0 ? k : Math.min(iVar, variantes.length - 1);
    explores.clear();
    noeud = n;
    calculerConnus(); // les positions ont été recréées : on recalcule ce que tu as déjà vu
    if (mode === 'apprendre') afficher(n, false, navManuelle);
    else { poidsRevision = new Map(); calculerPoids(A.racine); afficher(n, false); }
  }
  async function surveiller() {
    if (!actif()) return;
    const st = await api(`/api/ouvertures/${encodeURIComponent(id)}/approfondissement?camp=${camp}`).catch(() => null);
    if (!actif()) return;
    if (st && st.version !== versionArbre && (st.etat === 'fini' || Date.now() - dernierRechargement > 20000)) {
      // en « Je joue seul », on attend la fin de la ligne pour ne pas changer l'arbre sous tes doigts
      if (mode === 'entrainer' && noeud !== A.racine) rechargementEnAttente = true;
      else await recharger();
    }
    majApprof(st);
    if (!st || st.etat !== 'fini' || st.version !== versionArbre) setTimeout(surveiller, 2500);
  }
  majApprof(A.approfondissement);
  if (A.approfondissement?.etat !== 'fini') setTimeout(surveiller, 2500);

  // ---- commandes ----
  $('#ov-debut').onclick = () => (mode === 'entrainer' ? nouvelleLigne(true) : lancerVariante(iVar));
  $('#ov-retour').onclick = () => { const p = parents.get(noeud); if (p) afficher(p, false, true); };
  $('#ov-auto').onclick = () => {
    if (!noeud.enfants.length) return;
    if (mode === 'entrainer' && aMoi(noeud)) return toast('À toi de jouer', 'Ici, c’est toi qui trouves le coup (ou « Voir le coup »).', { duree: 2500 });
    const suivant = aMoi(noeud) ? principalDe(noeud) : mode === 'apprendre' ? suivantVariante(noeud) || choixStockfish(noeud) : choisirReponse(noeud);
    if (!aMoi(noeud)) explores.add(suivant);
    synchroVariante(suivant);
    afficher(suivant);
  };
  $('#ov-suivante').onclick = () => {
    if (mode === 'entrainer') return nouvelleLigne();
    const k = prochaineNonVue(iVar);
    lancerVariante(k >= 0 ? k : (iVar + 1) % variantes.length);
  };
  const clavier = (e) => {
    if (!actif()) { document.removeEventListener('keydown', clavier); return; }
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (e.key === 'ArrowLeft') $('#ov-retour').click(); else if (e.key === 'ArrowRight') $('#ov-auto').click(); else return;
    e.preventDefault();
  };
  document.addEventListener('keydown', clavier);

  // départ : « Je joue seul » depuis le 1er coup ; « Apprendre » à la première variante pas encore vue
  if (mode === 'entrainer') nouvelleLigne();
  else lancerVariante(iVar);
}
