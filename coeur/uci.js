// Lecture du protocole UCI de Stockfish — commun au moteur natif (PC) et au moteur WebAssembly (iPhone).

/** Ligne « info … pv … » de Stockfish → { multipv, depth, cp|mate, pv, nodes, nps } (null si inutile). */
export function lireInfo(l) {
  if (!l.startsWith('info ') || !l.includes(' pv ') || l.includes('bound')) return null;
  const t = l.split(' ');
  const g = (k) => { const i = t.indexOf(k); return i >= 0 ? t[i + 1] : undefined; };
  const iScore = t.indexOf('score');
  const ligne = { multipv: +(g('multipv') || 1), depth: +g('depth'), pv: t.slice(t.indexOf('pv') + 1) };
  if (t[iScore + 1] === 'mate') ligne.mate = +t[iScore + 2]; else ligne.cp = +t[iScore + 2];
  if (g('nodes')) ligne.nodes = +g('nodes');
  if (g('nps')) ligne.nps = +g('nps');
  return ligne;
}
