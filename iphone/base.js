// Base de l'app iPhone : même interface que serveur/db.js (SQLite sur le PC), mais en mémoire,
// avec chaque modification enregistrée dans le téléphone (iphone/stockage.js).

export async function ouvrirBase(stockage) {
  const [parties, analyses, archives, kv] = await Promise.all(['parties', 'analyses', 'archives', 'kv'].map((m) => stockage.tout(m)));
  const evals = new Map(); // évaluations ponctuelles : en mémoire seulement (cache de session)
  let liste = null;        // liste triée des parties (recalculée après chaque changement)
  const invalider = () => { liste = null; };

  return {
    /** Ajoute (ou met à jour) une partie ; renvoie true si elle est nouvelle. */
    insererPartie(p) {
      const ex = parties.get(p.id);
      const ligne = ex
        ? { ...ex, acc_blancs: p.acc_blancs ?? null, acc_noirs: p.acc_noirs ?? null, pgn: p.pgn }
        : { acc_blancs: null, acc_noirs: null, ajoute_le: Date.now(), ...p };
      parties.set(p.id, ligne);
      stockage.ecrire('parties', p.id, ligne);
      invalider();
      return !ex;
    },
    partie: (id) => parties.get(id),
    /** Toutes les parties, la plus récente d'abord, sans le PGN (comme sur le PC). */
    parties() {
      if (!liste) {
        liste = [...parties.values()].map(({ pgn: _pgn, ...p }) => ({ ...p, a_prof: analyses.get(p.id)?.profondeur ?? null }))
          .sort((a, b) => b.end_time - a.end_time);
      }
      return liste;
    },
    archive: (url) => archives.get(url),
    majArchive(url, etag, nb) {
      const a = { url, etag: etag ?? null, verifie_le: Date.now(), nb: nb ?? null };
      archives.set(url, a);
      stockage.ecrire('archives', url, a);
    },
    eval(fen, profondeur, multipv) {
      const r = evals.get(fen);
      return r && r.profondeur >= profondeur && r.multipv >= multipv ? r.donnees : null;
    },
    majEval(fen, profondeur, multipv, donnees) {
      const r = evals.get(fen);
      if (r && r.profondeur > profondeur && r.multipv >= multipv) return;
      if (evals.size > 20000) evals.delete(evals.keys().next().value);
      evals.set(fen, { profondeur, multipv, donnees });
    },
    analyse: (id) => analyses.get(id) || null,
    majAnalyse(id, profondeur, multipv, moteur, duree, donnees) {
      const a = { partie_id: id, profondeur, multipv, moteur, cree_le: Date.now(), duree_ms: duree, donnees };
      analyses.set(id, a);
      stockage.ecrire('analyses', id, a);
      invalider();
    },
    analyses: () => [...analyses.values()],
    transaction: (f) => f(),
    /** Petites données (réglages, progression…) : clé → valeur. */
    lire: (cle, def) => (kv.has(cle) ? kv.get(cle) : def),
    ecrire(cle, v) { kv.set(cle, v); stockage.ecrire('kv', cle, v); },
    nombre: () => parties.size,
  };
}
