// @vitest-environment node
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { generateServiceWorker } from '../plugins/sw-build';

const ENTRY = path.resolve(__dirname, '../src/sw.ts');

async function fixture(files: Record<string, string>) {
  const dir = await mkdtemp(path.join(tmpdir(), 'sw-build-'));
  for (const [name, body] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await writeFile(path.join(dir, name), body);
  }
  return dir;
}

describe('generateServiceWorker', () => {
  it('lists every built file, hashes them into a version, and writes sw.js', async () => {
    const dir = await fixture({ 'index.html': 'x', 'assets/a.js': '1', 'assets/a.js.map': 'm', 'icon.svg': '<svg/>' });
    const { precache, version } = await generateServiceWorker({ outDir: dir, entry: ENTRY });
    expect(precache).toEqual(['./', 'assets/a.js', 'icon.svg']);
    expect(version).toMatch(/^[0-9a-f]{10}$/);
    const sw = await readFile(path.join(dir, 'sw.js'), 'utf8');
    expect(sw).toContain(version);
    expect(sw).toContain('assets/a.js');
  });

  it('changes the version when any file changes, and not otherwise', async () => {
    const a = await generateServiceWorker({ outDir: await fixture({ 'index.html': 'x', 'a.js': '1' }), entry: ENTRY });
    const b = await generateServiceWorker({ outDir: await fixture({ 'index.html': 'x', 'a.js': '1' }), entry: ENTRY });
    const c = await generateServiceWorker({ outDir: await fixture({ 'index.html': 'x', 'a.js': '2' }), entry: ENTRY });
    expect(a.version).toBe(b.version);
    expect(a.version).not.toBe(c.version);
  });

  it('produces a worker that registers its handlers and precaches on install', async () => {
    const dir = await fixture({ 'index.html': '<html/>', 'assets/a.js': '1' });
    const { version } = await generateServiceWorker({ outDir: dir, entry: ENTRY });
    const code = await readFile(path.join(dir, 'sw.js'), 'utf8');

    const handlers: Record<string, (e: unknown) => void> = {};
    const put = vi.fn();
    const scope = 'https://x.test/app/';
    const self = {
      location: { href: `${scope}sw.js` },
      registration: { scope },
      addEventListener: (t: string, fn: (e: unknown) => void) => (handlers[t] = fn),
      skipWaiting: vi.fn(),
      clients: { claim: vi.fn() },
    };
    const caches = { open: async () => ({ put }), keys: async () => [], delete: async () => true };
    vm.runInNewContext(code, { self, caches, fetch: async () => new Response('ok'), Request, Response, URL, console });
    expect(Object.keys(handlers).sort()).toEqual(['activate', 'fetch', 'install', 'message']);

    let work: Promise<unknown> = Promise.resolve();
    handlers.install!({ waitUntil: (p: Promise<unknown>) => (work = p) });
    await work;
    expect(put).toHaveBeenCalledTimes(2);
    expect(put.mock.calls.map(([k]) => k).sort()).toEqual([scope, `${scope}assets/a.js`]);

    handlers.message!({ data: { type: 'SKIP_WAITING' } });
    expect(self.skipWaiting).toHaveBeenCalled();
    expect(version).toMatch(/^[0-9a-f]{10}$/);
  });
});
