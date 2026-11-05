import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
import type { Plugin } from 'vite';
import { buildPrecacheList } from '../src/lib/sw-core';

async function walk(dir: string, base = dir): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full, base)));
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

/**
 * Runs after the app is built: lists every output file, hashes their contents into a
 * version (so the cache name changes exactly when something changed), and bundles
 * src/sw.ts into <outDir>/sw.js with both baked in.
 */
export async function generateServiceWorker(opts: { outDir: string; entry: string }): Promise<{ precache: string[]; version: string }> {
  const files = (await walk(opts.outDir)).filter((f) => f !== 'sw.js');
  const precache = buildPrecacheList(files);
  const hash = createHash('sha256');
  for (const f of [...files].sort()) {
    hash.update(f);
    hash.update(await readFile(path.join(opts.outDir, f)));
  }
  const version = hash.digest('hex').slice(0, 10);

  const result = await build({
    entryPoints: [opts.entry],
    bundle: true,
    write: false,
    minify: true,
    format: 'iife',
    target: 'es2022',
    define: { __PRECACHE__: JSON.stringify(precache), __VERSION__: JSON.stringify(version) },
  });
  await writeFile(path.join(opts.outDir, 'sw.js'), result.outputFiles[0]!.text);
  return { precache, version };
}

export function serviceWorkerPlugin(): Plugin {
  let outDir = 'dist';
  let root = process.cwd();
  return {
    name: 'bus-trip-log-sw',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
      root = config.root;
    },
    async closeBundle() {
      await generateServiceWorker({ outDir, entry: path.resolve(root, 'src/sw.ts') });
    },
  };
}
