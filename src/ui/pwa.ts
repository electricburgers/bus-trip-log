import { createBanner } from './banner';

export interface RegisterOptions {
  serviceWorker: ServiceWorkerContainer;
  onOfflineReady(): void;
  onUpdateReady(apply: () => void): void;
  reload(): void;
}

/** Register the worker and report the two moments that matter to a driver. */
export async function registerPwa(opts: RegisterOptions): Promise<void> {
  const { serviceWorker: sw } = opts;
  let reg: ServiceWorkerRegistration;
  try {
    reg = await sw.register('./sw.js');
  } catch {
    return; // no offline support, but the app itself still works
  }

  let reloading = false;
  const apply = (worker: ServiceWorker | null) => () => {
    sw.addEventListener('controllerchange', () => {
      if (reloading) return;
      reloading = true;
      opts.reload();
    });
    worker?.postMessage({ type: 'SKIP_WAITING' });
  };

  if (reg.waiting && sw.controller) opts.onUpdateReady(apply(reg.waiting));

  reg.addEventListener('updatefound', () => {
    const worker = reg.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state !== 'installed') return;
      if (sw.controller) opts.onUpdateReady(apply(reg.waiting ?? worker));
      else opts.onOfflineReady();
    });
  });
}

interface StorageLike {
  persisted(): Promise<boolean>;
  persist(): Promise<boolean>;
}

/** Ask the browser to keep saved trips and photos even when the phone is low on space. */
export async function requestPersistentStorage(storage: StorageLike | undefined): Promise<boolean> {
  if (!storage) return false;
  try {
    return (await storage.persisted()) || (await storage.persist());
  } catch {
    return false;
  }
}

export interface BootOptions {
  window: Window;
  navigator: Navigator;
  document: Document;
  /** false on the dev server, where a service worker would just get in the way */
  register: boolean;
  reload(): void;
}

export async function bootPwa(opts: BootOptions): Promise<void> {
  const banner = createBanner(opts.document);
  const offline = () => banner.show('You are offline. Everything still works and is saved on this phone.');
  if (opts.navigator.onLine === false) offline();
  opts.window.addEventListener('offline', offline);
  opts.window.addEventListener('online', () => banner.hide());

  void requestPersistentStorage(opts.navigator.storage);
  if (!opts.register || !('serviceWorker' in opts.navigator)) return;

  await registerPwa({
    serviceWorker: opts.navigator.serviceWorker,
    reload: opts.reload,
    onOfflineReady: () => {
      banner.show('Ready to work offline.');
      setTimeout(() => banner.hide(), 4000);
    },
    onUpdateReady: (apply) => banner.show('A new version is ready.', { label: 'Update', run: apply }),
  });
}
