// Démarrage de l'app iPhone : mode hors ligne, « serveur » local dans le téléphone, puis l'interface habituelle.
import { demarrerServeurLocal } from './serveur-local.js';

document.documentElement.classList.add('iphone');

// mode hors ligne : tous les fichiers de l'app sont gardés dans le téléphone (sw.js)
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register(new URL('../sw.js', import.meta.url)).catch((e) => console.warn('Mode hors ligne indisponible :', e.message));
}

const vue = document.querySelector('#vue');
try {
  window.serveurLocal = await demarrerServeurLocal();
} catch (e) {
  vue.innerHTML = `<div class="chargement"><h2>Démarrage impossible</h2><p class="discret">${String(e.message).replace(/[<>&]/g, '')}</p>
    <button class="bouton principal" onclick="location.reload()">Réessayer</button></div>`;
  throw e;
}
await import('../app.js');

// Problèmes : l'échiquier et ses boutons doivent tenir en entier entre la barre du haut et celle du bas,
// quelle que soit la hauteur réellement disponible (Dynamic Island, barre de Safari, taille du texte…).
function ajusterEchiquier() {
  const colonne = document.querySelector('.problemes .colonne-plateau');
  if (!colonne) return;
  colonne.style.maxWidth = '';
  const cadre = colonne.querySelector('.cadre');
  const nav = document.querySelector('.nav');
  const actions = document.querySelector('.pb-actions');
  if (!cadre || !nav) return;
  const hauteur = window.visualViewport?.height || window.innerHeight;
  const haut = cadre.getBoundingClientRect().top + window.scrollY;          // position de l'échiquier dans la page
  const bas = nav.getBoundingClientRect().height + (actions?.getBoundingClientRect().height || 0) + 28;
  const place = Math.floor(hauteur - haut - bas);                            // hauteur disponible pour le cadre
  const largeur = colonne.getBoundingClientRect().width;
  if (place < largeur) colonne.style.maxWidth = `${Math.max(240, place)}px`;
}
let attente = null;
const planifier = () => { clearTimeout(attente); attente = setTimeout(ajusterEchiquier, 60); };
new MutationObserver(planifier).observe(document.querySelector('#vue'), { childList: true, subtree: true });
window.addEventListener('resize', planifier);
window.visualViewport?.addEventListener('resize', planifier);
