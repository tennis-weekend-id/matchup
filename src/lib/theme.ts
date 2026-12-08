export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'matchup_theme_v1';
export const LIGHT_THEME_COLOR = '#f8fafc';
export const DARK_THEME_COLOR = '#020617';

export function parseThemePreference(raw: string | null | undefined): ThemePreference {
  if (raw === 'light' || raw === 'dark' || raw === 'system') {
    return raw;
  }
  return 'system';
}

export function resolveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean
): ResolvedTheme {
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'light';
  return systemPrefersDark ? 'dark' : 'light';
}

export function getNextQuickTheme(currentResolved: ResolvedTheme): ThemePreference {
  return currentResolved === 'dark' ? 'light' : 'dark';
}

/**
 * Resolves the `content` value for a `<meta name="theme-color">` tag given
 * its `media` attribute and the active theme state.
 */
export function getThemeColorForMedia(
  preference: ThemePreference,
  resolvedTheme: ResolvedTheme,
  media: string | null | undefined
): string {
  if (preference === 'system') {
    return media && media.includes('dark') ? DARK_THEME_COLOR : LIGHT_THEME_COLOR;
  }
  return resolvedTheme === 'dark' ? DARK_THEME_COLOR : LIGHT_THEME_COLOR;
}

/**
 * Resolves the `<meta name="color-scheme">` content value so OS chrome adapts
 * on system mode while respecting explicit in-app theme overrides.
 */
export function getColorSchemeMetaContent(
  preference: ThemePreference,
  resolvedTheme: ResolvedTheme
): string {
  return preference === 'system' ? 'light dark' : resolvedTheme;
}

/**
 * Synchronizes root theme classes, `color-scheme`, and `theme-color` meta tags
 * across browsers and installed PWAs.
 */
export function applyThemeToDocument(
  preference: ThemePreference,
  resolvedTheme: ResolvedTheme,
  doc: Document = document
): void {
  const root = doc.documentElement;
  root.classList.toggle('dark', resolvedTheme === 'dark');
  root.classList.toggle('light', resolvedTheme === 'light');
  root.style.colorScheme = resolvedTheme;

  const colorSchemeMeta = doc.querySelector('meta[name="color-scheme"]');
  if (colorSchemeMeta) {
    colorSchemeMeta.setAttribute(
      'content',
      getColorSchemeMetaContent(preference, resolvedTheme)
    );
  }

  const themeMetas = doc.querySelectorAll('meta[name="theme-color"]');
  for (const meta of themeMetas) {
    meta.setAttribute(
      'content',
      getThemeColorForMedia(
        preference,
        resolvedTheme,
        meta.getAttribute('media')
      )
    );
  }
}
