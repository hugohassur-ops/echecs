// PGN annoté (catégories, évaluations, meilleurs coups) — commun au PC et à l'iPhone.
import { Chess } from 'chess.js';

const NAG = { brillant: '$3', tresbon: '$1', imprecision: '$6', erreur: '$2', gaffe: '$4', manque: '$2' };

/** partie : ligne de la base ; r : rapport (construireRapport). */
export function pgnAnnote(partie, r) {
  const fmt = (e) => (e.mate !== undefined ? (e.mate === 0 ? '#0' : `#${e.mate}`) : (e.cp / 100).toFixed(2));
  const noms = { brillant: 'Brillant', tresbon: 'Excellent', theorique: 'Théorique', meilleur: 'Meilleur', excellent: 'Très bien',
    bon: 'Bon', imprecision: 'Imprécision', erreur: 'Erreur', manque: 'Manqué', gaffe: 'Gaffe', force: 'Forcé' };
  const e = r.entetes;
  let s = Object.entries(e).map(([k, v]) => `[${k} "${String(v).replace(/"/g, "'")}"]`).join('\n');
  s += `\n[Annotator "Entraîneur d'échecs (${r.moteur}, profondeur ${r.profondeur})"]\n\n`;
  const jeu = new Chess(r.fens[0]);
  r.coups.forEach((m, i) => {
    const num = Math.floor(i / 2) + 1;
    if (m.couleur === 'w') s += `${num}. `; else if (i === 0) s += `${num}... `;
    s += m.san + (NAG[m.categorie] ? ' ' + NAG[m.categorie] : '');
    let com = `[%eval ${fmt(m.evalApres)}]`;
    if (m.horloge) com += ` [%clk ${m.horloge}]`;
    com += ` ${noms[m.categorie] || ''}`;
    if (['imprecision', 'erreur', 'gaffe', 'manque'].includes(m.categorie) && m.meilleur) {
      try {
        const c = new Chess(r.fens[i]);
        const mv = c.move({ from: m.meilleur.slice(0, 2), to: m.meilleur.slice(2, 4), promotion: m.meilleur[4] });
        com += `. Meilleur : ${mv.san}`;
      } catch {}
    }
    s += ` { ${com.trim()} } `;
    jeu.move(m.san);
  });
  s += e.Result || '*';
  return s.replace(/(.{1,79})(\s|$)/g, '$1\n').trim() + '\n';
}

/** Nom de fichier du PGN annoté d'une partie. */
export const nomFichierPgn = (p) => `${p.blancs}-${p.noirs}-${new Date(p.end_time * 1000).toISOString().slice(0, 10)}.pgn`.replace(/[^\w.-]/g, '_');
