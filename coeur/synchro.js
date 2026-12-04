// Synchronisation avec l'API publique de chess.com (sans clé, sans mot de passe).
// Commun au PC (Node) et à l'iPhone (navigateur) : aucune dépendance à Node.

const API = 'https://api.chess.com/pub/player/';

/** Émetteur d'événements minimal (on / emit), identique dans Node et dans le navigateur. */
class Emetteur {
  constructor() { this.ecouteurs = new Map(); }
  on(type, f) { if (!this.ecouteurs.has(type)) this.ecouteurs.set(type, []); this.ecouteurs.get(type).push(f); return this; }
  emit(type, ...args) { for (const f of this.ecouteurs.get(type) || []) f(...args); return (this.ecouteurs.get(type) || []).length > 0; }
}

export function moisUTC(date = new Date(), decalage = 0) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - decalage, 1));
  return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Convertit une partie de l'API en ligne de la base. */
export function versLigne(g) {
  const ecoCode = (g.pgn?.match(/\[ECO "([^"]+)"\]/) || [])[1] || null;
  return {
    id: g.uuid || g.url,
    source: 'chesscom',
    url: g.url,
    end_time: g.end_time,
    time_class: g.time_class,
    time_control: g.time_control,
    rated: g.rated ? 1 : 0,
    blancs: g.white?.username,
    noirs: g.black?.username,
    elo_blancs: g.white?.rating,
    elo_noirs: g.black?.rating,
    res_blancs: g.white?.result,
    res_noirs: g.black?.result,
    eco: ecoCode,
    eco_url: g.eco || null,
    pgn: g.pgn,
    acc_blancs: g.accuracies?.white ?? null,
    acc_noirs: g.accuracies?.black ?? null,
  };
}

export class Synchro extends Emetteur {
  /**
   * db : base (serveur/db.js) ; params : () => paramètres courants ; fetch injectable (tests).
   * navigateur : requêtes « simples » (sans en-têtes personnalisés : le navigateur gère lui-même le cache).
   */
  constructor({ db, params, fetch: f = globalThis.fetch, maintenant = () => new Date(), navigateur = false }) {
    super();
    this.db = db;
    this.params = params;
    // (dans un navigateur, fetch doit être appelé sans « this » : sinon « Illegal invocation »)
    this.fetch = (...a) => f(...a);
    this.maintenant = maintenant;
    this.navigateur = navigateur;
    this.tours = 0;
    this.etat = { enCours: false, derniere: null, erreur: null, historiqueComplet: false };
  }

  get pseudo() { return this.params().pseudo.toLowerCase(); }

  entetes(etag) {
    if (this.navigateur) return {};
    const contact = this.params().contact;
    const h = {
      'User-Agent': `entraineur-echecs-local/1.0 (application personnelle hors ligne${contact ? `; contact: ${contact}` : ''})`,
      Accept: 'application/json',
    };
    if (etag) h['If-None-Match'] = etag;
    return h;
  }

  /** Récupère un mois ; renvoie les nouvelles parties insérées (ou [] si 304). */
  async mois(url, { force = false } = {}) {
    const connu = this.db.archive(url);
    const r = await this.fetch(url, { headers: this.entetes(force ? null : connu?.etag) });
    if (r.status === 304) { this.db.majArchive(url, connu?.etag, connu?.nb); return []; }
    if (r.status === 404) return [];
    if (r.status === 429) throw new Error('chess.com limite les requêtes (429), nouvel essai plus tard');
    if (!r.ok) throw new Error(`chess.com a répondu ${r.status} pour ${url}`);
    const j = await r.json();
    const parties = (j.games || []).filter((g) => g.rules === 'chess' && g.pgn);
    const nouvelles = this.db.transaction(() =>
      parties.map(versLigne).filter((l) => this.db.insererPartie(l)));
    // (dans le navigateur, l'ETag n'est pas lisible : on note simplement que le mois a été téléchargé)
    this.db.majArchive(url, r.headers.get('etag') || (this.navigateur ? 'telecharge' : null), parties.length);
    return nouvelles;
  }

  /** Tout l'historique, mois les plus récents d'abord. Les mois passés déjà connus sont ignorés. */
  async historique() {
    const url = `${API}${encodeURIComponent(this.pseudo)}/games/archives`;
    const r = await this.fetch(url, { headers: this.entetes() });
    if (r.status === 404) throw new Error(`Pseudo « ${this.pseudo} » introuvable sur chess.com`);
    if (!r.ok) throw new Error(`chess.com a répondu ${r.status}`);
    const { archives = [] } = await r.json();
    const recents = new Set([0, 1, 2].map((k) => `${API}${encodeURIComponent(this.pseudo)}/games/${moisUTC(this.maintenant(), k)}`));
    const total = [];
    const liste = [...archives].reverse();
    for (let i = 0; i < liste.length; i++) {
      const a = liste[i];
      if (this.db.archive(a)?.etag && !recents.has(a)) continue; // mois clos déjà téléchargé
      total.push(...await this.mois(a));
      this.emit('progres', { fait: i + 1, total: liste.length, mois: a.slice(-7) });
    }
    this.etat.historiqueComplet = true;
    return total;
  }

  /** Un tour de mise à jour : mois courant, et les 2 précédents un tour sur cinq. */
  async tour() {
    const base = `${API}${encodeURIComponent(this.pseudo)}/games/`;
    const urls = [base + moisUTC(this.maintenant(), 0)];
    if (this.tours % 5 === 0) urls.push(base + moisUTC(this.maintenant(), 1), base + moisUTC(this.maintenant(), 2));
    this.tours++;
    const nouvelles = [];
    for (const u of urls) nouvelles.push(...await this.mois(u));
    return nouvelles;
  }

  async executer(f, initial = false) {
    if (this.etat.enCours) return [];
    this.etat.enCours = true;
    try {
      const n = await f();
      this.etat.erreur = null;
      this.etat.derniere = Date.now();
      // initial = premier import (base vide) : pas de notification « nouvelle partie »
      if (n.length) this.emit('nouvelles', n.sort((a, b) => b.end_time - a.end_time), { initial });
      return n;
    } catch (e) {
      this.etat.erreur = e.message;
      this.emit('erreur', e);
      return [];
    } finally {
      this.etat.enCours = false;
      this.emit('etat', this.etat);
    }
  }

  demarrer() {
    const boucle = async () => {
      if (!this.etat.historiqueComplet) {
        const vide = !this.db.parties().some((p) => p.source === 'chesscom'
          && [p.blancs, p.noirs].some((u) => u?.toLowerCase() === this.pseudo));
        await this.executer(() => this.historique(), vide);
      }
      else await this.executer(() => this.tour());
      this.minuteur = setTimeout(boucle, this.params().intervalleSynchro * 1000);
    };
    boucle();
  }

  /** Changement de pseudo : on repart de l'historique complet. */
  reinitialiser() { this.etat.historiqueComplet = false; this.tours = 0; }

  arreter() { clearTimeout(this.minuteur); }
}
