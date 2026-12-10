// Interface : liste des parties, vue d'analyse, synchro temps réel.
import { Chess } from './lib/chess.js';
import { CATEGORIES } from './lib/classification.js';
import { Echiquier } from './echiquier.js';
import { graphique } from './graphique.js';
import { expliquer } from './explications.js';
import { commenter } from './coach.js';
import { dire as direVoix, taire as taireVoix, reglagesSon, jouerSon, voixDisponibles, nomVoixActuelle, choisirVoixParNom, voixNaturelle } from './sons.js';
import { vueStatistiques } from './statistiques.js';
import { routeEntrainement } from './entrainement.js';
import { PIECES } from './pieces.js';
import { vueProblemes } from './problemes.js';
import { vueAnalyse, fermerAnalyse } from './analyse-libre.js';

const $ = (s, r = document) => r.querySelector(s);
const CAT = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
const nf1 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const etat = {
  parties: [], pseudo: 'tr3iz21', params: null, coeurs: 8,
  filtres: { resultat: '', cadence: '', couleur: '', q: '' },
  limite: 150, progres: {}, nouvelles: new Set(),
};

// ---------- Utilitaires d'affichage ----------
const NULLES = ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'];
const RAISONS = {
  checkmated: 'par mat', resigned: 'par abandon', timeout: 'au temps', abandoned: 'partie abandonnée',
  lose: '', agreed: 'par accord', repetition: 'par répétition', stalemate: 'par pat',
  insufficient: 'matériel insuffisant', '50move': 'règle des 50 coups', timevsinsufficient: 'temps / matériel insuffisant',
  kingofthehill: 'roi au centre', threecheck: 'trois échecs', bughousepartnerlose: 'partenaire',
};
const CADENCES = { rapid: 'Rapide', blitz: 'Blitz', bullet: 'Bullet', daily: 'Quotidienne', import: 'Import' };

function pointDeVue(p) {
  const moi = etat.pseudo.toLowerCase();
  const blanc = p.source === 'import' ? p.noirs?.toLowerCase() !== moi : p.blancs?.toLowerCase() === moi;
  const monRes = blanc ? p.res_blancs : p.res_noirs;
  const sonRes = blanc ? p.res_noirs : p.res_blancs;
  let issue = 'd', raison = RAISONS[monRes] ?? monRes;
  if (monRes === 'win') { issue = 'v'; raison = RAISONS[sonRes] ?? sonRes; }
  else if (NULLES.includes(monRes)) issue = 'n';
  else if (monRes === '?') { issue = 'n'; raison = ''; }
  return {
    couleur: blanc ? 'w' : 'b',
    adv: blanc ? p.noirs : p.blancs, eloAdv: blanc ? p.elo_noirs : p.elo_blancs, monElo: blanc ? p.elo_blancs : p.elo_noirs,
    issue, raison,
    accCc: blanc ? p.acc_blancs : p.acc_noirs,
    accIci: p.analyse?.precision?.[blanc ? 'w' : 'b'] ?? null,
  };
}

function cadence(tc) {
  if (!tc) return '';
  if (tc.includes('/')) return `${Math.round(+tc.split('/')[1] / 86400)} j`;
  const [b, inc] = tc.split('+');
  const m = +b / 60;
  return inc ? `${m >= 1 ? m : b + ' s'}|${inc}` : `${m >= 1 ? m + ' min' : b + ' s'}`;
}

function nomOuverture(p) {
  if (!p.eco_url) return '';
  const slug = decodeURIComponent(p.eco_url.split('/').pop());
  return slug.replace(/-(\d+)\.\.\./g, ' $1...').replace(/-(\d+)\./g, ' $1.').replace(/-/g, ' ').replace(/\.\.\.\s/g, '...');
}

function dateCourte(t) {
  const d = new Date(t * 1000);
  return {
    jour: d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined }),
    heure: d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
  };
}

const PIECES_FR = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' };
const sanFr = (san) => san.replace(/[KQRBN]/g, (c) => PIECES_FR[c]);

function formatEval(e) {
  if (!e) return '';
  if (e.mate !== undefined) {
    if (e.mate === 0) return e.gagnant === 'w' ? '1-0' : '0-1';
    return (e.mate > 0 ? '+' : '−') + 'M' + Math.abs(e.mate);
  }
  const v = e.cp / 100;
  return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2).replace('.', ',');
}

const iconeCat = (id) => {
  const c = CAT[id];
  return `<span class="icone-cat" style="background:${c.couleur}" title="${esc(c.nom)}">${esc(c.symbole)}</span>`;
};

function toast(titre, sous, { classe = '', clic, duree = 7000 } = {}) {
  const t = document.createElement('div');
  t.className = 'toast ' + classe;
  t.innerHTML = `<div><div class="t">${esc(titre)}</div><div class="s">${esc(sous || '')}</div></div>`;
  t.onclick = () => { clic?.(); fermer(); };
  const fermer = () => { t.classList.add('partir'); setTimeout(() => t.remove(), 300); };
  $('#toasts').appendChild(t);
  setTimeout(fermer, duree);
}

