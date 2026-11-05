import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextPreference, parsePreference, resolveTheme, themeLabel, THEME_COLORS } from '../src/lib/theme';
import { initTheme } from '../src/ui/theme';

describe('theme logic', () => {
  it('falls back to system for anything unknown', () => {
    expect(parsePreference(null)).toBe('system');
    expect(parsePreference('purple')).toBe('system');
    expect(parsePreference('dark')).toBe('dark');
    expect(parsePreference('light')).toBe('light');
  });

  it('resolves system by the OS setting and honors an explicit choice', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('cycles system -> light -> dark -> system', () => {
    expect(nextPreference('system')).toBe('light');
    expect(nextPreference('light')).toBe('dark');
    expect(nextPreference('dark')).toBe('system');
  });

  it('has a label and a browser-bar color for each state', () => {
    expect(themeLabel('system')).toMatch(/auto/i);
    expect(themeLabel('light')).toMatch(/light/i);
    expect(themeLabel('dark')).toMatch(/dark/i);
    expect(THEME_COLORS.light).not.toBe(THEME_COLORS.dark);
  });
});

function fakeMedia(initial: boolean) {
  const listeners = new Set<() => void>();
  const mq = {
    matches: initial,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  return { mq, flip: (v: boolean) => ((mq.matches = v), listeners.forEach((f) => f())) , listeners };
}

describe('theme controller', () => {
  let meta: HTMLMetaElement;
  beforeEach(() => {
    document.head.innerHTML = '<meta name="theme-color" content="#f5a000">';
    meta = document.querySelector('meta[name="theme-color"]')!;
    delete document.documentElement.dataset.theme;
    window.localStorage.clear();
  });

  it('applies the saved preference on startup', () => {
    window.localStorage.setItem('theme', 'dark');
    const m = fakeMedia(false);
    const t = initTheme({ storage: window.localStorage, doc: document, matchMedia: () => m.mq });
    expect(t.preference()).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(meta.content).toBe(THEME_COLORS.dark);
  });

  it('follows the OS while on system, live', () => {
    const m = fakeMedia(false);
    initTheme({ storage: window.localStorage, doc: document, matchMedia: () => m.mq });
    expect(document.documentElement.dataset.theme).toBe('light');
    m.flip(true);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(meta.content).toBe(THEME_COLORS.dark);
  });

  it('ignores OS changes once you pick a theme, and remembers the pick', () => {
    const m = fakeMedia(false);
    const t = initTheme({ storage: window.localStorage, doc: document, matchMedia: () => m.mq });
    expect(t.cycle()).toBe('light');
    expect(t.cycle()).toBe('dark');
    expect(window.localStorage.getItem('theme')).toBe('dark');
    m.flip(false);
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('survives storage that throws', () => {
    const broken = { getItem: vi.fn(() => { throw new Error('denied'); }), setItem: vi.fn(() => { throw new Error('denied'); }) } as unknown as Storage;
    const t = initTheme({ storage: broken, doc: document, matchMedia: () => fakeMedia(true).mq });
    expect(t.preference()).toBe('system');
    expect(() => t.cycle()).not.toThrow();
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
