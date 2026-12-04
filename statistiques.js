// Page « Statistiques » : progression, phases de jeu, temps, ouvertures, profil d'erreurs.
const NS = 'http://www.w3.org/2000/svg';
const FAUTES = ['imprecision', 'erreur', 'manque', 'gaffe'];

let filtres = { cadence: '', periode: '90' };

/** Famille d'ouverture à partir du nom chess.com (« Sicilian Defense Najdorf… » → « Sicilian Defense »). */
function famille(nom) {
  if (!nom) return 'Inconnue';
  const mots = nom.split(' ');
  const i = mots.findIndex((m) => /^(Opening|Defense|Game|Gambit|Attack|System|Variation)$/.test(m));
  return (i >= 0 ? mots.slice(0, i + 1) : mots.slice(0, 3)).join(' ').replace(/\s\d.*$/, '');
}

function courbe(svgParent, points, { min, max, couleur = '#81b64c', moyenne = 0, hauteur = 160, format = (v) => v, onClic } = {}) {
  const W = 640, H = hauteur, G = 34, B = 18;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'courbe');
  if (!points.length) { svgParent.innerHTML = '<div class="vide">Pas encore de données.</div>'; return; }
  const lo = min ?? Math.min(...points.map((p) => p.y)), hi = max ?? Math.max(...points.map((p) => p.y));
  const X = (i) => G + (points.length === 1 ? (W - G) / 2 : (i / (points.length - 1)) * (W - G - 6));
  const Y = (v) => B / 2 + (1 - (v - lo) / (hi - lo || 1)) * (H - B * 1.5);
  let html = '';
  for (let k = 0; k <= 4; k++) {
    const v = lo + ((hi - lo) * k) / 4;
    html += `<line x1="${G}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" class="grille"/><text x="${G - 6}" y="${Y(v) + 4}" class="axe" text-anchor="end">${format(Math.round(v))}</text>`;
  }
  html += points.map((p, i) => `<circle cx="${X(i)}" cy="${Y(p.y)}" r="3" fill="${couleur}" opacity=".45" data-i="${i}"><title>${p.titre || ''}</title></circle>`).join('');
  if (moyenne > 1 && points.length > moyenne) {
    const m = points.map((_, i) => {
      const s = points.slice(Math.max(0, i - moyenne + 1), i + 1);
      return s.reduce((a, b) => a + b.y, 0) / s.length;
    });
    html += `<polyline fill="none" stroke="${couleur}" stroke-width="2.5" stroke-linejoin="round" points="${m.map((v, i) => `${X(i)},${Y(v)}`).join(' ')}"/>`;
  } else {
    html += `<polyline fill="none" stroke="${couleur}" stroke-width="2" points="${points.map((p, i) => `${X(i)},${Y(p.y)}`).join(' ')}"/>`;
  }
  svg.innerHTML = html;
  if (onClic) svg.addEventListener('click', (e) => { const i = e.target.dataset?.i; if (i != null) onClic(points[+i]); });
  svgParent.innerHTML = '';
  svgParent.appendChild(svg);
}

