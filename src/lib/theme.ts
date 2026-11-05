export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_KEY = 'theme';

/** Browser/status-bar colors (the amber header in light, near-black in dark). */
export const THEME_COLORS: Record<ResolvedTheme, string> = { light: '#f5a000', dark: '#141310' };

export function parsePreference(raw: string | null | undefined): ThemePreference {
  return raw === 'light' || raw === 'dark' ? raw : 'system';
}

export function resolveTheme(pref: ThemePreference, systemDark: boolean): ResolvedTheme {
  return pref === 'system' ? (systemDark ? 'dark' : 'light') : pref;
}

const ORDER: ThemePreference[] = ['system', 'light', 'dark'];
export const nextPreference = (pref: ThemePreference): ThemePreference => ORDER[(ORDER.indexOf(pref) + 1) % ORDER.length]!;

const LABELS: Record<ThemePreference, string> = { system: '◐ Auto', light: '☀ Light', dark: '☾ Dark' };
export const themeLabel = (pref: ThemePreference) => LABELS[pref];
