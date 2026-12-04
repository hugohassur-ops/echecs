// « Serveur » de l'app iPhone : il tourne dans le téléphone et répond aux mêmes requêtes que le serveur
// du PC (serveur/index.js), avec Stockfish en WebAssembly, les données dans IndexedDB et la synchro
// directe avec l'API publique de chess.com. L'interface (les mêmes fichiers que sur le PC) ne voit
// aucune différence : app.js passe simplement par window.serveurLocal au lieu de fetch / EventSource.
import { Chess } from 'chess.js';
import { Synchro } from '../coeur/synchro.js';
import { definirLivre, analyserEtStocker, construireRapport as rapportCoeur, decouperPgn, cleFen, ouvertureDe } from '../coeur/analyse-coeur.js';
import { definirSource, familles as famillesOuv, arbre as arbreOuv, familleDeLien, ouverturesDePartie } from '../coeur/ouvertures-coeur.js';
import { creerApprofondisseur, compacter } from '../coeur/approfondissement-coeur.js';
import { pgnAnnote, nomFichierPgn } from '../coeur/pgn-annote.js';
import { ouvrirStockage } from './stockage.js';
import { ouvrirBase } from './base.js';
import { MoteurWasm, PoolWasm } from './moteur-wasm.js';
import { initialiserProblemes } from './problemes-local.js';

const DONNEES = new URL('../donnees/', import.meta.url);
const charger = async (f) => { const r = await fetch(new URL(f, DONNEES)); if (!r.ok) throw new Error(`Fichier manquant : ${f}`); return r.json(); };

// Réglages du téléphone : analyse un peu moins profonde que sur le PC (20) pour ménager la batterie.
const PARAMS_DEFAUT = { pseudo: '', profondeur: 18, multipv: 2, threads: 2, analyseAuto: true, intervalleSynchro: 60, theme: 'vert', contact: '' };
const NULLES = ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'];

class Erreur extends Error { constructor(code, message) { super(message); this.code = code; } }

/** Imite EventSource (addEventListener / onerror / close) pour les flux du serveur local. */
class FluxLocal {
  constructor(surFermeture) { this.ecouteurs = {}; this.readyState = 1; this.surFermeture = surFermeture; this.onerror = null; }
  addEventListener(type, f) { (this.ecouteurs[type] ||= []).push(f); }
  removeEventListener(type, f) { this.ecouteurs[type] = (this.ecouteurs[type] || []).filter((x) => x !== f); }
  emettre(type, donnees) {
    if (this.readyState === 2) return;
    const ev = { type, data: JSON.stringify(donnees) };
    for (const f of this.ecouteurs[type] || []) { try { f(ev); } catch (e) { console.error(e); } }
  }
  close() { if (this.readyState === 2) return; this.readyState = 2; this.surFermeture?.(); }
}

