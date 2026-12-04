// Stockage permanent dans le téléphone (IndexedDB) : parties, analyses, réglages, progression.
// Tout est chargé en mémoire au démarrage (quelques Mo), puis chaque modification est écrite en arrière-plan.

const NOM = 'entraineur-echecs';
const MAGASINS = ['parties', 'analyses', 'archives', 'kv', 'ouvmoteur'];

function promesse(req) {
  return new Promise((ok, ko) => { req.onsuccess = () => ok(req.result); req.onerror = () => ko(req.error); });
}

export async function ouvrirStockage() {
  const req = indexedDB.open(NOM, 1);
  req.onupgradeneeded = () => {
    for (const m of MAGASINS) if (!req.result.objectStoreNames.contains(m)) req.result.createObjectStore(m);
  };
  const db = await promesse(req);
  // demander au système de ne pas effacer ces données (app ajoutée à l'écran d'accueil)
  try { await navigator.storage?.persist?.(); } catch {}

  /** Tout le contenu d'un magasin → Map(clé → valeur). */
  async function tout(magasin) {
    const tx = db.transaction(magasin, 'readonly');
    const st = tx.objectStore(magasin);
    const [cles, valeurs] = await Promise.all([promesse(st.getAllKeys()), promesse(st.getAll())]);
    return new Map(cles.map((k, i) => [k, valeurs[i]]));
  }

  // écritures groupées : une transaction par « tic » pour ne pas ralentir l'interface
  let enAttente = new Map(); // magasin → Map(clé → valeur | undefined pour supprimer)
  let planifie = null;
  let derniere = Promise.resolve();
  function vider() {
    planifie = null;
    const lot = enAttente;
    enAttente = new Map();
    if (!lot.size) return derniere;
    derniere = new Promise((ok) => {
      const tx = db.transaction([...lot.keys()], 'readwrite');
      for (const [magasin, ops] of lot) {
        const st = tx.objectStore(magasin);
        for (const [k, v] of ops) { if (v === undefined) st.delete(k); else st.put(v, k); }
      }
      tx.oncomplete = () => ok();
      tx.onerror = tx.onabort = () => { console.warn('Écriture impossible', tx.error); ok(); };
    });
    return derniere;
  }
  function ecrire(magasin, cle, valeur) {
    if (!enAttente.has(magasin)) enAttente.set(magasin, new Map());
    enAttente.get(magasin).set(cle, valeur);
    if (!planifie) planifie = setTimeout(vider, 150);
  }

  return {
    tout,
    ecrire,
    supprimer: (magasin, cle) => ecrire(magasin, cle, undefined),
    /** Attend que tout soit écrit (avant de fermer, ou dans les tests). */
    async synchroniser() { clearTimeout(planifie); return vider(); },
    /** Efface toutes les données du téléphone (réglage « Tout effacer »). */
    async effacerTout() {
      const tx = db.transaction(MAGASINS, 'readwrite');
      for (const m of MAGASINS) tx.objectStore(m).clear();
      await new Promise((ok) => { tx.oncomplete = ok; tx.onerror = ok; });
    },
    /** Place utilisée / disponible (en octets), si le navigateur le dit. */
    async place() { try { return await navigator.storage.estimate(); } catch { return null; } },
  };
}
