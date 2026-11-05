/**
 * Service worker logic, kept free of browser globals (everything comes in through `env`)
 * so it can be unit tested. src/sw.ts is the thin glue that wires it to the real worker.
 *
 * Strategy, chosen so the app opens instantly with no signal:
 *  - Every built file is precached at install, in a cache named for the build's content hash.
 *  - Page loads are answered from the cached app shell (no network wait).
 *  - Hashed/precached files are cache-first (their names change when their content does).
 *  - Anything else same-origin is stale-while-revalidate.
 *  - A new build installs beside the old one; the page offers an "Update" button.
 */
export const CACHE_PREFIX = 'bus-trip-log-';
export const cacheName = (version: string) => `${CACHE_PREFIX}${version}`;

export interface SwEnv {
  caches: CacheStorage;
  fetch: (request: Request) => Promise<Response>;
  /** Absolute URL of the app folder, e.g. https://user.github.io/bus-trip-log/ */
  scope: string;
  version: string;
  /** Paths relative to scope; './' is the app shell. */
  precache: string[];
}

/** Files (relative to the build folder) -> sorted, de-duplicated precache entries. */
export function buildPrecacheList(files: string[]): string[] {
  const out = new Set<string>(['./']);
  for (const f of files) {
    const name = f.replace(/\\/g, '/').replace(/^\.?\//, '');
    const base = name.split('/').pop() ?? '';
    if (base.startsWith('.') || name.endsWith('.map') || name === 'sw.js') continue;
    out.add(name === 'index.html' ? './' : name);
  }
  return [...out].sort();
}

export type Strategy = 'ignore' | 'app-shell' | 'cache-first' | 'stale-while-revalidate';

export function strategyFor(req: { url: string; method: string; mode: string }, scope: string, precached: ReadonlySet<string>): Strategy {
  if (req.method !== 'GET') return 'ignore';
  const url = new URL(req.url);
  if (url.origin !== new URL(scope).origin) return 'ignore';
  if (req.mode === 'navigate') return 'app-shell';
  url.search = '';
  url.hash = '';
  return precached.has(url.href) ? 'cache-first' : 'stale-while-revalidate';
}

const absolute = (env: SwEnv) => env.precache.map((p) => new URL(p, env.scope).href);

export async function handleInstall(env: SwEnv): Promise<void> {
  const cache = await env.caches.open(cacheName(env.version));
  // Downloads run in parallel; one failure rejects, so a half-downloaded build never activates.
  await Promise.all(
    absolute(env).map(async (url) => {
      const res = await env.fetch(new Request(url, { cache: 'reload' }));
      if (!res.ok) throw new Error(`Could not precache ${url} (${res.status})`);
      await cache.put(url, res);
    }),
  );
}

export async function handleActivate(env: SwEnv): Promise<void> {
  const keep = cacheName(env.version);
  const names = await env.caches.keys();
  await Promise.all(names.filter((n) => n.startsWith(CACHE_PREFIX) && n !== keep).map((n) => env.caches.delete(n)));
}

const cacheable = (res: Response) => res.ok && (res.type === 'basic' || res.type === 'default');

/** Returns null when the browser should handle the request itself. */
export async function handleFetch(env: SwEnv, request: Request, waitUntil: (p: Promise<unknown>) => void): Promise<Response | null> {
  const strategy = strategyFor(request, env.scope, new Set(absolute(env)));
  if (strategy === 'ignore') return null;
  const cache = await env.caches.open(cacheName(env.version));

  if (strategy === 'app-shell') {
    return (await cache.match(env.scope)) ?? env.fetch(request);
  }

  const hit = await cache.match(request.url);
  const fromNetwork = () =>
    env.fetch(request).then(async (res) => {
      if (cacheable(res)) await cache.put(request.url, res.clone());
      return res;
    });

  if (strategy === 'cache-first') return hit ?? fromNetwork();

  const refresh = fromNetwork();
  waitUntil(refresh.catch(() => undefined));
  return hit ?? refresh;
}
