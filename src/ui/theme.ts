import { nextPreference, parsePreference, resolveTheme, themeLabel, THEME_COLORS, THEME_KEY, type ResolvedTheme, type ThemePreference } from '../lib/theme';

export interface ThemeController {
  preference(): ThemePreference;
  resolved(): ResolvedTheme;
  label(): string;
  /** Move to the next choice (Auto -> Light -> Dark), save it, apply it. */
  cycle(): ThemePreference;
}

interface MediaLike {
  matches: boolean;
  addEventListener(type: 'change', fn: () => void): void;
}

export function initTheme(opts: { storage: Storage; doc: Document; matchMedia: (query: string) => MediaLike }): ThemeController {
  const { storage, doc } = opts;
  const mq = opts.matchMedia('(prefers-color-scheme: dark)');

  const read = (): ThemePreference => {
    try {
      return parsePreference(storage.getItem(THEME_KEY));
    } catch {
      return 'system';
    }
  };
  let pref = read();

  const resolved = () => resolveTheme(pref, mq.matches);
  const apply = () => {
    const theme = resolved();
    doc.documentElement.dataset.theme = theme;
    doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme]);
  };
  apply();
  mq.addEventListener('change', () => pref === 'system' && apply());

  return {
    preference: () => pref,
    resolved,
    label: () => themeLabel(pref),
    cycle() {
      pref = nextPreference(pref);
      try {
        storage.setItem(THEME_KEY, pref);
      } catch {
        /* private mode: the choice just lasts for this visit */
      }
      apply();
      return pref;
    },
  };
}
