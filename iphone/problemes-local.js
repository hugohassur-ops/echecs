// Problèmes tactiques dans le téléphone : même fonctionnement que serveur/problemes.js (PC),
// avec une sélection de la base Lichess (CC0) embarquée et ta progression gardée dans le téléphone.
import { majNote, THEMES } from '../coeur/problemes-logique.js';

const NOTE_DEPART = 1300;
const HORS_STATS = ['short', 'long', 'veryLong', 'oneMove', 'crushing', 'advantage', 'middlegame', 'opening', 'master', 'masterVsMaster', 'superGM', 'mate'];

/**
 * base : iphone/base.js ; donnees : { colonnes, lignes } (donnees/problemes.json) ;
 * construireRapport(donnees) ; pseudo() → ton pseudo.
 */
export function initialiserProblemes(base, donnees, { construireRapport, pseudo }) {
  const col = Object.fromEntries(donnees.colonnes.map((c, i) => [c, i]));
  const lichess = donnees.lignes.map((l) => ({
    id: l[col.id], fen: l[col.fen], coups: l[col.coups], note: l[col.note], popularite: l[col.popularite],
    themes: l[col.themes] || '', url: `https://lichess.org/training/${l[col.id]}`, source: 'lichess',
  }));
  const parId = new Map(lichess.map((p) => [p.id, p]));
  let deParties = [];

  const lire = (cle, def) => base.lire('problemes:' + cle, def);
  const ecrire = (cle, v) => base.ecrire('problemes:' + cle, v);
  const essais = () => lire('essais', []);
  const vus = () => new Set(essais().map((e) => e.id));

  const enJSON = (p) => p && ({
    id: p.id, fen: p.fen, coups: p.coups.split(' '), note: p.note, themes: (p.themes || '').split(' ').filter(Boolean),
    url: p.url, source: p.source, contexte: p.source === 'parties' ? p.contexte : null,
  });
  const auHasard = (l) => (l.length ? l[Math.floor(Math.random() * l.length)] : null);

  function tirer({ min, max, theme, inedit = true }) {
    const deja = inedit ? vus() : null;
    return auHasard(lichess.filter((p) => p.note >= min && p.note <= max
      && (!theme || (' ' + p.themes + ' ').includes(` ${theme} `)) && (!deja || !deja.has(p.id))));
  }

  function suivant({ mode = 'classe', theme } = {}) {
    if (mode === 'parties') {
      genererDepuisParties();
      const deja = vus();
      return enJSON(auHasard(deParties.filter((p) => !deja.has(p.id))) || auHasard(deParties));
    }
    const note = lire('note', NOTE_DEPART);
    // un peu au-dessus de ton niveau : c'est là qu'on progresse le plus
    for (const [a, b] of [[-60, 140], [-150, 250], [-300, 400], [-3000, 3000]]) {
      const p = tirer({ min: note + a, max: note + b, theme }) || tirer({ min: note + a, max: note + b, theme, inedit: false });
      if (p) return enJSON(p);
    }
    return null;
  }

  /** Série de difficulté croissante (Course chronométrée, Série sans faute). */
  function serie(type) {
    const note = lire('note', NOTE_DEPART);
    const depart = type === 'course' ? 600 : Math.max(600, note - 400);
    const liste = [];
    for (let k = 0; k < 60; k++) {
      const cible = depart + k * (type === 'course' ? 35 : 30);
      const p = tirer({ min: cible - 25, max: cible + 25 }) || tirer({ min: cible - 80, max: cible + 80, inedit: false });
      if (p) liste.push(enJSON(p));
    }
    return liste;
  }

  /** Problème du jour : le même toute la journée, parmi les plus populaires autour de 1500-1900. */
  function duJour() {
    const j = new Date().toISOString().slice(0, 10);
    const choix = lichess.filter((p) => p.note >= 1500 && p.note <= 1900 && p.popularite >= 95).sort((a, b) => (a.id < b.id ? -1 : 1));
    if (!choix.length) return enJSON(tirer({ min: 1400, max: 2000, inedit: false }));
    const h = [...j].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
    return { ...enJSON(choix[h % choix.length]), date: j };
  }

  function resultat({ id, reussi, mode, tempsMs }) {
    const p = parId.get(id) || deParties.find((x) => x.id === id);
    if (!p) return { erreur: 'Problème inconnu' };
    const tous = essais();
    const avant = lire('note', NOTE_DEPART);
    const deja = tous.some((e) => e.id === id && e.mode === 'classe');
    let apres = avant;
    // seule la première tentative d'un problème classé compte pour le classement
    if (mode === 'classe' && p.source === 'lichess' && !deja) {
      apres = majNote(avant, p.note, reussi, tous.filter((e) => e.mode === 'classe').length);
      ecrire('note', apres);
    }
    tous.push({ id, quand: Date.now(), reussi: reussi ? 1 : 0, mode, temps_ms: Math.round(tempsMs || 0), note_avant: avant, note_apres: apres });
    ecrire('essais', tous);
    ecrire('serieReussies', reussi ? lire('serieReussies', 0) + 1 : 0);
    return { note: apres, delta: apres - avant, compte: mode === 'classe' && !deja && p.source === 'lichess' };
  }

  function record({ type, score }) {
    const ancien = lire(`record_${type}`, 0);
    if (score > ancien) ecrire(`record_${type}`, score);
    ecrire(`historique_${type}`, [...lire(`historique_${type}`, []), { quand: Date.now(), score }].slice(-50));
    return { record: Math.max(score, ancien), nouveau: score > ancien };
  }

  function etat() {
    const tous = essais();
    const classes = tous.filter((e) => e.mode === 'classe');
    const parTheme = new Map();
    for (const e of tous) {
      const p = parId.get(e.id);
      if (!p) continue;
      for (const t of p.themes.split(' ')) {
        if (!THEMES[t] || HORS_STATS.includes(t)) continue;
        const s = parTheme.get(t) || { theme: t, nom: THEMES[t], essais: 0, reussis: 0 };
        s.essais++; s.reussis += e.reussi;
        parTheme.set(t, s);
      }
    }
    genererDepuisParties();
    return {
      disponibles: lichess.length,
      deTesParties: deParties.length,
      import: { enCours: false, fraction: null, erreur: null },
      note: lire('note', NOTE_DEPART),
      noteMax: Math.max(NOTE_DEPART, ...classes.map((e) => e.note_apres)),
      historique: classes.slice(-150).map((e) => ({ note: e.note_apres, quand: e.quand })),
      classes: classes.length,
      total: tous.length,
      reussis: tous.reduce((s, e) => s + e.reussi, 0),
      serieEnCours: lire('serieReussies', 0),
      records: { course: lire('record_course', 0), serie: lire('record_serie', 0) },
      themes: [...parTheme.values()].sort((a, b) => b.essais - a.essais),
    };
  }

  /**
   * Problèmes tirés de tes parties analysées : l'adversaire vient de faire une gaffe ou une erreur,
   * et une suite gagnante existait. Même format que Lichess : 1er coup = la faute adverse, puis la solution.
   */
  let signature = null;
  function genererDepuisParties() {
    const moi = pseudo().toLowerCase();
    const analysees = base.parties().filter((p) => p.a_prof && [p.blancs, p.noirs].some((u) => u?.toLowerCase() === moi));
    const sig = `${moi}:${analysees.length}:${analysees.map((p) => base.analyse(p.id)?.cree_le || 0).reduce((a, b) => Math.max(a, b), 0)}`;
    if (sig === signature) return;
    signature = sig;
    const liste = [];
    for (const p of analysees) {
      const couleur = p.blancs.toLowerCase() === moi ? 'w' : 'b';
      const r = construireRapport(base.analyse(p.id).donnees);
      r.coups.forEach((m, i) => {
        // m = coup de l'adversaire ; le coup suivant est le mien
        if (m.couleur === couleur || !['gaffe', 'erreur'].includes(m.categorie)) return;
        const moiCoup = r.coups[i + 1];
        if (!moiCoup || moiCoup.winAvant < 70 || !moiCoup.meilleurPv?.length) return;
        const ev = r.evalBlancs[i + 1];
        let pv = moiCoup.meilleurPv.slice(0, 5);          // 3 coups à trouver au plus
        if (ev.mate !== undefined && ev.mate !== 0) pv = moiCoup.meilleurPv.slice(0, Math.min(9, Math.abs(ev.mate) * 2 - 1));
        if (pv.length % 2 === 0) pv = pv.slice(0, -1);
        const themes = [ev.mate !== undefined ? `mateIn${Math.abs(ev.mate)}` : 'advantage', moiCoup.categorie === 'manque' ? 'missed' : (['meilleur', 'tresbon', 'brillant'].includes(moiCoup.categorie) ? 'found' : 'missed')];
        liste.push({
          id: `p-${p.id}-${i}`, fen: r.fens[i], coups: [m.uci, ...pv].join(' '), note: Math.round(1000 + (100 - moiCoup.winAvant) * 10),
          themes: themes.join(' '), url: p.url, source: 'parties',
          contexte: { adversaire: couleur === 'w' ? p.noirs : p.blancs, date: p.end_time, partie: p.id, ply: i + 1, joue: moiCoup.san, categorie: moiCoup.categorie },
        });
      });
    }
    deParties = liste;
  }

  return { suivant, serie, duJour, resultat, record, etat, genererDepuisParties };
}