// Sur l'iPhone, le « serveur » tourne dans le téléphone (iphone/serveur-local.js) : mêmes adresses, sans réseau.
async function api(url, opts = {}) {
  if (window.serveurLocal) return window.serveurLocal.requete(url, opts);
  const r = await fetch(url, { ...opts, headers: { 'Content-Type': 'application/json' }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const j = await r.json();
  if (!r.ok) throw new Error(j.erreur || r.statusText);
  return j;
}

// ---------- Synchro / événements ----------
let derniereErreurSynchro = null;
function afficherSynchro(s) {
  const el = $('#etat-synchro');
  // une erreur de récupération (pseudo inconnu, pas de réseau…) s'affiche en clair
  if (s.erreur && s.erreur !== derniereErreurSynchro && !s.enCours) toast('Récupération des parties impossible', s.erreur, { duree: 9000 });
  derniereErreurSynchro = s.erreur || null;
  // (après une erreur, la pastille redevient le bouton « Actualiser » pour réessayer)
  el.className = 'pastille ' + (s.enCours ? 'actif' : s.erreur ? 'erreur-douce' : s.derniere ? 'ok' : '');
  if (s.progres && !s.historiqueComplet && s.enCours) { el.textContent = `Import de l'historique… ${s.progres.fait}/${s.progres.total}`; return; }
  if (s.enCours) { el.textContent = 'Recherche de tes parties…'; return; }
  etat.derniereSynchro = s.derniere;
  majPastilleTemps();
}
function majPastilleTemps() {
  const el = $('#etat-synchro');
  if (el.classList.contains('actif')) return;
  // pas de recherche automatique (PC comme iPhone) : la pastille est le bouton « Actualiser »
  const s = etat.derniereSynchro ? Math.max(0, Math.round((Date.now() - etat.derniereSynchro) / 60000)) : null;
  el.textContent = `↻ Actualiser${s == null ? '' : ` · ${s < 1 ? 'à l’instant' : s < 60 ? `il y a ${s} min` : `il y a ${Math.round(s / 60)} h`}`}`;
  el.title = 'Chercher tes nouvelles parties sur chess.com';
}
// cliquer sur la pastille cherche tes nouvelles parties sur chess.com (uniquement à ce moment-là)
$('#etat-synchro').addEventListener('click', async () => {
  if ($('#etat-synchro').classList.contains('actif')) return;
  if (!etat.params?.pseudo) { $('#btn-params').click(); return; }
  derniereErreurSynchro = null; // une erreur qui se répète est de nouveau signalée
  try {
    const r = await api('/api/synchro', { method: 'POST' });
    if (r.etat.erreur) return; // déjà signalée par afficherSynchro
    toast(r.nouvelles ? `${r.nouvelles} nouvelle${r.nouvelles > 1 ? 's' : ''} partie${r.nouvelles > 1 ? 's' : ''}` : 'Aucune nouvelle partie',
      r.etat.erreur ? r.etat.erreur : r.nouvelles ? (etat.params?.analyseAuto ? 'Analyse en cours…' : 'Ouvre-les pour les analyser.') : 'Tout est à jour.', { duree: 4000 });
  } catch (e) { toast('Actualisation impossible', e.message); }
});
setInterval(majPastilleTemps, 1000);

function ecouter() {
  const es = window.serveurLocal ? window.serveurLocal.flux('/api/evenements') : new EventSource('/api/evenements');
  es.addEventListener('synchro', (e) => afficherSynchro(JSON.parse(e.data)));
  es.addEventListener('parties', async (e) => {
    const d = JSON.parse(e.data);
    await chargerParties();
    if (!d.initial) {
      for (const id of d.nouvelles) {
        etat.nouvelles.add(id);
        const p = etat.parties.find((x) => x.id === id);
        if (!p) continue;
        const v = pointDeVue(p);
        toast('Nouvelle partie', `${v.issue === 'v' ? 'Victoire' : v.issue === 'd' ? 'Défaite' : 'Nulle'} contre ${p ? v.adv : ''} · ${etat.params?.analyseAuto ? 'analyse en cours…' : 'clique pour analyser'}`,
          { classe: 'nouvelle', clic: () => { location.hash = '#/partie/' + id; }, duree: 12000 });
      }
      document.title = '● Nouvelle partie — Entraîneur d’échecs';
      setTimeout(() => { document.title = 'Entraîneur d’échecs'; }, 8000);
    }
    if (vueCourante === 'liste') rendreListe();
  });
  es.addEventListener('analyse', (e) => {
    const d = JSON.parse(e.data);
    etat.progres[d.id] = d;
    if (d.etat === 'fini') {
      const p = etat.parties.find((x) => x.id === d.id);
      if (p) p.analyse = d.resume;
    }
    if (vueCourante === 'liste') majLigne(d.id);
    if (vueCourante === 'partie' && vuePartie?.id === d.id) vuePartie.surEvenement(d);
  });
  es.addEventListener('calibration', () => { chargerParties().then(() => route()); });
}

async function chargerParties() {
  const j = await api('/api/parties');
  etat.parties = j.parties;
  etat.pseudo = j.pseudo;
  if (j.enCours) etat.progres[j.enCours.id] = { id: j.enCours.id, etat: 'encours', progres: j.enCours.progres };
  for (const id of j.file) etat.progres[id] = { id, etat: 'attente' };
  afficherSynchro(j.synchro);
}

// ---------- Vue liste ----------
let vueCourante = null;
let vuePartie = null;

function mesParties() {
  const moi = etat.pseudo.toLowerCase();
  return etat.parties.filter((p) => p.source === 'import' || [p.blancs, p.noirs].some((u) => u?.toLowerCase() === moi));
}

/** Lundi 0 h (heure locale) de la semaine en cours : les compteurs de l'accueil repartent de zéro chaque lundi. */
function debutSemaine(d = new Date()) {
  const l = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  l.setDate(l.getDate() - ((l.getDay() + 6) % 7)); // dimanche = 6 jours après lundi
  return l;
}

function rendreStats(parties) {
  const toutesVues = parties.filter((p) => p.source !== 'import').map((p) => ({ p, v: pointDeVue(p) }));
  // parties, bilan et précision : semaine en cours seulement (du lundi au lundi) ; classements : toujours le dernier connu
  const lundi = debutSemaine();
  const vues = toutesVues.filter(({ p }) => p.end_time * 1000 >= lundi.getTime());
  const n = vues.length || 1;
  const c = { v: 0, n: 0, d: 0 };
  vues.forEach(({ v }) => c[v.issue]++);
  const ici = vues.filter(({ v }) => v.accIci != null);
  const cc = vues.filter(({ v }) => v.accCc != null);
  const depuis = lundi.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const moy = (l, k) => (l.length ? l.reduce((a, x) => a + x.v[k], 0) / l.length : null);
  const classement = {};
  for (const { p, v } of toutesVues) if (!(p.time_class in classement) && v.monElo) classement[p.time_class] = v.monElo;
  const pct = (x) => Math.round((100 * x) / n);
  return `
  <section class="stats">
    <div class="stat"><div class="lib">Parties cette semaine</div><div class="val">${vues.length}</div>
      <div class="sous">depuis ${depuis} · ${ici.length} analysée${ici.length > 1 ? 's' : ''}</div></div>
    <div class="stat"><div class="lib">Bilan de la semaine</div>
      <div class="val">${pct(c.v)} %<span class="discret" style="font-size:14px;font-weight:600"> de victoires</span></div>
      <div class="barre-vnd"><span style="width:${pct(c.v)}%;background:var(--victoire)"></span><span style="width:${pct(c.n)}%;background:var(--nulle)"></span><span style="width:${pct(c.d)}%;background:var(--defaite)"></span></div>
      <div class="sous">${c.v} V · ${c.n} N · ${c.d} D</div></div>
    <div class="stat"><div class="lib">Précision de la semaine</div>
      <div class="val">${moy(ici, 'accIci') != null ? nf1.format(moy(ici, 'accIci')) : '—'}</div>
      <div class="sous">chess.com : ${moy(cc, 'accCc') != null ? nf1.format(moy(cc, 'accCc')) : '—'} (${cc.length} revues)</div></div>
    ${['rapid', 'blitz', 'bullet', 'daily'].filter((k) => classement[k]).map((k) => `
    <div class="stat"><div class="lib">Classement ${CADENCES[k].toLowerCase()}</div><div class="val">${classement[k]}</div>
      <div class="sous">${toutesVues.filter(({ p }) => p.time_class === k).length} parties au total</div></div>`).join('')}
  </section>`;
}

function filtrer(parties) {
  const f = etat.filtres;
  const q = f.q.trim().toLowerCase();
  return parties.filter((p) => {
    const v = pointDeVue(p);
    if (f.resultat && v.issue !== f.resultat) return false;
    if (f.cadence && p.time_class !== f.cadence) return false;
    if (f.couleur && v.couleur !== f.couleur) return false;
    if (q && !String(v.adv).toLowerCase().includes(q)) return false;
    return true;
  });
}

function htmlPrecision(p, v) {
  const pr = etat.progres[p.id];
  if (pr && (pr.etat === 'encours' || pr.etat === 'attente')) {
    return `<span class="etiquette-analyse">${pr.etat === 'attente' ? 'En attente…' : 'Analyse ' + Math.round((pr.progres || 0) * 100) + ' %'}</span>
      <div class="barre-progres"><span style="width:${Math.round((pr.progres || 0) * 100)}%"></span></div>`;
  }
  if (v.accIci != null) return `<span class="ici">${nf1.format(v.accIci)}</span>${v.accCc != null ? `<span class="ref">chess.com ${nf1.format(v.accCc)}</span>` : ''}`;
  if (v.accCc != null) return `<span class="discret">—</span><span class="ref">chess.com ${nf1.format(v.accCc)}</span>`;
  return '<span class="discret">—</span>';
}

function htmlLigne(p) {
  const v = pointDeVue(p);
  const d = dateCourte(p.end_time);
  const marque = { v: '+', d: '−', n: '½' }[v.issue];
  const lib = { v: 'Victoire', d: 'Défaite', n: 'Nulle' }[v.issue];
  return `<div class="ligne-partie ${etat.nouvelles.has(p.id) ? 'nouvelle' : ''}" data-id="${esc(p.id)}" role="link" tabindex="0">
    <div class="date"><b>${esc(d.jour)}</b>${esc(d.heure)}</div>
    <div class="adv"><span class="pion ${v.couleur}" title="${v.couleur === 'w' ? 'Blancs' : 'Noirs'}"></span>
      <span class="nom">${esc(v.adv)}</span><span class="elo">${v.eloAdv ? '(' + v.eloAdv + ')' : ''}</span></div>
    <div class="resultat res-${v.issue}"><span class="marque-res">${marque}</span><span>${lib}<span class="raison">${esc(v.raison || '')}</span></span></div>
    <div class="cadence"><b>${esc(CADENCES[p.time_class] || p.time_class || '')}</b> · ${esc(cadence(p.time_control))}${p.rated === 0 && p.source !== 'import' ? ' · amicale' : ''}</div>
    <div class="ouverture" title="${esc(nomOuverture(p))}">${p.eco ? `<span class="eco">${esc(p.eco)}</span>` : ''}${esc(nomOuverture(p))}</div>
    <div class="precision">${htmlPrecision(p, v)}</div>
    <div class="action"><button class="bouton petit ${p.analyse ? 'fantome' : ''}" tabindex="-1">${p.analyse ? 'Revoir' : 'Analyser'}</button></div>
  </div>`;
}

function majLigne(id) {
  const el = document.querySelector(`.ligne-partie[data-id="${CSS.escape(id)}"]`);
  const p = etat.parties.find((x) => x.id === id);
  if (el && p) el.outerHTML = htmlLigne(p);
}

function rendreListe() {
  vueCourante = 'liste';
  const toutes = mesParties();
  const liste = filtrer(toutes);
  const f = etat.filtres;
  const seg = (nom, opts) => `<div class="segment" data-filtre="${nom}">${opts.map(([v, l]) => `<button data-v="${v}" class="${f[nom] === v ? 'actif' : ''}">${l}</button>`).join('')}</div>`;
  const cadencesPresentes = [...new Set(toutes.map((p) => p.time_class))];
  $('#vue').innerHTML = `
    ${rendreStats(toutes)}
    <section class="filtres">
      <input type="search" id="recherche" placeholder="Rechercher un adversaire…" value="${esc(f.q)}">
      ${seg('resultat', [['', 'Tous'], ['v', 'Victoires'], ['n', 'Nulles'], ['d', 'Défaites']])}
      ${seg('couleur', [['', 'Les deux'], ['w', 'Blancs'], ['b', 'Noirs']])}
      <select id="f-cadence"><option value="">Toutes cadences</option>${cadencesPresentes.map((c) => `<option value="${c}" ${f.cadence === c ? 'selected' : ''}>${CADENCES[c] || c}</option>`).join('')}</select>
      <span class="compteur">${liste.length} partie${liste.length > 1 ? 's' : ''}</span>
    </section>
    <section class="liste">
      <div class="ligne-partie entete"><div class="date">Date</div><div>Adversaire</div><div>Résultat</div><div class="cadence">Cadence</div><div class="ouverture">Ouverture</div><div>Précision</div><div class="action"></div></div>
      ${liste.length ? liste.slice(0, etat.limite).map(htmlLigne).join('') : `<div class="vide">${toutes.length ? 'Aucune partie ne correspond aux filtres.' : 'Récupération de tes parties chess.com…'}</div>`}
    </section>
    ${liste.length > etat.limite ? `<div class="plus"><button class="bouton" id="plus">Afficher plus (${liste.length - etat.limite} restantes)</button></div>` : ''}
  `;
  $('#recherche').oninput = (e) => { f.q = e.target.value; etat.limite = 150; rendreListeGarderFocus(); };
  $('#f-cadence').onchange = (e) => { f.cadence = e.target.value; rendreListe(); };
  document.querySelectorAll('.segment').forEach((s) => s.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    f[s.dataset.filtre] = b.dataset.v; rendreListe();
  }));
  $('#plus')?.addEventListener('click', () => { etat.limite += 200; rendreListe(); });
  $('.liste').addEventListener('click', (e) => {
    const l = e.target.closest('.ligne-partie[data-id]');
    if (l) location.hash = '#/partie/' + l.dataset.id;
  });
  $('.liste').addEventListener('keydown', (e) => {
    const l = e.target.closest('.ligne-partie[data-id]');
    if (l && e.key === 'Enter') location.hash = '#/partie/' + l.dataset.id;
  });
}
function rendreListeGarderFocus() {
  const pos = $('#recherche').selectionStart;
  rendreListe();
  const r = $('#recherche'); r.focus(); r.setSelectionRange(pos, pos);
}