export async function demarrerServeurLocal() {
  const stockage = await ouvrirStockage();
  const db = await ouvrirBase(stockage);
  const [livre, calibFichier] = await Promise.all([charger('livre.json'), charger('calibration.json')]);
  definirLivre(livre);
  let calib = calibFichier;
  let params = { ...PARAMS_DEFAUT, ...db.lire('parametres', {}) };
  const construireRapport = (donnees) => rapportCoeur(donnees, calib);

  // ---------- événements (équivalent de /api/evenements) ----------
  const clients = new Set();
  const diffuser = (type, d) => { for (const c of clients) c.emettre(type, d); };

  // ---------- moteurs ----------
  let pool = new PoolWasm({ instances: params.threads });
  let moteurEval = null, moteurDirect = null, sessionDirect = null;
  setInterval(() => {
    pool.liberer(60000);
    if (moteurEval && Date.now() - (moteurEval.dernierUsage || 0) > 60000) { moteurEval.arreter(); moteurEval = null; }
    if (moteurDirect && !sessionDirect && Date.now() - (moteurDirect.dernierUsage || 0) > 120000) { moteurDirect.arreter(); moteurDirect = null; }
  }, 20000);

  async function evaluer(fen, profondeur = 16, multipv = 3) {
    const cle = cleFen(fen);
    const enCache = db.eval(cle, profondeur, multipv);
    if (enCache) return enCache;
    if (!moteurEval || moteurEval.mort) moteurEval = await new MoteurWasm({ hash: 16 }).demarrer();
    moteurEval.dernierUsage = Date.now();
    const r = await moteurEval.analyser(fen, { depth: profondeur, multipv });
    const p = { lines: r.lines.slice(0, multipv).map((l) => ({ ...l, pv: l.pv.slice(0, 10) })), depth: r.depth };
    db.majEval(cle, profondeur, multipv, p);
    return p;
  }

  // ---------- résumés (précision) pour la liste ----------
  const resumes = new Map();
  function resume(id) {
    if (resumes.has(id)) return resumes.get(id);
    const a = db.analyse(id);
    if (!a) return null;
    const r = construireRapport(a.donnees);
    const s = { precision: r.precision, elo: r.elo, comptes: r.comptes, avancees: r.avancees, profondeur: a.profondeur };
    resumes.set(id, s);
    return s;
  }
  const listeParties = () => db.parties().map((p) => ({ ...p, analyse: p.a_prof ? resume(p.id) : null }));
  const estMoi = (p) => [p.blancs, p.noirs].some((u) => u?.toLowerCase() === params.pseudo.toLowerCase());

  // ---------- file d'analyse ----------
  const file = [];
  let enCours = null;
  function ajouterAnalyse(id, { prio = 0, profondeur = params.profondeur } = {}) {
    const deja = db.analyse(id);
    if (deja && deja.profondeur >= profondeur && deja.multipv >= params.multipv) return 'fini';
    if (enCours?.id === id) return 'encours';
    const ex = file.find((t) => t.id === id);
    if (ex) { ex.prio = Math.max(ex.prio, prio); ex.profondeur = Math.max(ex.profondeur, profondeur); }
    else file.push({ id, profondeur, prio, ajout: Date.now() });
    file.sort((a, b) => b.prio - a.prio || a.ajout - b.ajout);
    diffuser('analyse', { id, etat: 'attente' });
    setTimeout(traiterFile, 0);
    return 'attente';
  }
  async function traiterFile() {
    if (enCours || !file.length) return;
    const t = file.shift();
    const partie = db.partie(t.id);
    if (!partie) return traiterFile();
    enCours = { id: t.id, progres: 0 };
    diffuser('analyse', { id: t.id, etat: 'encours', progres: 0 });
    try {
      let dernier = 0;
      const d = await analyserEtStocker(db, pool, partie, {
        profondeur: t.profondeur, multipv: params.multipv,
        onProgres: (p) => {
          enCours.progres = p;
          if (Date.now() - dernier > 300 || p === 1) { dernier = Date.now(); diffuser('analyse', { id: t.id, etat: 'encours', progres: p }); }
        },
      });
      resumes.delete(t.id);
      coupsAdvCache.n = -1;
      diffuser('analyse', { id: t.id, etat: 'fini', resume: resume(t.id), duree: d.duree });
    } catch (e) {
      console.error('Analyse impossible', t.id, e);
      diffuser('analyse', { id: t.id, etat: 'erreur', message: e.message });
    } finally {
      enCours = null;
      setTimeout(traiterFile, 0);
    }
  }

  // ---------- synchro chess.com ----------
  const synchro = new Synchro({ db, params: () => params, navigateur: true });
  synchro.on('nouvelles', (liste, { initial }) => {
    coupsAdvCache.n = -1;
    diffuser('parties', { nouvelles: liste.map((l) => l.id), initial });
    if (!initial && params.analyseAuto) liste.filter(estMoi).forEach((l) => ajouterAnalyse(l.id, { prio: 1 }));
  });
  synchro.on('progres', (p) => diffuser('synchro', { ...synchro.etat, progres: p }));
  synchro.on('etat', (e) => diffuser('synchro', e));
  // pas de requêtes quand l'app est en arrière-plan ; une mise à jour dès qu'on la rouvre
  let minuteurSynchro = null;
  async function tourSynchro() {
    clearTimeout(minuteurSynchro);
    if (params.pseudo && document.visibilityState === 'visible') {
      if (!synchro.etat.historiqueComplet) {
        const vide = !db.parties().some((p) => p.source === 'chesscom' && estMoi(p));
        await synchro.executer(() => synchro.historique(), vide);
      } else await synchro.executer(() => synchro.tour());
    }
    minuteurSynchro = setTimeout(tourSynchro, params.intervalleSynchro * 1000);
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tourSynchro(); });

  // ---------- ouvertures (chargées à la première visite : environ 9 Mo) ----------
  let ouv = null;
  async function ouvertures() {
    if (ouv) return ouv;
    ouv = (async () => {
      const [catalogue, moteurPc, ajouts] = await Promise.all([charger('ouvertures.json'), charger('ouvertures-moteur.json'), stockage.tout('ouvmoteur')]);
      definirSource({ tsv: (l) => catalogue.tsv[l], evals: () => catalogue.evals, fiches: () => catalogue.fiches, notes: () => catalogue.notes });
      // analyses faites par le PC (embarquées) + celles calculées dans le téléphone
      const analyses = moteurPc;
      for (const [k, v] of ajouts) analyses[k] = v;
      let version = 0;
      const travail = creerApprofondisseur({
        stockage: {
          analyses: () => analyses,
          version: () => version,
          ajouter(paires, { verif = false } = {}) {
            for (const [fen, r] of paires) {
              if (!r) continue;
              const a = verif ? { ...compacter(r), v: 1 } : compacter(r);
              analyses[cleFen(fen)] = a;
              stockage.ecrire('ouvmoteur', cleFen(fen), a);
            }
            version++;
          },
        },
        creerPool: () => new PoolWasm({ instances: 1, hash: 16 }),
        coupsAdverses,
      });
      return { travail };
    })();
    try { return await ouv; } catch (e) { ouv = null; throw e; }
  }
  const ouverturesParPartie = new Map();

  // coups joués par tes adversaires (24 premiers demi-coups) : position → coup → nombre de fois
  const coupsAdvCache = { n: -1, w: null, b: null };
  function coupsAdverses(camp) {
    const mes = db.parties().filter((p) => p.source === 'chesscom' && estMoi(p));
    if (coupsAdvCache.n !== mes.length) {
      const res = { w: new Map(), b: new Map() };
      const moi = params.pseudo.toLowerCase();
      for (const p of mes) {
        const blanc = p.blancs.toLowerCase() === moi;
        let hist;
        try { const c = new Chess(); c.loadPgn(db.partie(p.id)?.pgn || ''); hist = c.history({ verbose: true }); } catch { continue; }
        const m = res[blanc ? 'w' : 'b'];
        for (const mv of hist.slice(0, 24)) {
          if (mv.color === (blanc ? 'w' : 'b')) continue;
          const cle = cleFen(mv.before);
          const u = mv.from + mv.to + (mv.promotion || '');
          if (!m.has(cle)) m.set(cle, new Map());
          m.get(cle).set(u, (m.get(cle).get(u) || 0) + 1);
        }
      }
      Object.assign(coupsAdvCache, res, { n: mes.length });
    }
    return coupsAdvCache[camp];
  }

  // révision espacée des ouvertures (boîtes de Leitner)
  const INTERVALLES_J = [0, 1, 3, 7, 14, 30, 60];
  const revision = {
    tout: () => db.lire('revision', {}),
    noter(famille, camp, resultats) {
      const t = revision.tout();
      for (const { cle, reussi } of resultats || []) {
        const k = `${famille}|${camp}|${cle}`;
        const r = t[k] || { boite: 0, reussites: 0, echecs: 0 };
        const boite = reussi ? Math.min(INTERVALLES_J.length - 1, r.boite + 1) : 0;
        t[k] = { boite, prochaine: Date.now() + INTERVALLES_J[boite] * 86400000, reussites: r.reussites + (reussi ? 1 : 0), echecs: r.echecs + (reussi ? 0 : 1) };
      }
      db.ecrire('revision', t);
    },
    etat(famille, camp) {
      return Object.entries(revision.tout()).filter(([k]) => k.startsWith(`${famille}|${camp}|`))
        .map(([k, r]) => ({ cle: k.split('|')[2], ...r }));
    },
    resume() {
      const parFam = new Map();
      for (const [k, r] of Object.entries(revision.tout())) {
        const [famille, camp] = k.split('|');
        const s = parFam.get(`${famille}|${camp}`) || { famille, camp, n: 0, dues: 0, sues: 0 };
        s.n++; if (r.prochaine <= Date.now()) s.dues++; if (r.boite >= 3) s.sues++;
        parFam.set(`${famille}|${camp}`, s);
      }
      return [...parFam.values()];
    },
  };

  // ---------- problèmes (chargés à la première visite) ----------
  let pbs = null;
  async function problemes() {
    if (!pbs) pbs = charger('problemes.json').then((d) => initialiserProblemes(db, d, { construireRapport, pseudo: () => params.pseudo }));
    try { return await pbs; } catch (e) { pbs = null; throw e; }
  }

  // ---------- exercices : positions où tu as commis une faute ----------
  function exercices() {
    const stats = db.lire('exercices', {});
    const liste = [];
    for (const p of db.parties()) {
      if (!p.a_prof || !estMoi(p)) continue;
      const couleur = p.blancs.toLowerCase() === params.pseudo.toLowerCase() ? 'w' : 'b';
      const r = construireRapport(db.analyse(p.id).donnees);
      r.coups.forEach((m, i) => {
        if (m.couleur !== couleur || !['erreur', 'gaffe', 'manque'].includes(m.categorie) || !m.meilleur) return;
        const cle = `${p.id}:${i}`;
        const st = stats[cle];
        liste.push({
          cle, partie: p.id, ply: i, fen: r.fens[i], couleur, joue: m.uci, sanJoue: m.san, meilleur: m.meilleur,
          pv: m.meilleurPv, categorie: m.categorie, perte: m.perte, date: p.end_time,
          adversaire: couleur === 'w' ? p.noirs : p.blancs, reussites: st?.reussites || 0, echecs: st?.echecs || 0, dernier: st?.dernier || null,
        });
      });
    }
    return liste;
  }

  // ---------- modèles de pièces (lecture des captures d'écran) ----------
  let gabaritsBase = null;
  function ajouterGabarits(exemples) {
    const appris = db.lire('gabarits-appris', []);
    for (const e of exemples || []) {
      if (!/^[wb][KQRBNP]$/.test(e.p) || !Array.isArray(e.f) || e.f.length > 2000) continue;
      appris.push({ p: e.p, f: e.f.map((v) => Math.round(+v * 100) / 100), source: 'appris' });
    }
    const parPiece = {};
    const garde = appris.reverse().filter((e) => (parPiece[e.p] = (parPiece[e.p] || 0) + 1) <= 40).reverse();
    db.ecrire('gabarits-appris', garde);
    return garde.length;
  }

  async function sha1(texte) {
    const h = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(texte));
    return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  // ---------- routes (mêmes adresses que sur le PC) ----------
  const routes = {
    'GET /api/ping': () => ({ ok: true }),
    'GET /api/parties': () => ({ parties: listeParties(), pseudo: params.pseudo, synchro: synchro.etat, file: file.map((t) => t.id), enCours }),
    'GET /api/parametres': () => ({ params, calib, moteur: pool.nom, coeurs: 4 }),
    'POST /api/parametres': (b) => {
      const avant = params;
      const p = { ...params, ...b };
      p.profondeur = Math.min(22, Math.max(12, Math.round(+p.profondeur || 18)));
      p.multipv = Math.min(3, Math.max(2, Math.round(+p.multipv || 2)));
      p.threads = Math.min(4, Math.max(1, Math.round(+p.threads || 2)));
      p.intervalleSynchro = Math.min(600, Math.max(30, Math.round(+p.intervalleSynchro || 60)));
      p.analyseAuto = b.analyseAuto === undefined ? avant.analyseAuto : !!b.analyseAuto && b.analyseAuto !== 'false';
      p.pseudo = String(p.pseudo || '').trim().toLowerCase();
      params = p;
      db.ecrire('parametres', params);
      if (params.threads !== avant.threads) { const ancien = pool; pool = new PoolWasm({ instances: params.threads }); if (!ancien.occupe) ancien.arreter(); }
      if (params.pseudo !== avant.pseudo) { synchro.reinitialiser(); coupsAdvCache.n = -1; resumes.clear(); tourSynchro(); }
      return { params };
    },
    'POST /api/synchro': async () => {
      const n = await synchro.executer(() => (synchro.etat.historiqueComplet ? synchro.tour() : synchro.historique()));
      return { nouvelles: n.length, etat: synchro.etat };
    },
    'POST /api/importer': async ({ pgn }) => {
      let d;
      try { d = decouperPgn(pgn); } catch (e) { throw new Erreur(400, 'PGN illisible : ' + e.message); }
      if (!d.coups.length) throw new Erreur(400, 'Aucun coup dans ce PGN.');
      const e = d.entetes;
      const id = 'import-' + (await sha1(pgn.trim())).slice(0, 12);
      const fin = Date.parse(`${(e.UTCDate || e.Date || '').replaceAll('.', '-')}T${e.UTCTime || e.EndTime || '12:00:00'}Z`);
      const res1 = e.Result === '1-0' ? ['win', 'lose'] : e.Result === '0-1' ? ['lose', 'win'] : e.Result === '1/2-1/2' ? ['agreed', 'agreed'] : ['?', '?'];
      db.insererPartie({
        id, source: 'import', url: e.Link || null, end_time: Number.isFinite(fin) ? Math.floor(fin / 1000) : Math.floor(Date.now() / 1000),
        time_class: 'import', time_control: e.TimeControl || null, rated: 0,
        blancs: e.White || 'Blancs', noirs: e.Black || 'Noirs', elo_blancs: +e.WhiteElo || null, elo_noirs: +e.BlackElo || null,
        res_blancs: res1[0], res_noirs: res1[1], eco: e.ECO || null, eco_url: e.ECOUrl || null, pgn,
      });
      ajouterAnalyse(id, { prio: 2 });
      return { id };
    },
    'POST /api/evaluer': async ({ fen, profondeur = 16, multipv = 3 }) => {
      let c;
      try { c = new Chess(fen); } catch { throw new Erreur(400, 'Position invalide'); }
      if (c.isGameOver()) return { fin: c.isCheckmate() ? 'mat' : 'nulle', lines: [] };
      // un peu moins profond que sur le PC : le téléphone répond vite
      return evaluer(c.fen(), Math.min(18, Math.max(10, +profondeur)), Math.min(5, Math.max(1, +multipv)));
    },
    'POST /api/analyser-tout': () => {
      let n = 0;
      for (const p of db.parties()) if (!p.a_prof && estMoi(p) && ajouterAnalyse(p.id, { prio: 0 }) === 'attente') n++;
      return { ajoutees: n };
    },
    'GET /api/exercices': () => ({ exercices: exercices() }),
    'GET /api/ouvertures': async () => {
      await ouvertures();
      const moi = params.pseudo.toLowerCase();
      const stats = {};
      for (const p of db.parties()) {
        if (p.source !== 'chesscom' || !estMoi(p)) continue;
        if (!ouverturesParPartie.has(p.id)) {
          const o = ouverturesDePartie(db.partie(p.id)?.pgn);
          const lien = familleDeLien(p.eco_url);
          ouverturesParPartie.set(p.id, o?.familles || (lien ? [lien] : []));
        }
        const blanc = p.blancs.toLowerCase() === moi;
        const r = blanc ? p.res_blancs : p.res_noirs;
        for (const id of ouverturesParPartie.get(p.id)) {
          const s = (stats[id] ||= { w: { n: 0, pts: 0 }, b: { n: 0, pts: 0 } })[blanc ? 'w' : 'b'];
          s.n++; s.pts += r === 'win' ? 1 : NULLES.includes(r) ? 0.5 : 0;
        }
      }
      const rev = {};
      for (const r of revision.resume()) (rev[r.famille] ||= {})[r.camp] = { vues: r.n, aReviser: r.dues, sues: r.sues };
      return { familles: famillesOuv().map((f) => ({ ...f, mesParties: stats[f.id] || null, revision: rev[f.id] || null })) };
    },
    'POST /api/ouvertures/revision': ({ famille, camp, resultats }) => { revision.noter(String(famille), camp === 'b' ? 'b' : 'w', resultats); return { ok: true }; },
    'GET /api/gabarits': async () => {
      gabaritsBase ||= await charger('gabarits-base.json');
      return { modeles: [...gabaritsBase, ...db.lire('gabarits-appris', [])] };
    },
    'POST /api/gabarits': ({ exemples }) => ({ total: ajouterGabarits(exemples) }),
    'GET /api/ouverture': (b, u) => {
      try { return ouvertureDe(new Chess(u.searchParams.get('fen')).fen()); } catch { throw new Erreur(400, 'Position invalide'); }
    },
    'GET /api/problemes/etat': async () => (await problemes()).etat(),
    'GET /api/problemes/suivant': async (b, u) => ({ probleme: (await problemes()).suivant({ mode: u.searchParams.get('mode') || 'classe', theme: u.searchParams.get('theme') || null }) }),
    'GET /api/problemes/serie': async (b, u) => ({ problemes: (await problemes()).serie(u.searchParams.get('type') || 'course') }),
    'GET /api/problemes/jour': async () => ({ probleme: (await problemes()).duJour() }),
    'POST /api/problemes/resultat': async (b) => (await problemes()).resultat(b),
    'POST /api/problemes/record': async (b) => (await problemes()).record(b),
    'POST /api/exercices/resultat': ({ cle, reussi }) => {
      const st = db.lire('exercices', {});
      const r = st[String(cle)] || { reussites: 0, echecs: 0 };
      st[String(cle)] = { reussites: r.reussites + (reussi ? 1 : 0), echecs: r.echecs + (reussi ? 0 : 1), dernier: Date.now() };
      db.ecrire('exercices', st);
      return { ok: true };
    },
  };

  async function routeVariable(methode, chemin, b, u) {
    let m;
    if ((m = chemin.match(/^\/api\/partie\/([\w-]+)$/)) && methode === 'GET') {
      const p = db.partie(m[1]);
      if (!p) throw new Erreur(404, 'Partie inconnue');
      const a = db.analyse(m[1]);
      return {
        partie: p, rapport: a ? construireRapport(a.donnees) : null,
        analyse: a ? { profondeur: a.profondeur, multipv: a.multipv, moteur: a.moteur, duree: a.duree_ms, le: a.cree_le } : null,
        etat: enCours?.id === m[1] ? { etat: 'encours', progres: enCours.progres } : file.some((t) => t.id === m[1]) ? { etat: 'attente' } : null,
      };
    }
    if ((m = chemin.match(/^\/api\/ouvertures\/([\w-]+)$/)) && methode === 'GET') {
      const { travail } = await ouvertures();
      const a = arbreOuv(m[1]);
      if (!a) throw new Erreur(404, 'Ouverture inconnue');
      const camp = u.searchParams.get('camp') === 'b' ? 'b' : u.searchParams.get('camp') === 'w' ? 'w' : a.camp;
      const r = travail.repertoire(a.id, camp);
      return { ...a, racine: r.racine, approfondissement: r.approfondissement, campChoisi: camp, revision: revision.etat(a.id, camp) };
    }
    if ((m = chemin.match(/^\/api\/ouvertures\/([\w-]+)\/approfondissement$/)) && methode === 'GET') {
      const { travail } = await ouvertures();
      if (!arbreOuv(m[1])) throw new Erreur(404, 'Ouverture inconnue');
      return travail.etat(m[1], u.searchParams.get('camp') === 'b' ? 'b' : 'w');
    }
    if ((m = chemin.match(/^\/api\/analyser\/([\w-]+)$/)) && methode === 'POST') {
      const prof = b.profondeur ? Math.min(22, Math.max(12, +b.profondeur)) : params.profondeur;
      return { etat: ajouterAnalyse(m[1], { prio: 3, profondeur: prof }) };
    }
    throw new Erreur(404, `Adresse inconnue : ${chemin}`);
  }

  const serveur = {
    /** Équivalent de fetch(url) + .json() : renvoie une copie des données (comme une vraie réponse HTTP). */
    async requete(url, { method = 'GET', body } = {}) {
      const u = new URL(url, location.href);
      const b = typeof body === 'string' ? JSON.parse(body || '{}') : body || {};
      const f = routes[`${method} ${u.pathname.replace(/^.*(?=\/api\/)/, '')}`];
      const chemin = u.pathname.replace(/^.*(?=\/api\/)/, '');
      const res = f ? await f(b, u) : await routeVariable(method, chemin, b, u);
      return JSON.parse(JSON.stringify(res ?? null));
    },
    /** Équivalent de new EventSource(url) : /api/evenements et /api/direct. */
    flux(url) {
      const u = new URL(url, location.href);
      if (u.pathname.endsWith('/api/evenements')) {
        const f = new FluxLocal(() => clients.delete(f));
        clients.add(f);
        setTimeout(() => f.emettre('synchro', synchro.etat), 0);
        return f;
      }
      if (u.pathname.endsWith('/api/direct')) return analyseDirecte(u);
      throw new Error(`Flux inconnu : ${url}`);
    },
    /** Liens de téléchargement (/api/partie/:id/pgn) : feuille de partage de l'iPhone, ou téléchargement. */
    async telecharger(url) {
      const m = new URL(url, location.href).pathname.match(/\/api\/partie\/([\w-]+)\/pgn$/);
      const p = m && db.partie(m[1]);
      const a = m && db.analyse(m[1]);
      if (!p || !a) throw new Error('Partie non analysée');
      const fichier = new File([pgnAnnote(p, construireRapport(a.donnees))], nomFichierPgn(p), { type: 'application/x-chess-pgn' });
      if (navigator.canShare?.({ files: [fichier] })) { try { await navigator.share({ files: [fichier] }); return; } catch {} }
      const lien = Object.assign(document.createElement('a'), { href: URL.createObjectURL(fichier), download: fichier.name });
      lien.click();
      setTimeout(() => URL.revokeObjectURL(lien.href), 10000);
    },
    stockage,
    /** Données de diagnostic pour la page de réglages. */
    infos: async () => ({ parties: db.nombre(), place: await stockage.place(), moteur: pool.nom }),
    async effacerTout() { await stockage.effacerTout(); location.reload(); },
  };

  // analyse en direct de l'échiquier d'analyse (une seule à la fois)
  function analyseDirecte(u) {
    let c;
    const f = new FluxLocal(() => { session?.arreter(); if (sessionDirect === session) sessionDirect = null; if (moteurDirect) moteurDirect.dernierUsage = Date.now(); });
    let session = null;
    try { c = new Chess(u.searchParams.get('fen') || undefined); } catch { setTimeout(() => f.onerror?.(new Error('Position invalide')), 0); return f; }
    const multipv = Math.min(5, Math.max(1, +(u.searchParams.get('multipv') || 3)));
    if (c.isGameOver()) { setTimeout(() => f.emettre('info', { lignes: [], profondeur: 0, fini: true, fin: c.isCheckmate() ? 'mat' : 'nulle' }), 0); return f; }
    sessionDirect?.arreter();
    (async () => {
      try {
        if (!moteurDirect || moteurDirect.mort) moteurDirect = await new MoteurWasm({ hash: 32 }).demarrer();
        if (f.readyState === 2) return;
        moteurDirect.dernierUsage = Date.now();
        session = moteurDirect.direct(c.fen(), { multipv, profondeurMax: 24, onInfo: (i) => f.emettre('info', i) });
        sessionDirect = session;
      } catch (e) { f.onerror?.(e); }
    })();
    return f;
  }

  // ---------- démarrage ----------
  if (params.pseudo) setTimeout(tourSynchro, 500);
  return serveur;
}
