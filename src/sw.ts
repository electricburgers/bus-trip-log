import { handleActivate, handleFetch, handleInstall, type SwEnv } from './lib/sw-core';

// Replaced at build time by plugins/sw-build.ts.
declare const __PRECACHE__: string[];
declare const __VERSION__: string;

interface ExtendableEvent extends Event {
  waitUntil(p: Promise<unknown>): void;
}
interface FetchEventLike extends ExtendableEvent {
  request: Request;
  respondWith(r: Promise<Response> | Response): void;
}
interface MessageEventLike extends Event {
  data: { type?: string } | null;
}
const sw = self as unknown as {
  registration: { scope: string };
  addEventListener(type: string, fn: (e: never) => void): void;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
};

const env: SwEnv = {
  caches,
  fetch: (r) => fetch(r),
  scope: sw.registration.scope,
  version: __VERSION__,
  precache: __PRECACHE__,
};

// No automatic skipWaiting: the page shows "Update" and sends SKIP_WAITING, so a new
// version never swaps in underneath someone who is in the middle of a trip.
sw.addEventListener('install', (e: ExtendableEvent) => e.waitUntil(handleInstall(env)));
sw.addEventListener('activate', (e: ExtendableEvent) => e.waitUntil(handleActivate(env).then(() => sw.clients.claim())));
sw.addEventListener('message', (e: MessageEventLike) => {
  if (e.data?.type === 'SKIP_WAITING') void sw.skipWaiting();
});
sw.addEventListener('fetch', (e: FetchEventLike) => {
  const pending = handleFetch(env, e.request, (p) => e.waitUntil(p));
  e.respondWith(pending.then((r) => r ?? fetch(e.request)));
});
