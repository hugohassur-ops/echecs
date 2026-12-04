// Stockfish 19 dans le téléphone : version WebAssembly « lite » mono-thread (stockfish.js, GPL-3.0),
// lancée dans des Web Workers. Même interface que serveur/moteur.js (Moteur, PoolMoteurs) sur le PC.
import { lireInfo } from '../coeur/uci.js';

export const URL_MOTEUR = new URL('../moteur/stockfish-19-lite-single.js', import.meta.url).href;

/** Un moteur Stockfish dans un Worker. Les requêtes sont sérialisées. */
export class MoteurWasm {
  constructor({ url = URL_MOTEUR, hash = 32 } = {}) {
    this.url = url;
    this.hash = hash;
    this.file = Promise.resolve();
    this.multipv = 1;
    this.nom = 'Stockfish 19 (iPhone)';
    this.ecouteurs = new Set();
  }

  async demarrer() {
    this.worker = new Worker(this.url);
    this.worker.onmessage = (e) => { const l = String(e.data); for (const f of [...this.ecouteurs]) f(l); };
    this.worker.onerror = (e) => { this.mort = true; this.erreur = e.message || 'Stockfish s’est arrêté'; for (const f of [...this.ecouteurs]) f('\u0000erreur'); };
    this.envoyer('uci');
    await this.attendre((l) => { if (l.startsWith('id name ')) this.nom = `${l.slice(8)} (iPhone)`; return l === 'uciok'; }, 30000);
    this.envoyer(`setoption name Hash value ${this.hash}`);
    this.envoyer('setoption name MultiPV value 1');
    this.envoyer('ucinewgame');
    await this.pret();
    return this;
  }

  envoyer(cmd) { this.worker.postMessage(cmd); }

  attendre(predicat, delai = 0) {
    return new Promise((ok, ko) => {
      let t = null;
      const f = (l) => {
        if (l === '\u0000erreur') { this.ecouteurs.delete(f); clearTimeout(t); ko(new Error(this.erreur)); return; }
        if (predicat(l)) { this.ecouteurs.delete(f); clearTimeout(t); ok(l); }
      };
      this.ecouteurs.add(f);
      if (delai) t = setTimeout(() => { this.ecouteurs.delete(f); ko(new Error('Stockfish ne répond pas')); }, delai);
    });
  }

  async pret() { this.envoyer('isready'); await this.attendre((l) => l === 'readyok', 30000); }

  /** Analyse une position. Scores du point de vue du camp au trait. */
  analyser(fen, { depth = 18, multipv = 2 } = {}) {
    const tache = this.file.then(() => this._analyser(fen, depth, multipv));
    this.file = tache.catch(() => {});
    return tache;
  }

  async _analyser(fen, depth, multipv) {
    if (this.mort) throw new Error(this.erreur || 'Stockfish s’est arrêté');
    if (multipv !== this.multipv) {
      this.envoyer(`setoption name MultiPV value ${multipv}`);
      this.multipv = multipv;
      await this.pret();
    }
    const lignes = new Map();
    let profMax = 0;
    const collecte = (l) => {
      const ligne = lireInfo(l);
      if (ligne) { lignes.set(ligne.multipv, ligne); if (ligne.depth > profMax) profMax = ligne.depth; }
      return false;
    };
    this.ecouteurs.add(collecte);
    this.envoyer(`position fen ${fen}`);
    // plafond de temps : le téléphone ne doit jamais rester bloqué sur une position difficile
    this.envoyer(`go depth ${depth} movetime ${this.tempsMax || 8000}`);
    try { await this.attendre((l) => l.startsWith('bestmove')); } finally { this.ecouteurs.delete(collecte); }
    const res = [...lignes.values()].sort((a, b) => a.multipv - b.multipv);
    return { depth: profMax, lines: res.map(({ multipv: _m, nodes: _n, nps: _s, ...r }) => r) };
  }

