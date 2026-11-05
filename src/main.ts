import './style.css';
import { createTripStore } from './lib/storage';
import { mountApp } from './ui/app';
import { deliver, exportTrip } from './ui/exporter';

const root = document.getElementById('app');
if (!root) throw new Error('Missing #app element');

await mountApp(root, {
  store: createTripStore(),
  now: () => new Date(),
  storage: window.localStorage,
  exportTrip,
  deliver,
});

// Offline support after the first visit (production build only).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
