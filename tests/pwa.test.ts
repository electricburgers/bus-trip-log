import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createBanner } from '../src/ui/banner';
import { bootPwa, registerPwa, requestPersistentStorage } from '../src/ui/pwa';

class FakeWorker extends EventTarget {
  state = 'installing';
  postMessage = vi.fn();
  set(state: string) {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}
class FakeRegistration extends EventTarget {
  installing: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
}
class FakeContainer extends EventTarget {
  controller: object | null = null;
  reg = new FakeRegistration();
  register = vi.fn(async () => this.reg);
}

describe('registerPwa', () => {
  let sw: FakeContainer;
  const onOfflineReady = vi.fn();
  const onUpdateReady = vi.fn();
  const reload = vi.fn();
  beforeEach(() => {
    sw = new FakeContainer();
    onOfflineReady.mockClear();
    onUpdateReady.mockClear();
    reload.mockClear();
  });
  const go = () => registerPwa({ serviceWorker: sw as unknown as ServiceWorkerContainer, onOfflineReady, onUpdateReady, reload });

  it('registers the relative service worker file', async () => {
    await go();
    expect(sw.register).toHaveBeenCalledWith('./sw.js');
  });

  it('says it is ready for offline after the very first install', async () => {
    await go();
    const w = new FakeWorker();
    sw.reg.installing = w;
    sw.reg.dispatchEvent(new Event('updatefound'));
    w.set('installed');
    expect(onOfflineReady).toHaveBeenCalledTimes(1);
    expect(onUpdateReady).not.toHaveBeenCalled();
  });

  it('offers an update when a new version is installed under an existing one, and applies it on request', async () => {
    sw.controller = {};
    await go();
    const w = new FakeWorker();
    sw.reg.installing = w;
    sw.reg.waiting = w;
    sw.reg.dispatchEvent(new Event('updatefound'));
    w.set('installed');
    expect(onUpdateReady).toHaveBeenCalledTimes(1);
    expect(onOfflineReady).not.toHaveBeenCalled();
    onUpdateReady.mock.calls[0]![0]();
    expect(w.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    sw.dispatchEvent(new Event('controllerchange'));
    sw.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('offers the update right away if one was already waiting', async () => {
    sw.controller = {};
    sw.reg.waiting = new FakeWorker();
    await go();
    expect(onUpdateReady).toHaveBeenCalledTimes(1);
  });

  it('does not throw when registration fails', async () => {
    sw.register.mockRejectedValue(new Error('nope'));
    await expect(go()).resolves.toBeUndefined();
  });
});

describe('requestPersistentStorage', () => {
  it('asks the browser not to evict saved trips', async () => {
    const persist = vi.fn(async () => true);
    expect(await requestPersistentStorage({ persisted: async () => false, persist })).toBe(true);
    expect(persist).toHaveBeenCalled();
  });
  it('does not ask twice if already persistent', async () => {
    const persist = vi.fn(async () => true);
    expect(await requestPersistentStorage({ persisted: async () => true, persist })).toBe(true);
    expect(persist).not.toHaveBeenCalled();
  });
  it('returns false when unsupported', async () => {
    expect(await requestPersistentStorage(undefined)).toBe(false);
  });
});

describe('banner', () => {
  beforeEach(() => (document.body.innerHTML = ''));

  it('shows a message and an action button, then hides', () => {
    const run = vi.fn();
    const b = createBanner(document);
    b.show('New version ready', { label: 'Update', run });
    const el = document.querySelector<HTMLElement>('[data-banner]')!;
    expect(el.hidden).toBe(false);
    expect(el.textContent).toContain('New version ready');
    el.querySelector<HTMLButtonElement>('button')!.click();
    expect(run).toHaveBeenCalled();
    b.hide();
    expect(el.hidden).toBe(true);
  });

  it('is announced politely to screen readers', () => {
    createBanner(document).show('hi');
    expect(document.querySelector('[data-banner]')!.getAttribute('aria-live')).toBe('polite');
  });
});

describe('bootPwa', () => {
  it('shows an offline notice and clears it when the connection returns', async () => {
    document.body.innerHTML = '';
    const sw = new FakeContainer();
    const win = new EventTarget() as unknown as Window;
    await bootPwa({ window: win, navigator: { serviceWorker: sw, onLine: false } as unknown as Navigator, document, register: true, reload: vi.fn() });
    const el = document.querySelector<HTMLElement>('[data-banner]')!;
    expect(el.hidden).toBe(false);
    expect(el.textContent).toMatch(/offline/i);
    (win as unknown as EventTarget).dispatchEvent(new Event('online'));
    expect(el.hidden).toBe(true);
    (win as unknown as EventTarget).dispatchEvent(new Event('offline'));
    expect(el.hidden).toBe(false);
  });

  it('skips the service worker when register is false (dev server)', async () => {
    const sw = new FakeContainer();
    await bootPwa({ window: new EventTarget() as unknown as Window, navigator: { serviceWorker: sw, onLine: true } as unknown as Navigator, document, register: false, reload: vi.fn() });
    expect(sw.register).not.toHaveBeenCalled();
  });
});
