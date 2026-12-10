// Page « Problèmes » : tactique en 2 à 5 coups (base ouverte Lichess + positions tirées de tes parties).
import { coupAccepte, coupsATrouver, THEMES, THEMES_MENU } from './lib/problemes-logique.js';
import { commenterEssai, commenterBonCoup, oralThemes } from './coach.js';
import { jouerSon, dire as direVoix, taire as taireVoix } from './sons.js';

const ONGLETS = [
  ['classe', 'Classés'], ['theme', 'Thèmes'], ['course', 'Course'], ['serie', 'Série'],
  ['jour', 'Problème du jour'], ['parties', 'Tes parties'], ['tableau', 'Tableau de bord'],
];
const DUREE_COURSE = 180; // secondes
let minuteurCourse = null;

export async function vueProblemes(vue, ctx, chemin = '') {
  const { api, esc, nf1, etat, Echiquier, Chess, sanFr, toast } = ctx;
  clearInterval(minuteurCourse);
  const [mode = 'classe', arg] = chemin.split('/').filter(Boolean);
  const info = await api('/api/problemes/etat');
  const theme = etat.params?.theme || 'vert';

  vue.innerHTML = `
  <div class="entete-page"><h1>Problèmes</h1>
    <nav class="onglets">${ONGLETS.map(([k, l]) => `<a href="#/problemes/${k}" class="${k === mode ? 'actif' : ''}">${l}</a>`).join('')}</nav>
  </div>
  <div id="pb-zone"></div>
  <p class="credit discret">Problèmes issus de la <a href="https://database.lichess.org/#puzzles" target="_blank" rel="noopener">base ouverte Lichess</a> (CC0), vérifiés par Stockfish et joués des milliers de fois.</p>`;
  const zone = vue.querySelector('#pb-zone');
  // sur un petit écran, les onglets défilent : on montre celui qui est ouvert
  const ongletActif = vue.querySelector('.onglets a.actif');
  if (ongletActif) ongletActif.parentElement.scrollLeft = ongletActif.offsetLeft - (ongletActif.parentElement.clientWidth - ongletActif.offsetWidth) / 2;

  if (!info.disponibles && mode !== 'parties') {
    zone.innerHTML = `<div class="chargement"><h2>Préparation de la base de problèmes…</h2>
      <p class="discret">Téléchargement automatique depuis Lichess (environ une minute, une seule fois).</p>
      <div class="grande-barre"><span style="width:${Math.round((info.import.fraction || 0) * 100)}%"></span></div>
      ${info.import.erreur ? `<p class="discret">Échec : ${esc(info.import.erreur)}. Nouvel essai au prochain démarrage.</p>` : ''}</div>`;
    setTimeout(() => { if (location.hash.startsWith('#/problemes')) vueProblemes(vue, ctx, chemin); }, 3000);
    return;
  }
  if (mode === 'tableau') return tableau(zone, ctx, info);

  // ----- mise en page commune : échiquier + panneau -----
  zone.innerHTML = `
  <div class="problemes">
    <div class="colonne-plateau theme-${theme} plateau-theme-${theme}">
      <div class="consigne" id="pb-consigne"></div>
      <div class="cadre"><div id="pb-plateau"></div></div>
    </div>
    <aside class="carte pb-panneau">
      <div id="pb-haut"></div>
      <div id="pb-etat" class="pb-etat"></div>
      <div id="pb-infos" class="pb-infos"></div>
      <div class="ligne-actions pb-actions">
        <button class="bouton" id="pb-reessayer" title="Remettre le problème à son début et le refaire">↺ Réessayer</button>
        <button class="bouton" id="pb-indice">💡 Indice</button>
        <button class="bouton" id="pb-solution">Solution</button>
        <span class="espace"></span>
        <button class="bouton principal" id="pb-suivant">Suivant →</button>
      </div>
    </aside>
  </div>`;
  const $ = (s) => zone.querySelector(s);
  const plateau = new Echiquier($('#pb-plateau'));
  $('#pb-plateau').classList.add('jouable');

  // ----- état du problème en cours -----
  let pb = null, jeu = null, k = 0, joueur = 'w', debut = 0, issue = null, aide = false, rejoue = false;
  let termine = false, numeroEssai = 0; // termine : résolu ou solution montrée (pour cet essai)
  let tentatives = 0; // chaque coup essayé (pour ne pas afficher une explication périmée)
  let surFin = () => {};

  function consigne(txt, cls = '') { const c = $('#pb-consigne'); c.className = 'consigne ' + cls; c.innerHTML = txt; }

  function jouerUci(u, animer = true) {
    const m = jeu.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    plateau.position(jeu.fen(), { animer });
    plateau.surbrillance(m.from, m.to);
    return m;
  }

  function lancer(p, finCb = () => {}) {
    pb = p; surFin = finCb; issue = null; aide = false; rejoue = false;
    $('#pb-infos').innerHTML = p.source === 'parties' && p.contexte
      ? `<div class="discret">Ta partie contre <b>${esc(p.contexte.adversaire)}</b> (${new Date(p.contexte.date * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}) : ton adversaire vient de faire une faute.</div>`
      : `<div class="discret">${coupsATrouver(p.coups)} coup${coupsATrouver(p.coups) > 1 ? 's' : ''} à trouver · thèmes affichés à la fin</div>`;
    demarrer(p);
  }

  // remet le problème à son début (sans changer le résultat déjà enregistré : un problème raté le reste)
  function demarrer(p) {
    taireVoix();
    k = 0; termine = false;
    jeu = new Chess(p.fen);
    joueur = jeu.turn() === 'w' ? 'b' : 'w'; // le joueur répond au 1er coup (celui de l'adversaire)
    plateau.figer();
    plateau.orienter(joueur === 'b');
    plateau.position(p.fen, { animer: false });
    plateau.surbrillance(); plateau.marquer(); plateau.fleches([]);
    $('#pb-etat').innerHTML = '';
    consigne(`Observe le coup adverse…`);
    const essai = ++numeroEssai;
    setTimeout(() => {
      if (pb !== p || essai !== numeroEssai) return;
      jouerUci(p.coups[0]);
      k = 1;
      debut = Date.now();
      consigne(`<span class="pion ${joueur}"></span> À toi de jouer : <b>trouve le meilleur coup pour les ${joueur === 'w' ? 'blancs' : 'noirs'}</b>`);
      plateau.interactif((sq) => { try { return jeu.turn() === joueur ? jeu.moves({ square: sq, verbose: true }) : []; } catch { return []; } }, (mv) => tenter(mv));
    }, 700);
  }

  async function tenter(mv) {
    if (termine) return;
    tentatives++;
    const essaiEnCours = numeroEssai;
    const essai = new Chess(jeu.fen());
    let m;
    try { m = essai.move(mv); } catch { return; }
    const uci = m.from + m.to + (m.promotion || '');
    const attendu = pb.coups[k];
    let ok = coupAccepte(uci, attendu, essai.isCheckmate());
    // positions de tes parties : un autre coup gagnant est accepté (vérifié par le moteur)
    if (!ok && pb.source === 'parties') {
      plateau.position(essai.fen());
      consigne('Le moteur vérifie ton coup…');
      try {
        const [av, ap] = await Promise.all([
          api('/api/evaluer', { method: 'POST', body: { fen: jeu.fen(), profondeur: 16, multipv: 1 } }),
          api('/api/evaluer', { method: 'POST', body: { fen: essai.fen(), profondeur: 16, multipv: 1 } }),
        ]);
        const cp = (l) => (l.mate !== undefined ? Math.sign(l.mate) * 2000 : l.cp);
        ok = ap.fin === 'mat' || (-cp(ap.lines[0]) >= Math.min(cp(av.lines[0]) - 80, 400));
        if (ok) { jouerUci(uci); return reussir(true); }
      } catch {}
    }
    if (!ok) return rater(m);
    // bon coup : on joue la solution (pour garder la bonne pièce de promotion)
    jouerUci(essai.isCheckmate() ? uci : attendu);
    k++;
    if (k >= pb.coups.length || jeu.isCheckmate()) return reussir(false);
    consigne('✓ Bon coup, continue…', 'ok');
    plateau.figer();
    setTimeout(() => {
      if (essaiEnCours !== numeroEssai || pb.coups[k] == null) return;
      jouerUci(pb.coups[k]); k++;
      consigne(`<span class="pion ${joueur}"></span> Continue : <b>coup suivant ?</b>`);
      plateau.interactif((sq) => { try { return jeu.turn() === joueur ? jeu.moves({ square: sq, verbose: true }) : []; } catch { return []; } }, (x) => tenter(x));
    }, 450);
  }

  async function enregistrer(reussi) {
    if (issue) return null;
    issue = reussi ? 'reussi' : 'rate';
    const modeEnr = mode === 'theme' ? 'theme' : mode;
    try { return await api('/api/problemes/resultat', { method: 'POST', body: { id: pb.id, reussi: reussi && !aide, mode: modeEnr, tempsMs: Date.now() - debut } }); } catch { return null; }
  }

  /** Explication orale d'un problème : le coup clé (le premier coup à trouver) et le thème. */
  function oralReussite(prefixe = 'Bravo !') {
    try {
      const depart = new Chess(pb.fen);
      const u0 = pb.coups[0];
      depart.move({ from: u0.slice(0, 2), to: u0.slice(2, 4), promotion: u0[4] });
      const cle = commenterBonCoup(depart.fen(), pb.coups[1]);
      return [prefixe, cle.oral, oralThemes(pb.themes, pb.id)].filter(Boolean).join(' ');
    } catch { return prefixe; }
  }

  async function reussir(alternatif) {
    plateau.figer();
    termine = true;
    const dejaRate = issue === 'rate';
    const dejaReussi = issue === 'reussi';
    const r = await enregistrer(true);
    issue = dejaRate ? 'rate' : 'reussi';
    consigne(dejaReussi ? '✓ Encore réussi !' : dejaRate || aide ? '✓ Résolu (après une erreur ou un indice)' : '✓ Bravo, problème réussi !', 'ok');
    afficherFin(r, alternatif ? 'Coup gagnant différent de la ligne du moteur, mais tout aussi bon.' : '');
    if (mode !== 'course' && mode !== 'serie') direVoix(oralReussite());
    surFin(!dejaRate && !aide);
  }

  async function rater(m) {
    plateau.position(jeu.fen(), { animer: false });
    plateau.marquer(m.to, '✗', '#fa412d');
    jouerSon('erreur');
    const premier = !issue;
    const r = await enregistrer(false);
    if (mode === 'course' || mode === 'serie') { plateau.figer(); afficherFin(r); surFin(false); return; }
    const suite = 'Rejoue depuis cette position, « ↺ Réessayer » pour reprendre au début, ou regarde la solution.';
    consigne(`✗ ${esc(sanFr(m.san))} n’est pas le bon coup. <span class="discret">Le coach regarde pourquoi…</span>`, 'ko');
    if (premier) afficherFin(r, '', true);
    const essai = numeroEssai;
    setTimeout(() => { if (essai === numeroEssai) { plateau.marquer(); plateau.position(jeu.fen(), { animer: false }); } }, 900);
    // le coach : pourquoi ce coup ne marche pas (la réponse de l'adversaire, vue par le moteur)
    const fenAvant = jeu.fen();
    const uci = m.from + m.to + (m.promotion || '');
    const tentative = tentatives;
    let texte = '', oral = '';
    try {
      const apres = new Chess(fenAvant); apres.move(m);
      const e = await api('/api/evaluer', { method: 'POST', body: { fen: apres.fen(), profondeur: 14, multipv: 1 } });
      const l = e.lines?.[0];
      const traitBlanc = apres.turn() === 'w';
      const ev = !l ? null : l.mate !== undefined ? { mate: traitBlanc ? l.mate : -l.mate } : { cp: traitBlanc ? l.cp : -l.cp };
      ({ texte, oral } = commenterEssai(fenAvant, uci, l?.pv || [], ev));
    } catch {}
    if (essai !== numeroEssai || termine || tentative !== tentatives) return; // recommencé, autre coup ou solution entre-temps
    consigne(`${esc(texte || `✗ ${sanFr(m.san)} n’est pas le bon coup.`)} <span class="discret">${suite}</span>`, 'ko');
    if (mode !== 'course' && mode !== 'serie') direVoix(oral || texte); // la voix du coach approfondit l'explication
  }

  function afficherFin(r, note = '', provisoire = false) {
    const themes = pb.themes.filter((t) => THEMES[t]).map((t) => `<a class="etiquette" href="#/problemes/theme/${t}">${esc(THEMES[t])}</a>`).join(' ');
    const delta = r?.compte ? `<span class="${r.delta >= 0 ? 'hausse' : 'baisse'}">${r.delta >= 0 ? '+' : ''}${r.delta}</span>` : '';
    $('#pb-infos').innerHTML = `
      ${note ? `<div class="discret">${esc(note)}</div>` : ''}
      ${pb.source === 'lichess' ? `<div class="kv"><span>Difficulté du problème</span><b>${pb.note}</b></div>` : ''}
      ${r?.compte ? `<div class="kv"><span>Ton classement problèmes</span><b>${r.note} ${delta}</b></div>` : ''}
      ${!provisoire && themes ? `<div class="themes-pb">${themes}</div>` : ''}
      ${pb.source === 'parties' && pb.contexte ? `<div class="discret">Dans la partie, tu avais joué <b>${esc(sanFr(pb.contexte.joue))}</b>. <a href="#/partie/${esc(pb.contexte.partie)}">Revoir la partie</a></div>` : ''}
      ${pb.source === 'lichess' && !provisoire ? `<a class="petit-texte" href="https://lichess.org/training/${esc(pb.id)}" target="_blank" rel="noopener">Voir ce problème sur Lichess ↗</a>` : ''}`;
    if (mode === 'classe' && r?.compte) { info.classes++; info.noteMax = Math.max(info.noteMax, r.note); majHaut(r.note); }
  }

  function montrerSolution() {
    if (!pb || termine) return;
    enregistrer(false);
    if (issue !== 'reussi') issue = 'rate';
    termine = true;
    plateau.figer();
    plateau.marquer();
    plateau.position(jeu.fen(), { animer: false });
    const reste = pb.coups.slice(k);
    let i = 0;
    consigne('Solution :', '');
    const sans = [];
    const essai = numeroEssai;
    const pas = () => {
      if (essai !== numeroEssai) return; // « Réessayer » pendant l'animation
      if (i >= reste.length) { consigne(`Solution : <b>${esc(sans.join(' '))}</b> · « ↺ Réessayer » pour la rejouer toi-même`, ''); afficherFin(null); direVoix(oralReussite('Voici la solution.')); return; }
      const m = jouerUci(reste[i++]);
      sans.push(sanFr(m.san));
      consigne(`Solution : <b>${esc(sans.join(' '))}</b>`, '');
      setTimeout(pas, 700);
    };
    pas();
  }

  $('#pb-reessayer').onclick = () => {
    if (!pb) return;
    demarrer(pb);
  };
  $('#pb-indice').onclick = () => {
    if (!pb || k >= pb.coups.length || termine) return;
    aide = true;
    plateau.surbrillance(pb.coups[k].slice(0, 2));
    toast('Indice', 'La pièce à jouer est en surbrillance (le problème ne comptera pas comme réussi).', { duree: 3000 });
  };
  $('#pb-solution').onclick = montrerSolution;

  // ----- en-tête du panneau selon le mode -----
  function majHaut(note) {
    if (mode !== 'classe') return;
    $('#pb-haut').innerHTML = `<div class="pb-note"><small>Ton classement problèmes</small><b>${note}</b>
      <span class="discret">record ${Math.max(info.noteMax, note)} · ${info.classes} problèmes classés</span></div>`;
  }

  if (mode === 'classe' || mode === 'theme' || mode === 'parties') {
    if (mode === 'classe') majHaut(info.note);
    if (mode === 'theme') {
      $('#pb-haut').innerHTML = `<label class="pb-choix">Thème
        <select id="pb-theme">${THEMES_MENU.map((t) => `<option value="${t}" ${t === (arg || 'fork') ? 'selected' : ''}>${esc(THEMES[t])}</option>`).join('')}</select></label>`;
      $('#pb-theme').onchange = (e) => { location.hash = `#/problemes/theme/${e.target.value}`; };
    }
    if (mode === 'parties') {
      $('#pb-haut').innerHTML = `<div class="pb-note"><small>Tes parties</small><b>${info.deTesParties || '…'}</b>
        <span class="discret">positions où ton adversaire a fait une faute et où un coup gagnant existait</span></div>`;
    }
    const charger = async () => {
      const r = await api(`/api/problemes/suivant?mode=${mode === 'theme' ? 'classe' : mode}${mode === 'theme' ? `&theme=${encodeURIComponent(arg || 'fork')}` : ''}`);
      if (!r.probleme) { $('#pb-etat').innerHTML = '<div class="discret">Aucun problème disponible ici pour l’instant (analyse d’abord quelques parties).</div>'; return; }
      lancer(r.probleme);
      if (mode === 'parties' && !info.deTesParties) {
        info.deTesParties = (await api('/api/problemes/etat')).deTesParties;
        const b = zone.querySelector('.pb-note b');
        if (b) b.textContent = `${info.deTesParties} positions`;
      }
    };
    $('#pb-suivant').onclick = charger;
    return charger();
  }

  if (mode === 'jour') {
    $('#pb-haut').innerHTML = `<div class="pb-note"><small>Problème du jour</small><b>${new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</b></div>`;
    const r = await api('/api/problemes/jour');
    // un seul problème par jour : « ↺ Réessayer » le remet à zéro ; « Suivant » mène aux problèmes classés
    $('#pb-suivant').textContent = 'Problèmes classés →';
    $('#pb-suivant').onclick = () => { location.hash = '#/problemes/classe'; };
    return lancer(r.probleme);
  }

  // ----- Course (3 minutes, 3 erreurs) et Série (une erreur = fin) -----
  const course = mode === 'course';
  let liste = [], idx = 0, score = 0, erreurs = 0, fini = false, fin = 0;
  $('#pb-indice').hidden = true; $('#pb-solution').hidden = true; $('#pb-reessayer').hidden = true; // course et série : pas de seconde chance
  const majScore = () => {
    const reste = course ? Math.max(0, Math.round((fin - Date.now()) / 1000)) : null;
    $('#pb-haut').innerHTML = `<div class="pb-course">
      <div><small>${course ? 'Temps' : 'Série'}</small><b class="${course && reste < 30 ? 'baisse' : ''}">${course ? `${Math.floor(reste / 60)}:${String(reste % 60).padStart(2, '0')}` : score}</b></div>
      <div><small>Réussis</small><b>${score}</b></div>
      ${course ? `<div><small>Erreurs</small><b class="croix">${'✗'.repeat(erreurs)}<span class="discret">${'✗'.repeat(3 - erreurs)}</span></b></div>` : ''}
      <div><small>Record</small><b>${info.records[mode]}</b></div></div>`;
  };
  const terminer = async () => {
    if (fini) return;
    fini = true; clearInterval(minuteurCourse); plateau.figer();
    const r = await api('/api/problemes/record', { method: 'POST', body: { type: mode, score } });
    consigne(`${course ? 'Temps écoulé ou 3 erreurs' : 'Série terminée'} : <b>${score} problème${score > 1 ? 's' : ''} réussi${score > 1 ? 's' : ''}</b>${r.nouveau ? ' · 🏆 Nouveau record !' : ''}`, r.nouveau ? 'ok' : '');
    $('#pb-suivant').textContent = 'Rejouer';
    $('#pb-suivant').onclick = () => vueProblemes(vue, ctx, chemin);
    info.records[mode] = r.record; majScore();
  };
  const prochain = () => {
    if (fini) return;
    if (idx >= liste.length) return terminer();
    lancer(liste[idx++], (reussi) => {
      if (reussi) score++; else erreurs++;
      majScore();
      if ((!course && !reussi) || (course && erreurs >= 3)) return terminer();
      setTimeout(prochain, reussi ? 500 : 1200);
    });
  };
  $('#pb-suivant').textContent = 'Commencer';
  consigne(course
    ? '<b>Course</b> : résous un maximum de problèmes en 3 minutes. Difficulté croissante, 3 erreurs et c’est fini.'
    : '<b>Série</b> : difficulté croissante, sans limite de temps. Une seule erreur et la série s’arrête.');
  majScore();
  $('#pb-suivant').onclick = async () => {
    $('#pb-suivant').hidden = true;
    liste = (await api(`/api/problemes/serie?type=${mode}`)).problemes;
    if (course) {
      fin = Date.now() + DUREE_COURSE * 1000;
      minuteurCourse = setInterval(() => {
        if (!location.hash.startsWith('#/problemes/course')) { clearInterval(minuteurCourse); return; }
        majScore();
        if (Date.now() >= fin) terminer();
      }, 500);
    }
    prochain();
  };
}

