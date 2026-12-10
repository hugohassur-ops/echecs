// Page « Entraînement » : accueil (ouvertures, mats élémentaires, tes erreurs) et exercice « Tes erreurs ».
import { vueCatalogue, vueOuverture } from './ouvertures.js';
import { vueListeMats, vueMat, SCENARIOS } from './mats.js';
import { commenterEssai, commenterBonCoup } from './coach.js';
import { dire as direVoix, jouerSon } from './sons.js';

/** Aiguillage : #/entrainement[/ouvertures[/id[/camp[/mode]]] | /mats[/id] | /erreurs[/partie]] */
export async function routeEntrainement(vue, ctx, chemin = '') {
  const [a, b, c, d] = chemin.split('/').filter(Boolean);
  if (a === 'ouvertures') return b ? vueOuverture(vue, ctx, b, c, d) : vueCatalogue(vue, ctx);
  if (a === 'mats') return b ? vueMat(vue, ctx, b, c) : vueListeMats(vue, ctx);
  if (a === 'erreurs') return vueEntrainement(vue, ctx, b || null);
  if (a) return vueEntrainement(vue, ctx, a); // ancien lien « Rejouer mes erreurs » (#/entrainement/<partie>)
  return accueil(vue, ctx);
}

async function accueil(vue, ctx) {
  const { api, PIECES } = ctx;
  let ouv = null;
  try { ouv = (await api('/api/ouvertures')).familles; } catch {}
  const aReviser = ouv ? ouv.reduce((s, f) => s + (f.revision?.w?.aReviser || 0) + (f.revision?.b?.aReviser || 0), 0) : 0;
  const sues = ouv ? ouv.reduce((s, f) => s + (f.revision?.w?.sues || 0) + (f.revision?.b?.sues || 0), 0) : 0;
  let progres = {};
  try { progres = JSON.parse(localStorage.getItem('mats-progres') || '{}'); } catch {}
  const etoiles = Object.values(progres).reduce((s, p) => s + (p.etoiles || 0), 0);
  const p = (c) => `<span class="mini-piece">${PIECES[c]}</span>`;
  vue.innerHTML = `
  <div class="entete-page"><h1>Entraînement</h1></div>
  <div class="grille-hub">
    <a class="carte-hub" href="#/entrainement/ouvertures">
      <div class="hub-icone">${p('wN')}${p('bB')}</div>
      <h2>Ouvertures</h2>
      <p>Toute la théorie : ${ouv ? `${ouv.length} ouvertures, ${ouv.reduce((s, f) => s + f.variantes, 0)} variantes` : 'le catalogue ECO complet'}, chaque coup vérifié par Stockfish. Apprends-les pas à pas, puis rejoue-les de mémoire.</p>
      <div class="hub-pied">${aReviser ? `<span class="badge-hub">${aReviser} position${aReviser > 1 ? 's' : ''} à réviser</span>` : ''}${sues ? `<span class="discret">${sues} maîtrisée${sues > 1 ? 's' : ''}</span>` : '<span class="discret">Commence par ton répertoire</span>'}</div>
    </a>
    <a class="carte-hub" href="#/entrainement/mats">
      <div class="hub-icone">${p('wK')}${p('wR')}<span class="cm-contre">vs</span>${p('bK')}</div>
      <h2>Mats élémentaires</h2>
      <p>Mater avec une tour, une dame, deux fous, fou et cavalier… puis les finales à gagner (pion, dame contre pion, dame contre tour). Stockfish défend.</p>
      <div class="hub-pied"><span class="etoiles">${etoiles} / ${SCENARIOS.length * 3} ★</span></div>
    </a>
    <a class="carte-hub" href="#/entrainement/erreurs">
      <div class="hub-icone">🎯</div>
      <h2>Tes erreurs</h2>
      <p>Les positions de tes parties où tu as fait une erreur, une gaffe ou raté une occasion : retrouve le bon coup.</p>
      <div class="hub-pied"><span class="discret">Les positions ratées reviennent en priorité</span></div>
    </a>
  </div>`;
}

const K = 0.003;
const win = (cp) => 50 + 50 * (2 / (1 + Math.exp(-K * Math.max(-1000, Math.min(1000, cp)))) - 1);
const enCp = (l) => (!l ? 0 : l.mate !== undefined ? (l.mate === 0 ? -10000 : Math.sign(l.mate) * (10000 - Math.abs(l.mate) * 10)) : l.cp);