// ---------- Vue d'analyse ----------
class VuePartie {
  constructor(id) { this.id = id; this.ply = 0; }

  async charger() {
    const d = await api('/api/partie/' + encodeURIComponent(this.id));
    this.partie = d.partie;
    this.v = pointDeVue(d.partie);
    if (!d.rapport) {
      const deja = d.etat;
      this.rendreAttente(deja?.progres || 0, deja?.etat === 'attente');
      if (!deja) await api('/api/analyser/' + encodeURIComponent(this.id), { method: 'POST', body: {} });
      return;
    }
    this.r = d.rapport;
    this.infoAnalyse = d.analyse;
    this.rendre();
  }

  surEvenement(e) {
    if (e.etat === 'fini') this.charger();
    else if (e.etat === 'erreur') $('#vue').innerHTML = `<div class="chargement"><h2>Analyse impossible</h2><p class="discret">${esc(e.message)}</p></div>`;
    else if (!this.r) this.rendreAttente(e.progres || 0, e.etat === 'attente');
  }

  rendreAttente(p, attente) {
    const v = this.v;
    const existant = $('#vue .chargement .grande-barre span');
    if (existant) { existant.style.width = `${Math.round(p * 100)}%`; $('#vue .chargement .pct').textContent = attente ? 'En file d’attente…' : `Stockfish analyse la partie… ${Math.round(p * 100)} %`; return; }
    $('#vue').innerHTML = `<div class="chargement">
      <h2>${esc(this.partie.blancs)} – ${esc(this.partie.noirs)}</h2>
      <p class="discret">${v.issue === 'v' ? 'Victoire' : v.issue === 'd' ? 'Défaite' : 'Nulle'} ${esc(v.raison || '')} · profondeur ${etat.params?.profondeur ?? 20}</p>
      <div class="grande-barre"><span style="width:${Math.round(p * 100)}%"></span></div>
      <div class="discret pct">${attente ? 'En file d’attente…' : `Stockfish analyse la partie… ${Math.round(p * 100)} %`}</div>
    </div>`;
  }

