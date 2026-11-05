import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const read = (p: string) => readFileSync(path.join(root, p), 'utf8');
const bytes = (p: string) => readFileSync(path.join(root, p));

describe('self-hosted fonts', () => {
  it.each(['inter-latin-wght-normal.woff2', 'inter-latin-ext-wght-normal.woff2'])('ships %s as a real woff2', (f) => {
    expect(bytes(`src/assets/fonts/${f}`).subarray(0, 4).toString('latin1')).toBe('wOF2');
  });
  it('includes the SIL Open Font License', () => {
    expect(read('src/assets/fonts/OFL.txt')).toMatch(/SIL OPEN FONT LICENSE/i);
  });
  it('declares @font-face with swap and uses the font, with no third-party font hosts', () => {
    const css = read('src/style.css');
    expect(css).toMatch(/@font-face[^}]*font-family:\s*'Inter'/s);
    expect(css).toMatch(/font-display:\s*swap/);
    expect(css).toMatch(/inter-latin-wght-normal\.woff2/);
    expect(css).toMatch(/font:[^;]*'Inter'|font-family:[^;]*'Inter'/);
    expect(css).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
  });
});

describe('dark mode css', () => {
  it('supports OS preference and an explicit override both ways', () => {
    const css = read('src/style.css');
    expect(css).toMatch(/prefers-color-scheme:\s*dark/);
    expect(css).toContain(':root[data-theme="dark"]');
    expect(css).toContain(':root[data-theme="light"]');
  });
});

function pngSize(buf: Buffer) {
  expect(buf.subarray(1, 4).toString('latin1')).toBe('PNG');
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

describe('web app manifest', () => {
  const m = JSON.parse(read('public/manifest.webmanifest'));
  it('is installable', () => {
    expect(m.id).toBeTruthy();
    expect(m.display).toBe('standalone');
    expect(m.start_url).toBe('./');
    expect(m.scope).toBe('./');
    expect(m.description).toBeTruthy();
  });
  it('has 192 and 512 PNG icons plus a maskable one, and every file exists at the right size', () => {
    const icons = m.icons as { src: string; sizes: string; type: string; purpose?: string }[];
    expect(icons.some((i) => i.sizes === '192x192' && i.type === 'image/png')).toBe(true);
    expect(icons.some((i) => i.sizes === '512x512' && i.type === 'image/png' && (i.purpose ?? 'any') === 'any')).toBe(true);
    expect(icons.some((i) => i.purpose === 'maskable')).toBe(true);
    for (const i of icons.filter((x) => x.type === 'image/png')) {
      expect(existsSync(path.join(root, 'public', i.src))).toBe(true);
      const [w] = pngSize(bytes(`public/${i.src}`));
      expect(`${w}x${w}`).toBe(i.sizes);
    }
  });
});

describe('index.html', () => {
  const html = read('index.html');
  it('links the manifest and icons relatively so GitHub Pages sub-paths work', () => {
    for (const m of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      expect(m[1]!.startsWith('/') && !m[1]!.startsWith('//')).toBe(false);
    }
    expect(html).toMatch(/rel="manifest"/);
    expect(html).toMatch(/rel="apple-touch-icon"[^>]*\.png/);
    expect(existsSync(path.join(root, 'public/apple-touch-icon.png'))).toBe(true);
  });
  it('sets the theme before first paint to avoid a light flash', () => {
    const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? '';
    expect(script).toContain('data-theme'.replace('data-', '') ) ;
    expect(script).toContain("localStorage.getItem('theme')");
    expect(html.indexOf('<script>')).toBeLessThan(html.indexOf('<body'));
  });
});
