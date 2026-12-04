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