  rendre() {
    vueCourante = 'partie';
    const r = this.r, p = this.partie, v = this.v;
    const theme = etat.params?.theme || 'vert';
    const res = r.entetes.Result || '*';
    const accCc = { w: p.acc_blancs, b: p.acc_noirs };
    const carteJoueur = (c) => {
      const nom = c === 'w' ? p.blancs : p.noirs;
      const elo = c === 'w' ? p.elo_blancs : p.elo_noirs;
      return `<div class="carte joueur ${c} ${c === 'b' ? 'droite' : ''}">
        <div class="acc">${r.precision[c] != null ? nf1.format(r.precision[c]) : '—'}<small>Précision</small></div>
        <div><div class="nomj">${esc(nom)} ${nom?.toLowerCase() === etat.pseudo ? '<span class="discret" style="font-weight:500">(toi)</span>' : ''}</div>
          <div class="infos">${elo ? 'Classement ' + elo + ' · ' : ''}Partie jouée ≈ <b>${r.elo[c] ?? '—'}</b></div>
          ${accCc[c] != null ? `<div class="ref-cc">chess.com : ${nf1.format(accCc[c])} (écart ${(r.precision[c] - accCc[c] >= 0 ? '+' : '') + nf1.format(r.precision[c] - accCc[c])})</div>` : ''}
        </div></div>`;
    };
    const ouv = r.ouverture ? `${r.ouverture.eco} · ${r.ouverture.nom}` : nomOuverture(p);
    $('#vue').innerHTML = `
    <div class="analyse">
      <div class="joueurs">
        ${carteJoueur('w')}
        <div class="carte milieu-partie"><div class="score">${esc(res.replace('1/2', '½').replace('1/2', '½'))}</div>
          <div class="ouv">${esc(ouv)}</div>
          <div class="ouv">${esc(CADENCES[p.time_class] || '')} ${esc(cadence(p.time_control))} · ${new Date(p.end_time * 1000).toLocaleDateString('fr-FR', { dateStyle: 'long' })}</div>
          ${p.url ? `<a class="ouv" href="${esc(p.url)}" target="_blank" rel="noopener">Voir sur chess.com ↗</a>` : ''}
        </div>
        ${carteJoueur('b')}
      </div>
      <div class="zone-plateau">
        <div class="barre-eval" id="barre-eval"><div class="blanc"></div><div class="chiffre" id="eval-chiffre"></div></div>
        <div class="colonne-plateau theme-${theme} plateau-theme-${theme}">
          <div class="bandeau-joueur" id="bandeau-haut"></div>
          <div class="cadre"><div id="plateau"></div></div>
          <div class="bandeau-joueur" id="bandeau-bas"></div>
          <div class="coach coach-plateau" aria-live="polite"></div>
          <div class="commandes">
            <button class="bouton" id="b-debut" title="Début (↑)">⏮</button>
            <button class="bouton" id="b-prec" title="Coup précédent (←)">◀</button>
            <button class="bouton" id="b-suiv" title="Coup suivant (→)">▶</button>
            <button class="bouton" id="b-fin" title="Fin (↓)">⏭</button>
            <button class="bouton" id="b-tourner" title="Retourner l'échiquier (F)">⇅</button>
            <button class="bouton" id="b-fleche" title="Flèche du meilleur coup (A)">➚</button>
          </div>
          <div class="commandes secondaires">
            <button class="bouton petit fantome" id="b-faute-prec" title="Ta faute précédente (P)">◀ faute</button>
            <button class="bouton petit fantome" id="b-faute-suiv" title="Ta faute suivante (N)">faute ▶</button>
            <button class="bouton petit fantome" id="b-analyse-libre" title="Ouvrir l'échiquier d'analyse sur ce coup (moteur en direct, 3 meilleures options)">🔍 Analyser librement</button>
            <a class="bouton petit fantome" href="#/entrainement/erreurs/${encodeURIComponent(this.id)}" title="Retrouver le bon coup sur tes fautes de cette partie">🎯 Rejouer mes erreurs</a>
            <a class="bouton petit fantome" href="/api/partie/${encodeURIComponent(this.id)}/pgn" title="PGN avec catégories et évaluations">⬇ PGN annoté</a>
          </div>
          <p class="aide-variante discret">Astuce : joue un coup sur l'échiquier pour explorer une variante avec le moteur.</p>
        </div>
      </div>
      <aside class="panneau">
        <div class="carte coach coach-panneau" aria-live="polite"></div>
        <div class="carte resume">
          <h3>Résumé de la partie</h3>
          <table class="table-cat">
            <tr class="entete"><td></td><td class="n">${esc((p.blancs || '').slice(0, 8))}</td><td class="n">${esc((p.noirs || '').slice(0, 8))}</td></tr>
            ${CATEGORIES.filter((c) => !c.horsBilan).map((c) => `<tr><td class="c">${iconeCat(c.id)} ${esc(c.nom)}</td>
              <td class="n ${r.comptes.w[c.id] ? '' : 'zero'}">${r.comptes.w[c.id]}</td>
              <td class="n ${r.comptes.b[c.id] ? '' : 'zero'}">${r.comptes.b[c.id]}</td></tr>`).join('')}
            <tr class="elo"><td>Classement estimé de la partie</td><td class="n">${r.elo.w ?? '—'}</td><td class="n">${r.elo.b ?? '—'}</td></tr>
          </table>
          ${this.htmlAvancees()}
        </div>
        <div class="carte graphique"><div id="graph"></div></div>
        <div class="carte detail" id="detail"></div>
        <div class="carte coups" id="coups"></div>
        <div class="discret" style="font-size:11.5px;text-align:center">${esc(this.infoAnalyse?.moteur || '')} · profondeur ${this.infoAnalyse?.profondeur} · MultiPV ${this.infoAnalyse?.multipv}
          · <a href="#" id="reanalyser">analyser plus profond</a></div>
      </aside>
    </div>`;

    this.retourne = v.couleur === 'b';
    this.afficherFleche = true;
    this.plateau = new Echiquier($('#plateau'), { retourne: this.retourne });
    $('#barre-eval').classList.toggle('retourne', this.retourne);
    this.graph = graphique($('#graph'), { series: r.seriesBlancs, coups: r.coups, categories: CATEGORIES, onClic: (i) => this.aller(i) });
    this.rendreCoups();
    $('#b-debut').onclick = () => this.aller(0);
    $('#b-prec').onclick = () => this.aller(this.ply - 1);
    $('#b-suiv').onclick = () => this.aller(this.ply + 1);
    $('#b-fin').onclick = () => this.aller(r.coups.length);
    $('#b-tourner').onclick = () => this.tourner();
    $('#b-fleche').onclick = () => { this.afficherFleche = !this.afficherFleche; this.aller(this.ply, false); };
    $('#b-analyse-libre').onclick = () => { location.hash = `#/analyse/partie/${encodeURIComponent(this.id)}/${this.ply}`; };
    $('#b-faute-prec').onclick = () => this.allerFaute(-1);
    $('#b-faute-suiv').onclick = () => this.allerFaute(1);
    this.plateau.interactif((sq) => this.legaux(sq), (mv) => this.jouerVariante(mv));
    $('#plateau').classList.add('jouable');
    $('#reanalyser').onclick = async (e) => {
      e.preventDefault();
      const prof = Math.min(24, (this.infoAnalyse?.profondeur || 20) + 2);
      await api('/api/analyser/' + encodeURIComponent(this.id), { method: 'POST', body: { profondeur: prof } });
      toast('Nouvelle analyse', `Profondeur ${prof} en cours…`);
    };
    this.aller(0, false);
  }

  htmlAvancees() {
    const a = this.r.avancees;
    if (!a) return '';
    const f = (x) => (x == null ? '—' : nf1.format(x));
    const t = (x) => (x == null ? '—' : `${nf1.format(x)} s`);
    return `<details class="avancees-bloc"><summary>Statistiques avancées</summary>
      <table class="table-cat avancees">
        <tr><td class="c">Ouverture</td><td class="n">${f(a.w.phases.ouverture)}</td><td class="n">${f(a.b.phases.ouverture)}</td></tr>
        <tr><td class="c">Milieu de partie</td><td class="n">${f(a.w.phases.milieu)}</td><td class="n">${f(a.b.phases.milieu)}</td></tr>
        <tr><td class="c">Finale</td><td class="n">${f(a.w.phases.finale)}</td><td class="n">${f(a.b.phases.finale)}</td></tr>
        <tr><td class="c">Temps moyen par coup</td><td class="n">${t(a.w.temps.moyen)}</td><td class="n">${t(a.b.temps.moyen)}</td></tr>
        <tr><td class="c">Fautes en zeitnot</td><td class="n">${a.w.temps.fautesZeitnot}/${a.w.temps.fautes}</td><td class="n">${a.b.temps.fautesZeitnot}/${a.b.temps.fautes}</td></tr>
      </table></details>`;
  }

  /** Va à la faute suivante / précédente du joueur (imprécision, erreur, manqué, gaffe). */
  allerFaute(sens) {
    const FAUTES = ['imprecision', 'erreur', 'gaffe', 'manque'];
    const c = this.v.couleur;
    const plies = this.r.coups.map((m, i) => (m.couleur === c && FAUTES.includes(m.categorie) ? i + 1 : null)).filter(Boolean);
    const cible = sens > 0 ? plies.find((p) => p > this.ply) : [...plies].reverse().find((p) => p < this.ply);
    if (cible) this.aller(cible);
    else toast(sens > 0 ? 'Plus de faute après ce coup' : 'Pas de faute avant ce coup', '', { duree: 2500 });
  }