export async function vueStatistiques(vue, ctx) {
  const { etat, pointDeVue, esc, nf1, CADENCES, nomOuverture, CAT, iconeCat } = ctx;
  const moi = etat.pseudo.toLowerCase();
  const toutes = etat.parties.filter((p) => p.source !== 'import' && [p.blancs, p.noirs].some((u) => u?.toLowerCase() === moi));
  const cadences = [...new Set(toutes.map((p) => p.time_class))];
  const maintenant = Date.now() / 1000;
  const parties = toutes.filter((p) => (!filtres.cadence || p.time_class === filtres.cadence)
    && (filtres.periode === 'tout' || p.end_time > maintenant - +filtres.periode * 86400))
    .sort((a, b) => a.end_time - b.end_time);
  const lignes = parties.map((p) => ({ p, v: pointDeVue(p) }));
  const analysees = lignes.filter(({ p }) => p.analyse);
  const c = (v) => v.couleur;
  const moy = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
  const f1 = (x) => (x == null ? '—' : nf1.format(x));

  // --- indicateurs ---
  const precs = analysees.map(({ p, v }) => p.analyse.precision[c(v)]).filter((x) => x != null);
  const moitie = Math.floor(precs.length / 2);
  const tendance = precs.length >= 10 ? moy(precs.slice(moitie)) - moy(precs.slice(0, moitie)) : null;
  const vnd = { v: 0, n: 0, d: 0 };
  lignes.forEach(({ v }) => vnd[v.issue]++);
  const gaffesParPartie = moy(analysees.map(({ p, v }) => p.analyse.comptes[c(v)].gaffe + p.analyse.comptes[c(v)].manque));
  const erreursParPartie = moy(analysees.map(({ p, v }) => p.analyse.comptes[c(v)].erreur));

  // --- phases ---
  const ph = { ouverture: [], milieu: [], finale: [] };
  analysees.forEach(({ p, v }) => {
    const a = p.analyse.avancees?.[c(v)];
    if (!a) return;
    for (const k of Object.keys(ph)) if (a.phases[k] != null) ph[k].push(a.phases[k]);
  });
  const phases = Object.fromEntries(Object.entries(ph).map(([k, l]) => [k, moy(l)]));
  const faible = Object.entries(phases).filter(([, x]) => x != null).sort((a, b) => a[1] - b[1])[0];

  // --- temps ---
  let tMoy = [], tFautes = [], fz = 0, ft = 0;
  analysees.forEach(({ p, v }) => {
    const t = p.analyse.avancees?.[c(v)]?.temps;
    if (!t) return;
    if (t.moyen != null) tMoy.push(t.moyen);
    if (t.surFautes != null) tFautes.push(t.surFautes);
    fz += t.fautesZeitnot; ft += t.fautes;
  });

  // --- ouvertures ---
  const ouv = new Map();
  lignes.forEach(({ p, v }) => {
    const k = `${v.couleur}|${famille(nomOuverture(p))}`;
    const o = ouv.get(k) || { couleur: v.couleur, nom: famille(nomOuverture(p)), n: 0, v: 0, nl: 0, d: 0, prec: [] };
    o.n++; o[v.issue === 'n' ? 'nl' : v.issue]++;
    const pr = p.analyse?.precision?.[c(v)];
    if (pr != null) o.prec.push(pr);
    ouv.set(k, o);
  });
  const tableOuv = (coul) => [...ouv.values()].filter((o) => o.couleur === coul).sort((a, b) => b.n - a.n).slice(0, 8).map((o) => {
    const score = (o.v + o.nl / 2) / o.n;
    return `<tr><td>${esc(o.nom)}</td><td class="n">${o.n}</td>
      <td><div class="barre-vnd mini"><span style="width:${(100 * o.v) / o.n}%;background:var(--victoire)"></span><span style="width:${(100 * o.nl) / o.n}%;background:var(--nulle)"></span><span style="width:${(100 * o.d) / o.n}%;background:var(--defaite)"></span></div></td>
      <td class="n ${score >= 0.55 ? 'bon' : score <= 0.4 ? 'mauvais' : ''}">${Math.round(score * 100)} %</td><td class="n">${f1(moy(o.prec))}</td></tr>`;
  }).join('');

  // --- profil d'erreurs ---
  const profil = {};
  for (const k of Object.keys(CAT)) profil[k] = moy(analysees.map(({ p, v }) => p.analyse.comptes[c(v)][k] || 0)) || 0;

  // --- adversaires plus forts / plus faibles ---
  const ecartElo = (sens) => {
    const l = lignes.filter(({ v }) => v.eloAdv && v.monElo && (sens > 0 ? v.eloAdv > v.monElo + 50 : v.eloAdv < v.monElo - 50));
    return l.length ? { n: l.length, score: (l.filter(({ v }) => v.issue === 'v').length + l.filter(({ v }) => v.issue === 'n').length / 2) / l.length } : null;
  };
  const plusForts = ecartElo(1), plusFaibles = ecartElo(-1);

  // --- meilleures / pires parties ---
  const triees = analysees.filter(({ p, v }) => p.analyse.precision[c(v)] != null).sort((a, b) => b.p.analyse.precision[c(b.v)] - a.p.analyse.precision[c(a.v)]);
  const lienPartie = ({ p, v }) => `<a class="lien-partie" href="#/partie/${esc(p.id)}"><span class="res-mini ${v.issue}">${{ v: '+', d: '−', n: '½' }[v.issue]}</span>
    ${esc(v.adv)} <span class="discret">${new Date(p.end_time * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span>
    <b>${f1(p.analyse.precision[c(v)])}</b></a>`;

  const nbNonAnalysees = toutes.filter((p) => !p.analyse).length;
  vue.innerHTML = `
  <div class="entete-page">
    <h1>Statistiques</h1>
    <div class="filtres-stats">
      <select id="st-cadence"><option value="">Toutes cadences</option>${cadences.map((k) => `<option value="${k}" ${filtres.cadence === k ? 'selected' : ''}>${CADENCES[k] || k}</option>`).join('')}</select>
      <select id="st-periode">${[['30', '30 derniers jours'], ['90', '3 derniers mois'], ['365', '12 derniers mois'], ['tout', 'Tout l’historique']].map(([k, l]) => `<option value="${k}" ${filtres.periode === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    </div>
  </div>
  ${nbNonAnalysees ? `<div class="bandeau-info">${nbNonAnalysees} partie${nbNonAnalysees > 1 ? 's' : ''} pas encore analysée${nbNonAnalysees > 1 ? 's' : ''} : les statistiques de précision ne portent que sur les parties analysées.
    <button class="bouton petit" id="st-tout">Analyser tout l'historique</button></div>` : ''}
  <section class="stats">
    <div class="stat"><div class="lib">Parties</div><div class="val">${lignes.length}</div><div class="sous">${analysees.length} analysées · ${vnd.v} V · ${vnd.n} N · ${vnd.d} D</div></div>
    <div class="stat"><div class="lib">Précision moyenne</div><div class="val">${f1(moy(precs))}</div>
      <div class="sous">${tendance == null ? 'tendance : pas assez de parties' : `tendance : <span class="${tendance >= 0 ? 'hausse' : 'baisse'}">${tendance >= 0 ? '▲ +' : '▼ '}${nf1.format(tendance)}</span>`}</div></div>
    <div class="stat"><div class="lib">Gaffes + manqués / partie</div><div class="val">${f1(gaffesParPartie)}</div><div class="sous">erreurs : ${f1(erreursParPartie)} par partie</div></div>
    <div class="stat"><div class="lib">Point faible</div><div class="val" style="font-size:20px">${faible ? { ouverture: 'Ouverture', milieu: 'Milieu de partie', finale: 'Finale' }[faible[0]] : '—'}</div>
      <div class="sous">${faible ? `précision ${f1(faible[1])} dans cette phase` : ''}</div></div>
  </section>
  <div class="grille-stats">
    <div class="carte bloc"><h3>Précision partie par partie <span class="discret">(ligne : moyenne sur 10 parties)</span></h3><div id="st-prec"></div></div>
    <div class="carte bloc"><h3>Classement ${filtres.cadence ? (CADENCES[filtres.cadence] || '').toLowerCase() : ''}</h3><div id="st-elo"></div></div>
    <div class="carte bloc"><h3>Précision par phase de jeu</h3>
      ${['ouverture', 'milieu', 'finale'].map((k) => `<div class="barre-phase"><span class="lib-phase">${{ ouverture: 'Ouverture', milieu: 'Milieu', finale: 'Finale' }[k]}</span>
        <div class="piste"><div class="rempli" style="width:${phases[k] ?? 0}%"></div></div><b>${f1(phases[k])}</b></div>`).join('')}
      <p class="discret petit-texte">Ouverture = 10 premiers coups ; finale = peu de pièces restantes. Les coups théoriques ne comptent pas.</p>
    </div>
    <div class="carte bloc"><h3>Gestion du temps</h3>
      <div class="kv"><span>Temps moyen par coup</span><b>${tMoy.length ? nf1.format(moy(tMoy)) + ' s' : '—'}</b></div>
      <div class="kv"><span>Temps moyen sur tes fautes</span><b>${tFautes.length ? nf1.format(moy(tFautes)) + ' s' : '—'}</b></div>
      <div class="kv"><span>Fautes commises en zeitnot</span><b>${ft ? Math.round((100 * fz) / ft) + ' %' : '—'}</b></div>
      <p class="discret petit-texte">${tMoy.length && tFautes.length ? (moy(tFautes) < moy(tMoy) * 0.8 ? 'Tes fautes arrivent surtout sur des coups joués vite : prends quelques secondes de vérification (pièces en prise, échecs, prises).' : 'Tes fautes ne viennent pas d’un jeu trop rapide : elles sont plutôt de calcul ou de compréhension.') : ''}
      Zeitnot = moins de 10 % du temps initial (30 s minimum).</p>
    </div>
    <div class="carte bloc"><h3>Tes ouvertures avec les blancs</h3><table class="table-ouv"><tr class="entete"><td>Ouverture</td><td class="n">Parties</td><td>Résultats</td><td class="n">Score</td><td class="n">Préc.</td></tr>${tableOuv('w') || '<tr><td colspan="5" class="discret">—</td></tr>'}</table></div>
    <div class="carte bloc"><h3>Tes ouvertures avec les noirs</h3><table class="table-ouv"><tr class="entete"><td>Ouverture</td><td class="n">Parties</td><td>Résultats</td><td class="n">Score</td><td class="n">Préc.</td></tr>${tableOuv('b') || '<tr><td colspan="5" class="discret">—</td></tr>'}</table></div>
    <div class="carte bloc"><h3>Ton profil de coups <span class="discret">(moyenne par partie)</span></h3>
      ${Object.keys(CAT).filter((k) => !CAT[k].horsBilan).map((k) => `<div class="barre-phase"><span class="lib-phase">${iconeCat(k)} ${esc(CAT[k].nom)}</span>
        <div class="piste"><div class="rempli" style="width:${Math.min(100, profil[k] * 4)}%;background:${CAT[k].couleur}"></div></div><b>${nf1.format(profil[k])}</b></div>`).join('')}
    </div>
    <div class="carte bloc"><h3>Face aux adversaires</h3>
      <div class="kv"><span>Plus forts (+50 Elo)</span><b>${plusForts ? `${Math.round(plusForts.score * 100)} % de score (${plusForts.n})` : '—'}</b></div>
      <div class="kv"><span>Plus faibles (−50 Elo)</span><b>${plusFaibles ? `${Math.round(plusFaibles.score * 100)} % de score (${plusFaibles.n})` : '—'}</b></div>
      <h3 style="margin-top:14px">Tes meilleures parties</h3>${triees.slice(0, 4).map(lienPartie).join('') || '<div class="discret">—</div>'}
      <h3 style="margin-top:14px">À revoir en priorité</h3>${triees.slice(-4).reverse().map(lienPartie).join('') || '<div class="discret">—</div>'}
    </div>
  </div>`;

  courbe(vue.querySelector('#st-prec'), analysees.filter(({ p, v }) => p.analyse.precision[c(v)] != null).map(({ p, v }) => ({
    y: p.analyse.precision[c(v)], id: p.id,
    titre: `${v.adv} · ${new Date(p.end_time * 1000).toLocaleDateString('fr-FR')} · ${nf1.format(p.analyse.precision[c(v)])}`,
  })), { min: 0, max: 100, moyenne: 10, onClic: (pt) => { location.hash = '#/partie/' + pt.id; } });
  const cad = filtres.cadence || 'rapid';
  courbe(vue.querySelector('#st-elo'), lignes.filter(({ p, v }) => p.time_class === cad && v.monElo).map(({ p, v }) => ({
    y: v.monElo, id: p.id, titre: `${v.monElo} · ${new Date(p.end_time * 1000).toLocaleDateString('fr-FR')}`,
  })), { couleur: '#749bbf', onClic: (pt) => { location.hash = '#/partie/' + pt.id; } });

  vue.querySelector('#st-cadence').onchange = (e) => { filtres.cadence = e.target.value; vueStatistiques(vue, ctx); };
  vue.querySelector('#st-periode').onchange = (e) => { filtres.periode = e.target.value; vueStatistiques(vue, ctx); };
  vue.querySelector('#st-tout')?.addEventListener('click', async () => {
    const r = await ctx.api('/api/analyser-tout', { method: 'POST' });
    ctx.toast('Analyse de l’historique', `${r.ajoutees} parties ajoutées à la file (environ ${Math.ceil(r.ajoutees * 20 / 60)} min).`);
  });
}
