import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildPrecacheList,
  cacheName,
  CACHE_PREFIX,
  handleActivate,
  handleFetch,
  handleInstall,
  strategyFor,
  type SwEnv,
} from '../src/lib/sw-core';

const SCOPE = 'https://electricburgers.github.io/bus-trip-log/';

describe('buildPrecacheList', () => {
  it('maps index.html to the app root and drops the service worker, maps and dotfiles', () => {
    const list = buildPrecacheList(['index.html', 'sw.js', 'assets/a-1.js', 'assets/a-1.js.map', '.DS_Store', 'icon.svg', 'assets/a-1.js']);
    expect(list).toEqual(['./', 'assets/a-1.js', 'icon.svg']);
  });
  it('is sorted and stable for the same input in any order', () => {
    expect(buildPrecacheList(['b.css', 'index.html', 'a.js'])).toEqual(buildPrecacheList(['a.js', 'b.css', 'index.html']));
  });
  it('always includes the app root even if index.html is missing', () => {
    expect(buildPrecacheList(['a.js'])).toContain('./');
  });
});

describe('cacheName', () => {
  it('embeds the version under a shared prefix', () => {
    expect(cacheName('abc123')).toBe(`${CACHE_PREFIX}abc123`);
  });
});

describe('strategyFor', () => {
  const pre = new Set([`${SCOPE}`, `${SCOPE}assets/a-1.js`]);
  const req = (url: string, over: Partial<{ method: string; mode: string }> = {}) => ({ url, method: 'GET', mode: 'cors', ...over });

  it('lets the browser handle non-GET and cross-origin requests', () => {
    expect(strategyFor(req(`${SCOPE}x`, { method: 'POST' }), SCOPE, pre)).toBe('ignore');
    expect(strategyFor(req('https://example.com/a.js'), SCOPE, pre)).toBe('ignore');
  });
  it('serves page navigations from the cached app shell', () => {
    expect(strategyFor(req(`${SCOPE}?utm=1`, { mode: 'navigate' }), SCOPE, pre)).toBe('app-shell');
    expect(strategyFor(req(`${SCOPE}index.html`, { mode: 'navigate' }), SCOPE, pre)).toBe('app-shell');
  });
  it('serves precached files cache-first (they are versioned by hash)', () => {
    expect(strategyFor(req(`${SCOPE}assets/a-1.js`), SCOPE, pre)).toBe('cache-first');
  });
  it('refreshes anything else in the background', () => {
    expect(strategyFor(req(`${SCOPE}other.json`), SCOPE, pre)).toBe('stale-while-revalidate');
  });
});

// ---- fakes ----
class FakeCache {
  store = new Map<string, Response>();
  private key = (r: Request | string) => (typeof r === 'string' ? r : r.url);
  async match(r: Request | string) {
    return this.store.get(this.key(r))?.clone();
  }
  async put(r: Request | string, res: Response) {
    this.store.set(this.key(r), res);
  }
}
class FakeCaches {
  caches = new Map<string, FakeCache>();
  async open(name: string) {
    if (!this.caches.has(name)) this.caches.set(name, new FakeCache());
    return this.caches.get(name)!;
  }
  async keys() {
    return [...this.caches.keys()];
  }
  async delete(name: string) {
    return this.caches.delete(name);
  }
  async match(r: Request | string) {
    for (const c of this.caches.values()) {
      const hit = await c.match(r);
      if (hit) return hit;
    }
    return undefined;
  }
}

describe('service worker handlers', () => {
  let caches: FakeCaches;
  let fetchMock: ReturnType<typeof vi.fn>;
  let env: SwEnv;
  const files: Record<string, string> = {
    [SCOPE]: '<html>shell</html>',
    [`${SCOPE}assets/a-1.js`]: 'console.log(1)',
    [`${SCOPE}other.json`]: '{"v":1}',
  };

  beforeEach(() => {
    caches = new FakeCaches();
    fetchMock = vi.fn(async (r: Request | string) => {
      const url = typeof r === 'string' ? r : r.url;
      return url in files ? new Response(files[url]!) : new Response('nope', { status: 404 });
    });
    env = { caches: caches as unknown as CacheStorage, fetch: fetchMock as unknown as SwEnv['fetch'], scope: SCOPE, version: 'v1', precache: ['./', 'assets/a-1.js'] };
  });

  const nav = () => new Request(SCOPE, { method: 'GET' }) as Request;
  const asNav = (url: string) => Object.defineProperty(new Request(url), 'mode', { value: 'navigate' }) as Request;

  it('install stores every precache entry, bypassing the HTTP cache', async () => {
    await handleInstall(env);
    const c = await caches.open(cacheName('v1'));
    expect([...c.store.keys()].sort()).toEqual([SCOPE, `${SCOPE}assets/a-1.js`].sort());
    expect(fetchMock.mock.calls.every(([r]) => (r as Request).cache === 'reload')).toBe(true);
  });

  it('install fails (so the old worker stays) if any file fails to download', async () => {
    env.precache = ['./', 'missing.js'];
    await expect(handleInstall(env)).rejects.toThrow(/missing\.js/);
  });

  it('activate deletes old versions of our caches only', async () => {
    await caches.open(cacheName('v0'));
    await caches.open(cacheName('v1'));
    await caches.open('someone-elses-cache');
    await handleActivate(env);
    expect(await caches.keys()).toEqual([cacheName('v1'), 'someone-elses-cache']);
  });

  it('serves navigations from cache with no network (offline start)', async () => {
    await handleInstall(env);
    fetchMock.mockRejectedValue(new TypeError('offline'));
    const res = await handleFetch(env, asNav(`${SCOPE}?foo=bar`), () => {});
    expect(await res!.text()).toBe('<html>shell</html>');
  });

  it('serves precached assets cache-first without touching the network', async () => {
    await handleInstall(env);
    fetchMock.mockClear();
    const res = await handleFetch(env, new Request(`${SCOPE}assets/a-1.js`), () => {});
    expect(await res!.text()).toBe('console.log(1)');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('stale-while-revalidate: answers from cache, then updates it in the background', async () => {
    await handleInstall(env);
    const c = await caches.open(cacheName('v1'));
    await c.put(`${SCOPE}other.json`, new Response('{"v":0}'));
    const pending: Promise<unknown>[] = [];
    const res = await handleFetch(env, new Request(`${SCOPE}other.json`), (p) => pending.push(p));
    expect(await res!.text()).toBe('{"v":0}');
    await Promise.all(pending);
    expect(await (await c.match(`${SCOPE}other.json`))!.text()).toBe('{"v":1}');
  });

  it('does not cache failed responses', async () => {
    await handleInstall(env);
    const pending: Promise<unknown>[] = [];
    await handleFetch(env, new Request(`${SCOPE}gone.json`), (p) => pending.push(p));
    await Promise.all(pending);
    const c = await caches.open(cacheName('v1'));
    expect(c.store.has(`${SCOPE}gone.json`)).toBe(false);
  });

  it('returns null for requests it should not touch', async () => {
    expect(await handleFetch(env, new Request('https://example.com/x'), () => {})).toBeNull();
    expect(nav).toBeDefined();
  });
});