  // ----- Variantes : jouer des coups sur l'échiquier et voir l'avis du moteur -----
  fenCourante() { return this.variante ? this.variante.coups.at(-1)?.fen || this.r.fens[this.variante.base] : this.r.fens[this.ply]; }

  legaux(sq) {
    try { return new Chess(this.fenCourante()).moves({ square: sq, verbose: true }); } catch { return []; }
  }

  jouerVariante(mv) {
    const c = new Chess(this.fenCourante());
    let m;
    try { m = c.move(mv); } catch { return; }
    // le coup joué est-il celui de la partie ? On avance simplement dans la partie.
    const suivant = this.r.coups[this.ply];
    if (!this.variante && suivant && suivant.uci === m.from + m.to + (m.promotion || '')) { this.aller(this.ply + 1); return; }
    if (!this.variante) this.variante = { base: this.ply, coups: [] };
    if (this.variante.suite) { this.variante.suite = false; clearTimeout(this.minuterieSuite); } // on explore à partir de la suite montrée
    this.variante.coups.push({ san: m.san, fen: c.fen(), de: m.from, vers: m.to });
    this.afficherVariante();
  }

  quitterVariante() {
    if (!this.variante) return;
    const base = this.variante.retour ?? this.variante.base;
    this.variante = null;
    clearTimeout(this.minuterieSuite);
    this.aller(base, false);
  }

  async afficherVariante() {
    const v = this.variante;
    const dernier = v.coups.at(-1);
    const fen = this.fenCourante();
    this.plateau.position(fen);
    this.plateau.surbrillance(dernier?.de, dernier?.vers);
    this.plateau.marquer();
    this.plateau.fleches([]);
    const txt = v.coups.map((x, k) => {
      const ply = v.base + k;
      const num = ply % 2 === 0 ? `${Math.floor(ply / 2) + 1}. ` : (k === 0 ? `${Math.floor(ply / 2) + 1}… ` : '');
      return num + sanFr(x.san);
    }).join(' ');
    $('#detail').innerHTML = `<div class="titre">Variante <span class="eval" id="eval-var">…</span></div>
      <div class="texte"><b>${esc(txt)}</b></div><div class="lignes-moteur" id="lignes-var"><span class="discret">Le moteur réfléchit…</span></div>
      <div class="ligne-actions" style="margin-top:8px"><button class="bouton petit" id="b-annuler-var">↶ Annuler le coup</button>
      <button class="bouton petit principal" id="b-quitter-var">Revenir à la partie (Échap)</button></div>`;
    $('#b-quitter-var').onclick = () => this.quitterVariante();
    $('#b-annuler-var').onclick = () => { v.coups.pop(); if (!v.coups.length) this.quitterVariante(); else this.afficherVariante(); };
    const jeton = (this.jetonVar = Symbol());
    let e;
    try { e = await api('/api/evaluer', { method: 'POST', body: { fen, profondeur: 18, multipv: 3 } }); } catch { return; }
    if (this.jetonVar !== jeton || !this.variante) return;
    const traitBlanc = fen.split(' ')[1] === 'w';
    const enBlanc = (l) => (l.mate !== undefined ? { mate: traitBlanc ? l.mate : -l.mate } : { cp: traitBlanc ? l.cp : -l.cp });
    if (e.fin) { $('#eval-var').textContent = e.fin === 'mat' ? 'Mat' : 'Nulle'; $('#lignes-var').innerHTML = ''; return; }
    const lignes = e.lines.map((l) => {
      const c = new Chess(fen);
      const sans = [];
      for (const u of l.pv.slice(0, 7)) { try { sans.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; } }
      return { ev: enBlanc(l), sans, uci: l.pv[0] };
    });
    $('#eval-var').textContent = formatEval(lignes[0].ev);
    $('#lignes-var').innerHTML = lignes.map((l) => `<div class="ligne-moteur"><span class="eval-mini">${formatEval(l.ev)}</span> ${esc(l.sans.map(sanFr).join(' '))}</div>`).join('');
    this.plateau.fleches(lignes.slice(0, 2).map((l, k) => ({ de: l.uci.slice(0, 2), vers: l.uci.slice(2, 4), couleur: k ? '#4f8fd6' : '#81b64c', opacite: k ? 0.55 : 0.9 })));
    // barre d'évaluation
    const ev = lignes[0].ev;
    const cp = ev.mate !== undefined ? (ev.mate > 0 ? 1000 : -1000) : Math.max(-1000, Math.min(1000, ev.cp));
    $('#barre-eval .blanc').style.height = `${50 + 50 * (2 / (1 + Math.exp(-0.00368 * cp)) - 1)}%`;
  }

  rendreCoups() {
    const r = this.r;
    let html = '<table>';
    for (let i = 0; i < r.coups.length; i += 2) {
      html += `<tr><td class="num">${Math.floor(i / 2) + 1}.</td><td>${this.htmlCoup(i)}</td><td>${r.coups[i + 1] ? this.htmlCoup(i + 1) : ''}</td></tr>`;
    }
    $('#coups').innerHTML = html + '</table>';
    $('#coups').onclick = (e) => { const c = e.target.closest('.coup'); if (c) this.aller(+c.dataset.ply); };
  }

  htmlCoup(i) {
    const m = this.r.coups[i];
    const c = CAT[m.categorie];
    const mauvais = ['imprecision', 'erreur', 'gaffe', 'manque'].includes(m.categorie);
    const meilleurSan = mauvais && m.meilleur ? this.sanDe(i, m.meilleur) : null;
    const meta = m.categorie === 'theorique' ? c.nom
      : `${c.nom}${m.perte >= 0.05 ? ' · −' + nf1.format(m.perte) : ''}${meilleurSan ? ` · <span class="mieux">mieux : ${esc(sanFr(meilleurSan))}</span>` : ''}`;
    return `<span class="coup" data-ply="${i + 1}"><span class="san">${iconeCat(m.categorie)}${esc(sanFr(m.san))}</span><span class="meta">${meta}</span></span>`;
  }

  fenAvant(i) { return i === 0 ? this.r.fens[0] : this.r.fens[i]; }

  sanDe(i, uci, pv) {
    try {
      const c = new Chess(this.fenAvant(i));
      const coups = pv || [uci];
      const sans = [];
      for (const u of coups) {
        const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
        sans.push(m.san);
      }
      return pv ? sans : sans[0];
    } catch { return pv ? [] : uci; }
  }

  tourner() {
    this.retourne = !this.retourne;
    this.plateau.orienter(this.retourne);
    $('#barre-eval').classList.toggle('retourne', this.retourne);
    this.bandeaux();
  }

  horloge(couleur) {
    let h = null;
    for (let i = 0; i < this.ply; i++) if (this.r.coups[i].couleur === couleur && this.r.coups[i].horloge) h = this.r.coups[i].horloge;
    if (!h) return '';
    return h.replace(/^0:/, '').replace(/^0(\d:)/, '$1').replace(/\.\d+$/, '');
  }

  bandeaux() {
    const p = this.partie;
    const b = (c) => `<span class="pion ${c}"></span>${esc(c === 'w' ? p.blancs : p.noirs)} <span class="elo">${(c === 'w' ? p.elo_blancs : p.elo_noirs) ?? ''}</span>
      ${this.horloge(c) ? `<span class="horloge">${this.horloge(c)}</span>` : ''}`;
    $('#bandeau-haut').innerHTML = b(this.retourne ? 'w' : 'b');
    $('#bandeau-bas').innerHTML = b(this.retourne ? 'b' : 'w');
  }

