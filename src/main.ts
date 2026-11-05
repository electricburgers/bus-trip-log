import './style.css';
import { createTripStore } from './lib/storage';
import { mountApp } from './ui/app';
import { deliver, exportTrip } from './ui/exporter';
import { bootPwa } from './ui/pwa';
import { initTheme } from './ui/theme';

const root = document.getElementById('app');
if (!root) throw new Error('Missing #app element');

await mountApp(root, {
  store: createTripStore(),
  now: () => new Date(),
  storage: window.localStorage,
  exportTrip,
  deliver,
  theme: initTheme({ storage: window.localStorage, doc: document, matchMedia: (q) => window.matchMedia(q) }),
});

void bootPwa({
  window,
  navigator,
  document,
  register: import.meta.env.PROD,
  reload: () => window.location.reload(),
});
