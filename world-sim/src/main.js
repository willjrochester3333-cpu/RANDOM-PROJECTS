// Entry point.
import { App } from './ui/app.js';

const app = new App();
window.__livingWorld = app; // handy for debugging in the console
app.boot().catch((e) => {
  console.error(e);
  const card = document.getElementById('overlay-card');
  if (card) {
    card.innerHTML = `<h1>Something went wrong</h1><p class="lede">${String(e && e.message ? e.message : e)}</p><p>Try reloading the page.</p>`;
    document.getElementById('overlay').hidden = false;
  }
});