  aller(ply, animer = true) {
    const r = this.r;
    ply = Math.max(0, Math.min(r.coups.length, ply));
    const saut = Math.abs(ply - this.ply) > 1 || !!this.variante;
    this.variante = null;
    this.plateau.deselectionner();
    this.ply = ply;
    this.plateau.position(r.fens[ply], { animer: animer && !saut });
    const m = r.coups[ply - 1];
    const fl = [];
    if (m) {
      this.plateau.surbrillance(m.uci.slice(0, 2), m.uci.slice(2, 4));
      const c = CAT[m.categorie];
      this.plateau.marquer(m.uci.slice(2, 4), c.symbole, c.couleur);
      if (this.afficherFleche && m.meilleur && m.meilleur !== m.uci && m.categorie !== 'theorique' && m.categorie !== 'meilleur') {
        fl.push({ de: m.meilleur.slice(0, 2), vers: m.meilleur.slice(2, 4), couleur: '#81b64c', opacite: 0.9 });
      }
    } else { this.plateau.surbrillance(); this.plateau.marquer(); }
    const suivant = r.coups[ply];
    if (this.afficherFleche && suivant?.meilleur && !fl.length) {
      fl.push({ de: suivant.meilleur.slice(0, 2), vers: suivant.meilleur.slice(2, 4), couleur: '#4f8fd6', opacite: 0.75 });
    }
    this.plateau.fleches(fl);
    // barre d'évaluation
    const w = r.seriesBlancs[ply];
    $('#barre-eval .blanc').style.height = `${w}%`;
    const ev = r.evalBlancs[ply];
    const chiffre = $('#eval-chiffre');
    chiffre.textContent = ev.mate !== undefined ? formatEval(ev).replace(/[+−]/, '')
      : (Math.abs(ev.cp) >= 1000 ? Math.round(Math.abs(ev.cp) / 100) : (Math.abs(ev.cp) / 100).toFixed(1).replace('.', ','));
    const blancMieux = w >= 50;
    chiffre.style.bottom = blancMieux ? '4px' : ''; chiffre.style.top = blancMieux ? '' : '4px';
    chiffre.style.color = blancMieux ? '#23201b' : '#f3ead6';
    this.graph.curseur(ply);
    this.bandeaux();
    this.detail(ply);
    document.querySelectorAll('#coups .coup.actif').forEach((e) => e.classList.remove('actif'));
    const actif = document.querySelector(`#coups .coup[data-ply="${ply}"]`);
    if (actif) {
      actif.classList.add('actif');
      // défilement de la seule liste des coups (jamais de la page)
      const boite = $('#coups');
      const rb = boite.getBoundingClientRect(), ra = actif.getBoundingClientRect();
      if (ra.top < rb.top + 8) boite.scrollTop += ra.top - rb.top - 8;
      else if (ra.bottom > rb.bottom - 8) boite.scrollTop += ra.bottom - rb.bottom + 8;
    }
  }

  detail(ply) {
    const r = this.r;
    const el = $('#detail');
    if (!ply) {
      this.meilleurCoup = null;
      this.afficherCoach(null, null, 0);
      const best = r.coups[0]?.meilleur ? sanFr(this.sanDe(0, r.coups[0].meilleur)) : '';
      el.innerHTML = `<div class="titre">Position de départ <span class="eval">${formatEval(r.evalBlancs[0])}</span></div>
        <div class="texte">Utilise ← et → pour parcourir la partie.${best ? ` Coup moteur : <b>${esc(best)}</b>.` : ''}</div>`;
      return;
    }
    const m = r.coups[ply - 1];
    const c = CAT[m.categorie];
    const san = sanFr(m.san);
    const phrase = {
      brillant: `${san} est brillant`, tresbon: `${san} est excellent !`, meilleur: `${san} est le meilleur coup`,
      force: `${san} est forcé (seul coup légal)`,
      excellent: `${san} est très bien`, bon: `${san} est un bon coup`, theorique: `${san} est un coup théorique`,
      imprecision: `${san} est une imprécision`, erreur: `${san} est une erreur`, manque: `${san} : occasion manquée`, gaffe: `${san} est une gaffe`,
    }[m.categorie];
    let texte = '';
    if (m.categorie !== 'theorique' && !m.force) texte += `Perte : <b>${nf1.format(m.perte)}</b> point${m.perte >= 2 ? 's' : ''} de gain attendu (${nf1.format(m.winAvant)} % → ${nf1.format(m.winApres)} %).`;
    // le coach : une phrase claire sur mes coups, et le meilleur coup expliqué par sa suite
    const joueurs = [this.partie.blancs, this.partie.noirs].map((x) => (x || '').toLowerCase());
    const aMoi = m.couleur === this.v.couleur || !joueurs.includes((etat.pseudo || '').toLowerCase());
    let co = null;
    if (aMoi) { try { co = commenter(m, r.fens[ply - 1], { ouverture: r.ouverture?.nom || '' }); } catch (e) { console.warn('coach', e); } }
    const mc = co?.mieux || null;
    this.meilleurCoup = mc;
    this.afficherCoach(co, m, ply);
    if (mc) {
      // (le coach montre déjà le meilleur coup et sa suite)
    } else if (m.meilleur && m.meilleur !== m.uci && m.categorie !== 'theorique') {
      const pv = this.sanDe(ply - 1, null, m.meilleurPv).slice(0, 6);
      texte += m.categorie === 'meilleur'
        ? ` Équivalent au choix du moteur, <b>${esc(sanFr(pv[0] || ''))}</b>.<div class="ligne-pv">${esc(pv.map(sanFr).join(' '))}</div>`
        : ` Le meilleur était <b>${esc(sanFr(pv[0] || ''))}</b>.<div class="ligne-pv">${esc(pv.map(sanFr).join(' '))}</div>`;
    } else if (m.categorie === 'theorique' && r.ouverture) {
      texte += `Ouverture : ${esc(r.ouverture.nom)}.`;
    }
    // coups de l'adversaire : l'ancienne explication (le coach parle de tes coups)
    let explication = '';
    if (!co) { try { explication = expliquer(m, r.fens[ply - 1], r.fens[ply]); } catch {} }
    const temps = m.tempsCoup != null ? `<span class="temps-coup" title="Temps passé sur ce coup">⏱ ${nf1.format(m.tempsCoup)} s</span>` : '';
    el.innerHTML = `<div class="titre">${iconeCat(m.categorie)}<span style="color:${c.couleur}">${esc(phrase)}</span>${temps}<span class="eval">${formatEval(m.evalApres)}</span></div>
      ${explication ? `<div class="explication">${esc(explication)}</div>` : ''}
      <div class="texte">${texte}</div>`;
  }

  /**
   * Le coach, visible tout de suite : en haut du panneau à côté de l'échiquier (PC),
   * juste sous l'échiquier (téléphone, fenêtre étroite). Même contenu aux deux endroits.
   */
  afficherCoach(co, m, ply) {
    const zones = document.querySelectorAll('.coach');
    if (!co) {
      taireVoix();
      // coup de l'adversaire (ou début de partie) : une ligne courte
      const html = m ? `<div class="coach-ligne ton-neutre">${iconeCat(m.categorie)}<span><b>Coup de l’adversaire : ${esc(sanFr(m.san))}</b> (${esc(CAT[m.categorie].nom.toLowerCase())}).${['erreur', 'gaffe', 'manque'].includes(m.categorie) ? ' À toi d’en profiter : regarde le coup suivant.' : ''}</span></div>` : '';
      zones.forEach((z) => { z.innerHTML = html; });
      return;
    }
    const mc = co.mieux;
    // la voix du coach : quand un meilleur coup existait, elle dit le commentaire et ce que ce coup permettait
    if (co.interessant) direVoix(co.oral || [co.titre, co.pourquoi, mc?.phrase].filter(Boolean).join(' '));
    else taireVoix(); // coup sans histoire : pas de commentaire oral
    const html = `<div class="coach-ligne ton-${co.ton}">${iconeCat(m.categorie)}<span><b>${esc(co.titre)}</b>${co.pourquoi ? ` ${esc(co.pourquoi)}` : ''}</span></div>
      ${mc ? `<div class="coach-mieux">
        <div class="coach-mieux-texte">💡 ${esc(mc.phrase)} <span class="mc-evals" title="Évaluation avec le meilleur coup, puis après ton coup"><span class="mc-ev bon">${esc(mc.evMeilleur)}</span> / <span class="mc-ev">${esc(mc.evJoue)}</span></span></div>
        <div class="coach-suite">
          <span class="mc-ligne">${mc.ligne.map((x, k) => `${k === 0 || x.num.endsWith('.') ? `<span class="mc-num">${esc(x.num)}</span>` : ''}<button class="mc-c" data-k="${k}">${esc(x.san)}</button>`).join(' ')}</span>
          <span class="coach-boutons"><button class="bouton petit principal b-voir-suite">▶ Voir la suite</button>
          <button class="bouton petit fantome b-retour-coup" hidden>↺ Revenir</button></span>
        </div></div>` : ''}`;
    zones.forEach((z) => {
      z.innerHTML = html;
      z.querySelector('.b-voir-suite')?.addEventListener('click', () => this.voirSuite());
      z.querySelector('.b-retour-coup')?.addEventListener('click', () => this.quitterVariante());
      z.querySelectorAll('.mc-c').forEach((b) => { b.onclick = () => this.montrerSuite(+b.dataset.k); });
    });
  }