// ----- Tableau de bord -----
function tableau(zone, ctx, info) {
  const { esc } = ctx;
  const taux = info.total ? Math.round((100 * info.reussis) / info.total) : null;
  const themes = info.themes.map((t) => ({ ...t, taux: t.reussis / t.essais }));
  const faibles = themes.filter((t) => t.essais >= 3).sort((a, b) => a.taux - b.taux).slice(0, 5);
  const h = info.historique;
  let courbe = '<div class="vide">Résous quelques problèmes classés pour voir ta progression.</div>';
  if (h.length > 1) {
    const W = 640, H = 150, lo = Math.min(...h.map((x) => x.note)) - 20, hi = Math.max(...h.map((x) => x.note)) + 20;
    const X = (i) => 30 + (i / (h.length - 1)) * (W - 36), Y = (v) => 8 + (1 - (v - lo) / (hi - lo)) * (H - 22);
    courbe = `<svg class="courbe" viewBox="0 0 ${W} ${H}">
      ${[lo, (lo + hi) / 2, hi].map((v) => `<line x1="30" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" class="grille"/><text x="26" y="${Y(v) + 4}" class="axe" text-anchor="end">${Math.round(v)}</text>`).join('')}
      <polyline fill="none" stroke="#81b64c" stroke-width="2.5" stroke-linejoin="round" points="${h.map((x, i) => `${X(i)},${Y(x.note)}`).join(' ')}"/></svg>`;
  }
  zone.innerHTML = `
  <section class="stats">
    <div class="stat"><div class="lib">Classement problèmes</div><div class="val">${info.note}</div><div class="sous">record ${info.noteMax}</div></div>
    <div class="stat"><div class="lib">Problèmes joués</div><div class="val">${info.total}</div><div class="sous">${taux != null ? `${taux} % de réussite` : '—'}</div></div>
    <div class="stat"><div class="lib">Record Course (3 min)</div><div class="val">${info.records.course}</div><div class="sous"><a href="#/problemes/course">Tenter de le battre</a></div></div>
    <div class="stat"><div class="lib">Record Série</div><div class="val">${info.records.serie}</div><div class="sous"><a href="#/problemes/serie">Tenter de le battre</a></div></div>
  </section>
  <div class="grille-stats">
    <div class="carte bloc"><h3>Progression du classement</h3>${courbe}</div>
    <div class="carte bloc"><h3>Thèmes à travailler en priorité</h3>
      ${faibles.length ? faibles.map((t) => `<div class="barre-phase"><span class="lib-phase">${esc(t.nom)}</span>
        <div class="piste"><div class="rempli" style="width:${Math.round(t.taux * 100)}%;background:${t.taux < 0.5 ? 'var(--defaite)' : t.taux < 0.7 ? '#f7c631' : 'var(--accent)'}"></div></div>
        <a class="bouton petit" href="#/problemes/theme/${t.theme}">S’entraîner</a></div>`).join('')
        : '<div class="vide">Il faut au moins 3 problèmes par thème pour repérer tes points faibles.</div>'}
    </div>
    <div class="carte bloc" style="grid-column:1/-1"><h3>Réussite par thème</h3>
      <table class="table-ouv"><tr class="entete"><td>Thème</td><td class="n">Joués</td><td class="n">Réussis</td><td class="n">Taux</td><td></td></tr>
      ${themes.sort((a, b) => b.essais - a.essais).map((t) => `<tr><td>${esc(t.nom)}</td><td class="n">${t.essais}</td><td class="n">${t.reussis}</td>
        <td class="n ${t.taux >= 0.7 ? 'bon' : t.taux < 0.5 ? 'mauvais' : ''}">${Math.round(t.taux * 100)} %</td>
        <td class="n"><a href="#/problemes/theme/${t.theme}">jouer</a></td></tr>`).join('') || '<tr><td colspan="5" class="discret">Pas encore de données.</td></tr>'}
      </table></div>
  </div>`;
}