export async function vueEntrainement(vue, ctx, partieId) {
  const { api, esc, nf1, etat, Echiquier, Chess, sanFr, CAT, iconeCat, toast } = ctx;
  vue.innerHTML = '<div class="chargement discret">Préparation des exercices…</div>';
  const { exercices } = await api('/api/exercices');
  let liste = partieId ? exercices.filter((x) => x.partie === partieId) : exercices;
  // priorité : jamais réussis, puis échoués, plus récents d'abord
  liste = liste.sort((a, b) => (a.reussites > 0) - (b.reussites > 0) || b.echecs - a.echecs || b.date - a.date);
  if (!partieId) liste = liste.slice(0, 10);
  const total = exercices.length;
  const resolus = exercices.filter((x) => x.reussites > 0).length;

  if (!liste.length) {
    vue.innerHTML = `<div class="chargement"><h2>Aucun exercice pour l'instant</h2>
      <p class="discret">${partieId ? 'Pas d’erreur, de gaffe ni de manqué dans cette partie : bravo !' : 'Les exercices viennent de tes parties analysées (erreurs, gaffes et occasions manquées).'}</p>
      ${partieId ? `<a class="bouton" href="#/partie/${esc(partieId)}">Revenir à la partie</a>` : ''}</div>`;
    return;
  }

  let k = 0, score = 0, essais = 0, premierEssai = true;
  const theme = etat.params?.theme || 'vert';
  vue.innerHTML = `
  <div class="entete-page"><h1>Entraînement</h1>
    <div class="discret">${partieId ? 'Tes fautes de cette partie' : `Série de ${liste.length} positions tirées de tes parties · ${resolus}/${total} déjà résolues au total`}</div></div>
  <div class="entrainement">
    <div class="colonne-plateau theme-${theme} plateau-theme-${theme}"><div class="cadre"><div id="ex-plateau"></div></div></div>
    <aside class="carte ex-panneau">
      <div class="ex-progres"><span id="ex-num"></span><span id="ex-score"></span></div>
      <div class="barre-progres"><span id="ex-barre"></span></div>
      <h2 id="ex-titre"></h2>
      <p id="ex-contexte" class="discret"></p>
      <div id="ex-retour" class="ex-retour"></div>
      <div class="ligne-actions ex-actions">
        <button class="bouton" id="ex-reessayer" title="Remettre la position de départ et chercher à nouveau">↺ Réessayer</button>
        <button class="bouton" id="ex-indice">💡 Indice</button>
        <button class="bouton" id="ex-solution">Voir la solution</button>
        <span class="espace"></span>
        <button class="bouton principal" id="ex-suivant">Suivant →</button>
      </div>
      <a id="ex-lien" class="petit-texte">Voir le coup dans la partie</a>
    </aside>
  </div>`;
  const plateau = new Echiquier(vue.querySelector('#ex-plateau'));
  vue.querySelector('#ex-plateau').classList.add('jouable');
  const $ = (s) => vue.querySelector(s);

  function afficher() {
    premierEssai = true; essais = 0;
    remettre();
  }

  // position de départ de l'exercice (sans recompter le résultat : seul le 1er essai compte)
  function remettre() {
    const ex = liste[k];
    const c = new Chess(ex.fen);
    plateau.orienter(ex.couleur === 'b');
    plateau.position(ex.fen, { animer: false });
    plateau.surbrillance(); plateau.marquer(); plateau.fleches([]);
    $('#ex-num').textContent = `Position ${k + 1} / ${liste.length}`;
    $('#ex-score').textContent = `${score} réussie${score > 1 ? 's' : ''}`;
    $('#ex-barre').style.width = `${(100 * k) / liste.length}%`;
    $('#ex-titre').textContent = `Les ${ex.couleur === 'w' ? 'blancs' : 'noirs'} jouent : trouve le meilleur coup`;
    $('#ex-contexte').innerHTML = `Contre <b>${esc(ex.adversaire)}</b>, le ${new Date(ex.date * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}.
      Tu avais joué un coup classé ${iconeCat(ex.categorie)} <b>${esc(CAT[ex.categorie].nom.toLowerCase())}</b>.${ex.reussites ? ` Déjà réussi ${ex.reussites} fois.` : ''}`;
    $('#ex-retour').innerHTML = '';
    $('#ex-lien').href = `#/partie/${ex.partie}`;
    plateau.interactif((sq) => { try { return c.moves({ square: sq, verbose: true }); } catch { return []; } }, (mv) => tenter(mv));
  }

  async function noter(reussi) {
    if (!premierEssai) return;
    premierEssai = false;
    if (reussi) score++;
    $('#ex-score').textContent = `${score} réussie${score > 1 ? 's' : ''}`;
    try { await api('/api/exercices/resultat', { method: 'POST', body: { cle: liste[k].cle, reussi } }); } catch {}
  }

  function ligneSan(fen, pv, n = 6) {
    const c = new Chess(fen);
    const s = [];
    for (const u of (pv || []).slice(0, n)) { try { s.push(sanFr(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san)); } catch { break; } }
    return s.join(' ');
  }

  async function tenter(mv) {
    const ex = liste[k];
    const c = new Chess(ex.fen);
    let m;
    try { m = c.move(mv); } catch { return; }
    essais++;
    plateau.position(c.fen());
    plateau.surbrillance(m.from, m.to);
    const uci = m.from + m.to + (m.promotion || '');
    const retour = $('#ex-retour');
    const bravo = (txt) => {
      plateau.figer();
      plateau.marquer(m.to, '★', '#81b64c');
      retour.className = 'ex-retour ok';
      const bon = commenterBonCoup(ex.fen, uci);
      retour.innerHTML = `<b>Bravo !</b> ${txt}${bon.texte ? ` ${esc(bon.texte)}` : ''}<div class="ligne-pv">${esc(ligneSan(ex.fen, ex.pv))}</div>`;
      direVoix(['Bravo !', txt.replace(/<[^>]+>/g, ''), bon.oral].filter(Boolean).join(' '));
    };
    if (uci === ex.meilleur) { bravo(`${esc(sanFr(m.san))} est le meilleur coup.`); noter(true); return; }
    if (uci === ex.joue) {
      retour.className = 'ex-retour ko';
      retour.innerHTML = `C’est le coup joué dans la partie (${esc(sanFr(m.san))}) : cherche mieux !`;
      jouerSon('erreur');
      direVoix(`C’est le coup que tu as joué dans la partie. Il y avait mieux : cherche un coup plus fort, en regardant d’abord les échecs, les prises et les menaces.`);
      noter(false);
      setTimeout(() => { if (liste[k] === ex) { plateau.position(ex.fen); plateau.surbrillance(); } }, 1200);
      return;
    }
    retour.className = 'ex-retour';
    retour.textContent = 'Le moteur vérifie ton coup…';
    try {
      const [avant, apres] = await Promise.all([
        api('/api/evaluer', { method: 'POST', body: { fen: ex.fen, profondeur: 18, multipv: 1 } }),
        api('/api/evaluer', { method: 'POST', body: { fen: c.fen(), profondeur: 18, multipv: 1 } }),
      ]);
      if (liste[k] !== ex) return;
      const wBest = win(enCp(avant.lines[0]));
      const wJoue = apres.fin === 'mat' ? 100 : apres.fin === 'nulle' ? 50 : 100 - win(enCp(apres.lines[0]));
      const perte = Math.max(0, wBest - wJoue);
      if (perte <= 2) { bravo(`${esc(sanFr(m.san))} est aussi bon que le coup du moteur.`); noter(true); return; }
      retour.className = 'ex-retour ko';
      const l = apres.lines?.[0];
      const traitBlanc = c.turn() === 'w';
      const ev = !l ? null : l.mate !== undefined ? { mate: traitBlanc ? l.mate : -l.mate } : { cp: traitBlanc ? l.cp : -l.cp };
      const coach = commenterEssai(ex.fen, uci, l?.pv || [], ev);
      retour.innerHTML = `${esc(coach.texte || `${sanFr(m.san)} n’est pas le bon coup.`)} <span class="discret">(perte : ${nf1.format(perte)} points de gain attendu) Réessaie ou regarde la solution.</span>`;
      jouerSon('erreur');
      direVoix(coach.oral || coach.texte);
      noter(false);
      setTimeout(() => { if (liste[k] === ex) { plateau.position(ex.fen); plateau.surbrillance(); } }, 1400);
    } catch { retour.textContent = 'Impossible de vérifier ce coup (serveur occupé ?).'; }
  }

  $('#ex-reessayer').onclick = () => { if (k < liste.length) remettre(); };
  $('#ex-indice').onclick = () => {
    const ex = liste[k];
    plateau.surbrillance(ex.meilleur.slice(0, 2));
    noter(false);
    toast('Indice', 'La pièce à jouer est en surbrillance.', { duree: 2500 });
  };
  $('#ex-solution').onclick = () => {
    const ex = liste[k];
    noter(false);
    plateau.figer();
    plateau.position(ex.fen);
    plateau.fleches([{ de: ex.meilleur.slice(0, 2), vers: ex.meilleur.slice(2, 4), couleur: '#81b64c' }]);
    $('#ex-retour').className = 'ex-retour';
    const bon = commenterBonCoup(ex.fen, ex.meilleur);
    $('#ex-retour').innerHTML = `Solution : ${bon.texte ? esc(bon.texte) : ''}<div class="ligne-pv">${esc(ligneSan(ex.fen, ex.pv))}</div>`;
    direVoix(['Voici la solution.', bon.oral].filter(Boolean).join(' '));
  };
  $('#ex-suivant').onclick = () => {
    if (k < liste.length - 1) { k++; afficher(); return; }
    $('#ex-barre').style.width = '100%';
    $('#ex-titre').textContent = `Série terminée : ${score}/${liste.length}`;
    $('#ex-contexte').textContent = score === liste.length ? 'Parfait !' : 'Les positions ratées reviendront en priorité la prochaine fois.';
    $('#ex-retour').innerHTML = `<button class="bouton principal" id="ex-nouvelle">Nouvelle série</button>`;
    $('#ex-nouvelle').onclick = () => vueEntrainement(vue, ctx, partieId);
    plateau.figer();
  };
  afficher();
}