  // ----- « Voir la suite » : la ligne du meilleur coup jouée sur l'échiquier, puis retour à la partie -----
  /** Affiche la position après le k-ième coup de la meilleure suite (sans quitter le panneau du coup). */
  montrerSuite(k) {
    const mc = this.meilleurCoup;
    if (!mc) return;
    const ply = this.ply;
    clearTimeout(this.minuterieSuite);
    this.variante = { base: ply - 1, retour: ply, suite: true, coups: mc.ligne.slice(0, k + 1).map((x) => ({ san: x.san, fen: x.fen, de: x.de, vers: x.vers })) };
    const x = mc.ligne[k];
    this.plateau.deselectionner();
    this.plateau.position(x.fen, { animer: true });
    this.plateau.surbrillance(x.de, x.vers);
    this.plateau.marquer();
    this.plateau.fleches([]);
    document.querySelectorAll('.coach .mc-c').forEach((b) => { b.classList.toggle('actif', +b.dataset.k === k); b.classList.toggle('joue', +b.dataset.k < k); });
    document.querySelectorAll('.coach .b-retour-coup').forEach((b) => { b.hidden = false; });
  }

  voirSuite() {
    const mc = this.meilleurCoup;
    if (!mc) return;
    const ply = this.ply;
    const jeton = (this.jetonSuite = Symbol());
    // on part de la position d'avant mon coup
    this.variante = { base: ply - 1, retour: ply, suite: true, coups: [] };
    this.plateau.position(mc.fenDepart, { animer: false });
    this.plateau.surbrillance(); this.plateau.marquer(); this.plateau.fleches([]);
    document.querySelectorAll('.coach .mc-c').forEach((b) => b.classList.remove('actif', 'joue'));
    document.querySelectorAll('.coach .b-retour-coup').forEach((b) => { b.hidden = false; });
    document.querySelectorAll('.coach .b-voir-suite').forEach((b) => { b.textContent = '↻ Revoir'; });
    // téléphone (ou fenêtre étroite) : l'échiquier est au-dessus du panneau, on le ramène à l'écran
    const cadre = $('#plateau').getBoundingClientRect();
    if (cadre.top < 0 || cadre.bottom > innerHeight) {
      const haut = document.querySelector('.barre')?.getBoundingClientRect().height || 0;
      window.scrollTo({ top: Math.max(0, scrollY + cadre.top - haut - 40), behavior: 'smooth' });
    }
    let k = 0;
    const pas = () => {
      if (this.jetonSuite !== jeton || !this.variante?.suite || this.ply !== ply) return;
      this.montrerSuite(k);
      if (++k < mc.ligne.length) this.minuterieSuite = setTimeout(pas, 1100);
    };
    this.minuterieSuite = setTimeout(pas, 450);
  }

