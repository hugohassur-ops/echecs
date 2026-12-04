// Graphique d'évaluation (probabilité de gain des blancs), cliquable.
const NS = 'http://www.w3.org/2000/svg';

export function graphique(conteneur, { series, coups, categories, onClic }) {
  const W = 400, H = 110;
  const n = series.length - 1 || 1;
  const X = (i) => (i / n) * W;
  const Y = (w) => H - (w / 100) * H;
  const pts = series.map((w, i) => `${X(i).toFixed(2)},${Y(w).toFixed(2)}`).join(' ');
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.innerHTML = `
    <rect width="${W}" height="${H}" fill="#2a211a"/>
    <polygon points="0,${H} ${pts} ${W},${H}" fill="#fffaf0"/>
    <line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="#a9825a" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" opacity=".8"/>
    <line class="curseur" x1="0" y1="0" x2="0" y2="${H}" stroke="#4f8b3b" stroke-width="2" vector-effect="non-scaling-stroke"/>
  `;
  const couleurs = Object.fromEntries(categories.map((c) => [c.id, c.couleur]));
  // points sur la courbe : coups remarquables (bons et mauvais), les brillants dessinés en dernier pour rester visibles
  const MARQUES = ['imprecision', 'erreur', 'manque', 'gaffe', 'tresbon', 'brillant'];
  const ordre = coups.map((m, i) => [m, i]).filter(([m]) => MARQUES.includes(m.categorie))
    .sort((a, b) => (a[0].categorie === 'brillant') - (b[0].categorie === 'brillant'));
  // les points sont des éléments HTML posés par-dessus : ils restent ronds quelle que soit la largeur du graphique
  const points = document.createElement('div');
  points.className = 'points-graph';
  ordre.forEach(([m, i]) => {
    const p = document.createElement('span');
    p.className = 'point-graph ' + m.categorie;
    p.style.left = `${(X(i + 1) / W) * 100}%`;
    p.style.top = `${(Y(series[i + 1]) / H) * 100}%`;
    p.style.background = couleurs[m.categorie];
    const sanFr = m.san.replace(/[KQRBN]/g, (x) => ({ K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' }[x]));
    p.title = `${Math.floor(i / 2) + 1}${m.couleur === 'w' ? '.' : '…'} ${sanFr} : ${categories.find((c) => c.id === m.categorie)?.nom || ''}`;
    p.dataset.ply = i + 1;
    points.appendChild(p);
  });
  points.addEventListener('click', (e) => { const ply = e.target.dataset?.ply; if (ply) onClic?.(+ply); });
  svg.addEventListener('click', (e) => {
    const r = svg.getBoundingClientRect();
    onClic?.(Math.round(((e.clientX - r.left) / r.width) * n));
  });
  conteneur.innerHTML = '';
  conteneur.classList.add('conteneur-graph');
  conteneur.append(svg, points);
  const curseur = svg.querySelector('.curseur');
  return {
    curseur(ply) { curseur.setAttribute('x1', X(ply)); curseur.setAttribute('x2', X(ply)); },
  };
}