  /** Analyse en continu (échiquier d'analyse) : onInfo({ lignes, profondeur, nps, fini }). Renvoie { arreter() }. */
  direct(fen, { multipv = 3, profondeurMax = 24, onInfo }) {
    let stop = false, enCours = false;
    const tache = this.file.then(async () => {
      if (stop || this.mort) return;
      if (multipv !== this.multipv) {
        this.envoyer(`setoption name MultiPV value ${multipv}`);
        this.multipv = multipv;
        await this.pret();
      }
      const lignes = new Map();
      let prof = 0, nps = 0, dernier = 0;
      const envoyer = (fini = false) => {
        const l = [...lignes.values()].sort((a, b) => a.multipv - b.multipv);
        onInfo?.({ lignes: l.map(({ multipv: _m, nodes: _n, nps: _s, ...r }) => r), profondeur: prof, nps, fini });
      };
      const collecte = (l) => {
        const ligne = lireInfo(l);
        if (!ligne) return false;
        lignes.set(ligne.multipv, ligne);
        if (ligne.multipv === 1 && ligne.depth > prof) prof = ligne.depth;
        if (ligne.nps) nps = ligne.nps;
        if (Date.now() - dernier > 300) { dernier = Date.now(); envoyer(); }
        return false;
      };
      this.ecouteurs.add(collecte);
      enCours = true;
      this.envoyer(`position fen ${fen}`);
      this.envoyer(`go depth ${profondeurMax}`);
      if (stop) this.envoyer('stop');
      try { await this.attendre((l) => l.startsWith('bestmove')); } finally { enCours = false; this.ecouteurs.delete(collecte); }
      envoyer(true);
    });
    this.file = tache.catch(() => {});
    return { arreter: () => { if (!stop) { stop = true; if (enCours) this.envoyer('stop'); } }, fin: tache };
  }

  arreter() { try { this.worker?.terminate(); } catch {} this.mort = true; }
}

/**
 * Plusieurs moteurs en parallèle (un par cœur utilisé). Sur iPhone, 2 par défaut : l'analyse d'une
 * partie prend 1 à 3 minutes sans trop chauffer le téléphone (réglable de 1 à 4 dans les paramètres).
 */
export class PoolWasm {
  constructor({ instances = 2, hash = 32 } = {}) {
    this.instances = Math.max(1, Math.min(4, instances));
    this.hash = hash;
    this.moteurs = [];
    this.demarrage = null;
    this.nom = 'Stockfish 19 (iPhone)';
  }

  async demarrer() {
    if (this.moteurs.length) return this;
    if (!this.demarrage) {
      this.demarrage = Promise.all(Array.from({ length: this.instances }, () => new MoteurWasm({ hash: this.hash }).demarrer()))
        .then((m) => { this.moteurs = m; this.nom = m[0].nom; this.demarrage = null; return this; })
        .catch((e) => { this.demarrage = null; throw e; });
    }
    return this.demarrage;
  }

  /** fens : tableau (null = à ignorer) ; résultats dans le même ordre. onProgres(nbFaits) */
  async analyserTout(fens, opts, onProgres) {
    await this.demarrer();
    this.occupe = true;
    try {
      const res = new Array(fens.length);
      const indices = fens.map((f, i) => (f == null ? -1 : i)).filter((i) => i >= 0);
      const n = this.moteurs.length;
      let faits = 0;
      // tranches contiguës : chaque moteur réutilise sa table de hachage d'une position à la suivante
      await Promise.all(this.moteurs.map(async (m, k) => {
        const lot = indices.slice(Math.floor((k * indices.length) / n), Math.floor(((k + 1) * indices.length) / n));
        if (!lot.length) return;
        m.envoyer('ucinewgame');
        await m.pret();
        for (const i of lot) {
          res[i] = await m.analyser(fens[i], opts);
          onProgres?.(++faits);
        }
      }));
      return res;
    } finally {
      this.occupe = false;
      this.dernierUsage = Date.now();
    }
  }

  /** Libère la mémoire si inactif depuis `ms`. */
  liberer(ms = 60000) {
    if (!this.occupe && this.moteurs.length && Date.now() - (this.dernierUsage || 0) > ms) this.arreter();
  }

  arreter() { this.moteurs.forEach((m) => m.arreter()); this.moteurs = []; }
}