  clavier(e) {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    const k = e.key;
    if (this.variante?.suite) {
      // dans la suite du meilleur coup : ← → avancent / reculent dans la suite, Échap revient à la partie
      const n = this.variante.coups.length, total = this.meilleurCoup?.ligne.length || 0;
      if (k === 'ArrowRight' && n < total) { this.montrerSuite(n); e.preventDefault(); return; }
      if (k === 'ArrowLeft' && n > 1) { this.montrerSuite(n - 2); e.preventDefault(); return; }
      if (['Escape', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k)) { this.quitterVariante(); e.preventDefault(); return; }
    }
    if (this.variante) {
      if (k === 'Escape' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') { this.quitterVariante(); e.preventDefault(); return; }
      if (k === 'ArrowLeft') { this.variante.coups.pop(); if (!this.variante.coups.length) this.quitterVariante(); else this.afficherVariante(); e.preventDefault(); return; }
    }
    if (k === 'p' || k === 'P') this.allerFaute(-1);
    else if (k === 'n' || k === 'N') this.allerFaute(1);
    else if (k === 'ArrowLeft') this.aller(this.ply - 1);
    else if (k === 'ArrowRight') this.aller(this.ply + 1);
    else if (k === 'ArrowUp' || k === 'Home') this.aller(0);
    else if (k === 'ArrowDown' || k === 'End') this.aller(this.r.coups.length);
    else if (k === 'f' || k === 'F') this.tourner();
    else if (k === 'a' || k === 'A') { this.afficherFleche = !this.afficherFleche; this.aller(this.ply, false); }
    else return;
    e.preventDefault();
  }
}

document.addEventListener('keydown', (e) => { if (vueCourante === 'partie' && vuePartie?.r) vuePartie.clavier(e); });

// ---------- Routage ----------
async function route() {
  taireVoix(); // on change d'écran : la voix du coach s'arrête
  const h = location.hash;
  const m = h.match(/^#\/partie\/([\w-]+)/);
  const mc = h.match(/^#\/chesscom\/(\d+)/);
  window.scrollTo(0, 0);
  if (mc) {
    // lien venant de l'extension (bouton sur chess.com ou notification) : numéro de partie chess.com
    vueCourante = 'attente';
    const trouver = () => etat.parties.find((p) => p.url && p.url.endsWith('/' + mc[1]));
    $('#vue').innerHTML = '<div class="chargement discret">Recherche de la partie…</div>';
    for (let essai = 0; essai < 4 && !trouver(); essai++) {
      if (essai) await new Promise((r) => setTimeout(r, 4000));
      try { await api('/api/synchro', { method: 'POST' }); } catch {}
      await chargerParties();
    }
    const p = trouver();
    if (p) { location.replace('#/partie/' + p.id); return; }
    $('#vue').innerHTML = `<div class="chargement"><h2>Partie introuvable pour l'instant</h2>
      <p class="discret">Elle n'est peut-être pas encore terminée, ou chess.com ne l'a pas encore publiée (cela prend parfois quelques minutes).
      L'entraîneur n'analyse que les parties terminées.</p>
      <button class="bouton principal" onclick="location.reload()">Réessayer</button></div>`;
    return;
  }
  document.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('actif',
    (a.dataset.vue === 'parties' && (h === '' || h === '#/' || h.startsWith('#/partie'))) || (a.dataset.vue && h.startsWith('#/' + a.dataset.vue))));
  const ctx = { api, esc, nf1, etat, pointDeVue, CADENCES, nomOuverture, toast, CAT, CATEGORIES, iconeCat, Echiquier, Chess, formatEval, sanFr, cadence, PIECES };
  if (h.startsWith('#/statistiques')) { vuePartie = null; vueCourante = 'statistiques'; await vueStatistiques($('#vue'), ctx); return; }
  fermerAnalyse();
  const ma = h.match(/^#\/analyse(?:\/(.*))?/);
  if (ma) { vuePartie = null; vueCourante = 'analyse'; await vueAnalyse($('#vue'), ctx, ma[1] || ''); return; }
  const mp = h.match(/^#\/problemes(?:\/(.*))?/);
  if (mp) { vuePartie = null; vueCourante = 'problemes'; await vueProblemes($('#vue'), ctx, mp[1] || ''); return; }
  const me = h.match(/^#\/entrainement(?:\/(.*))?/);
  if (me) { vuePartie = null; vueCourante = 'entrainement'; await routeEntrainement($('#vue'), ctx, me[1] || ''); return; }
  if (m) {
    vueCourante = 'partie';
    vuePartie = new VuePartie(m[1]);
    $('#vue').innerHTML = '<div class="chargement discret">Chargement…</div>';
    try { await vuePartie.charger(); } catch (e) { $('#vue').innerHTML = `<div class="chargement">${esc(e.message)}</div>`; }
  } else {
    vuePartie = null;
    rendreListe();
  }
}
window.addEventListener('hashchange', route);

// ---------- Import PGN ----------
$('#btn-importer').onclick = () => { $('#pgn-texte').value = ''; $('#dlg-importer').showModal(); };
$('#pgn-fichier').onchange = async (e) => { const f = e.target.files[0]; if (f) $('#pgn-texte').value = await f.text(); };
$('#dlg-importer').addEventListener('close', async () => {
  if ($('#dlg-importer').returnValue !== 'ok') return;
  const pgn = $('#pgn-texte').value.trim();
  if (!pgn) return;
  try {
    const { id } = await api('/api/importer', { method: 'POST', body: { pgn } });
    await chargerParties();
    location.hash = '#/partie/' + id;
  } catch (e) { toast('PGN refusé', e.message, { classe: '' }); }
});
document.addEventListener('paste', (e) => {
  // coller un PGN n'importe où sur la liste ouvre directement l'analyse
  if (['analyse'].includes(vueCourante) || ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  // une capture d'écran d'échiquier collée n'importe où : on ouvre l'analyse et on la lit
  const img = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
  if (img) { e.preventDefault(); window.__captureEnAttente = img.getAsFile(); location.hash = '#/analyse'; return; }
  if (vueCourante !== 'liste') return;
  const t = e.clipboardData.getData('text');
  if (/\d\.\s*[a-hNBRQKO]/.test(t)) { $('#pgn-texte').value = t; $('#dlg-importer').showModal(); }
});

// ---------- Paramètres ----------
async function chargerParams() {
  const j = await api('/api/parametres');
  etat.params = j.params; etat.coeurs = j.coeurs; etat.calib = j.calib;
}
$('#btn-params').onclick = async () => {
  await chargerParams();
  const f = $('#form-params');
  for (const [k, v] of Object.entries(etat.params)) {
    const el = f.elements[k];
    if (!el) continue;
    if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
  }
  f.elements.threads.max = etat.coeurs;
  // sons et voix : réglés pour cet appareil (pas envoyés au serveur)
  f.elements.sons.checked = reglagesSon.sons; f.elements.voix.checked = reglagesSon.voix;
  // liste des voix françaises de l'appareil, les plus naturelles en premier
  const remplirVoix = () => {
    const liste = voixDisponibles();
    const actuelle = nomVoixActuelle();
    f.elements.voixNom.innerHTML = liste.length
      ? liste.map((v) => `<option value="${esc(v.name)}" ${v.name === actuelle ? 'selected' : ''}>${voixNaturelle(v) ? '★ ' : ''}${esc(v.name)}</option>`).join('')
      : '<option value="">Aucune voix française trouvée</option>';
    const bonne = liste.some(voixNaturelle);
    $('#aide-voix').textContent = bonne ? 'Les voix marquées ★ sont les plus naturelles.'
      : (window.serveurLocal
        ? 'Pour une voix beaucoup plus naturelle : Réglages de l’iPhone › Accessibilité › Contenu énoncé › Voix › Français › télécharge « Amélie » ou « Thomas » en version Améliorée ou Premium, puis rouvre l’app.'
        : 'Pour une voix beaucoup plus naturelle, ouvre l’app dans Microsoft Edge (voix « Denise » ou « Henri », Naturelles) ou Google Chrome (voix « Google français »).');
  };
  remplirVoix();
  window.speechSynthesis?.addEventListener?.('voiceschanged', remplirVoix, { once: true });
  $('#essai-voix').onclick = () => {
    choisirVoixParNom(f.elements.voixNom.value);
    direVoix('Cxd4 est une fourchette de cavalier : ta dame en f3 et ton fou en c2 sont attaqués en même temps. Il fallait jouer exd5.', { forcer: true });
  };
  const maj = () => { $('#val-prof').textContent = f.elements.profondeur.value; $('#val-threads').textContent = f.elements.threads.value; };
  f.elements.profondeur.oninput = maj; f.elements.threads.oninput = maj; maj();
  const c = etat.calib;
  $('#info-moteur').textContent = c?.calibreLe
    ? `Calibration du ${new Date(c.calibreLe).toLocaleDateString('fr-FR')} sur ${c.parties} parties chess.com : écart moyen ${nf1.format(c.ecartMoyen)} pt.`
    : 'Calibration par défaut (lance « npm run calibrer » pour l’ajuster sur tes parties).';
  $('#dlg-params').showModal();
};
// Valider avec la touche Entrée / « OK » du clavier = Enregistrer (et pas Annuler)
$('#form-params').addEventListener('submit', (e) => {
  if (!e.submitter || e.submitter.value !== 'annuler') { e.preventDefault(); $('#dlg-params').close('ok'); }
});
$('#dlg-params').addEventListener('close', async () => {
  if ($('#dlg-params').returnValue !== 'ok') return;
  const f = $('#form-params');
  const body = Object.fromEntries(['pseudo', 'theme', 'profondeur', 'multipv', 'threads', 'intervalleSynchro', 'contact'].map((k) => [k, f.elements[k].value]));
  body.analyseAuto = f.elements.analyseAuto.checked;
  reglagesSon.sons = f.elements.sons.checked; reglagesSon.voix = f.elements.voix.checked;
  if (f.elements.voixNom.value) choisirVoixParNom(f.elements.voixNom.value);
  if (reglagesSon.sons) jouerSon('coup'); // petit essai du son
  const { params } = await api('/api/parametres', { method: 'POST', body });
  etat.params = params;
  await chargerParties();
  route();
  toast('Paramètres enregistrés', '');
});

// ---------- Thème clair / sombre ----------
// nouvelle interface : beige clair par défaut (clé « theme-v2 » : l'ancien réglage sombre par défaut n'est pas repris)
function appliquerTheme(t) { document.documentElement.dataset.theme = t; try { localStorage.setItem('theme-v2', t); } catch {} }
try { appliquerTheme(localStorage.getItem('theme-v2') || 'clair'); } catch { appliquerTheme('clair'); }
$('#btn-theme').onclick = () => appliquerTheme(document.documentElement.dataset.theme === 'sombre' ? 'clair' : 'sombre');

// Liens de téléchargement (PGN annoté) : sur l'iPhone, le fichier est produit dans le téléphone.
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href^="/api/"]');
  if (!a || !window.serveurLocal) return;
  e.preventDefault();
  window.serveurLocal.telecharger(a.getAttribute('href')).catch((err) => toast('Téléchargement impossible', err.message));
});

// ---------- Démarrage ----------
await Promise.all([chargerParams(), chargerParties()]);
ecouter();
route();
// premier lancement (app iPhone) : il faut ton pseudo chess.com pour récupérer tes parties
if (!etat.params?.pseudo) {
  $('#btn-params').click();
  toast('Bienvenue !', 'Entre ton pseudo chess.com : tes parties arriveront toutes seules.', { duree: 12000 });
}
