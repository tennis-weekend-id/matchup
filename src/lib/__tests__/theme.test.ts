import { describe, expect, it } from 'vitest';
import {
  DARK_THEME_COLOR,
  LIGHT_THEME_COLOR,
  applyThemeToDocument,
  getColorSchemeMetaContent,
  getNextQuickTheme,
  getThemeColorForMedia,
  parseThemePreference,
  resolveTheme,
} from '../theme';

function createMockDocument() {
  const classes = new Set<string>();
  const colorSchemeMeta = {
    attrs: new Map<string, string>([['content', 'light dark']]),
    getAttribute(name: string) {
      return this.attrs.get(name) ?? null;
    },
    setAttribute(name: string, value: string) {
      this.attrs.set(name, value);
    },
  };
  const lightThemeMeta = {
    attrs: new Map<string, string>([
      ['media', '(prefers-color-scheme: light)'],
      ['content', LIGHT_THEME_COLOR],
    ]),
    getAttribute(name: string) {
      return this.attrs.get(name) ?? null;
    },
    setAttribute(name: string, value: string) {
      this.attrs.set(name, value);
    },
  };
  const darkThemeMeta = {
    attrs: new Map<string, string>([
      ['media', '(prefers-color-scheme: dark)'],
      ['content', DARK_THEME_COLOR],
    ]),
    getAttribute(name: string) {
      return this.attrs.get(name) ?? null;
    },
    setAttribute(name: string, value: string) {
      this.attrs.set(name, value);
    },
  };

  const doc = {
    documentElement: {
      classList: {
        toggle(name: string, force?: boolean) {
          if (force) {
            classes.add(name);
          } else {
            classes.delete(name);
          }
          return classes.has(name);
        },
        contains(name: string) {
          return classes.has(name);
        },
      },
      style: {
        colorScheme: '',
      },
    },
    querySelector(selector: string) {
      return selector === 'meta[name="color-scheme"]' ? colorSchemeMeta : null;
    },
    querySelectorAll(selector: string) {
      return selector === 'meta[name="theme-color"]'
        ? [lightThemeMeta, darkThemeMeta]
        : [];
    },
  };

  return { doc, classes, colorSchemeMeta, lightThemeMeta, darkThemeMeta };
}

describe('theme utilities', () => {
  it('parses valid theme preferences and defaults to system', () => {
    expect(parseThemePreference('light')).toBe('light');
    expect(parseThemePreference('dark')).toBe('dark');
    expect(parseThemePreference('system')).toBe('system');
    expect(parseThemePreference(null)).toBe('system');
    expect(parseThemePreference('unknown')).toBe('system');
  });

  it('resolves effective theme from preference and OS dark setting', () => {
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });

  it('toggles quick theme between light and dark', () => {
    expect(getNextQuickTheme('light')).toBe('dark');
    expect(getNextQuickTheme('dark')).toBe('light');
  });

  it('resolves media theme colors for system and explicit overrides', () => {
    expect(
      getThemeColorForMedia('system', 'light', '(prefers-color-scheme: light)')
    ).toBe(LIGHT_THEME_COLOR);
    expect(
      getThemeColorForMedia('system', 'dark', '(prefers-color-scheme: dark)')
    ).toBe(DARK_THEME_COLOR);
    expect(
      getThemeColorForMedia('dark', 'dark', '(prefers-color-scheme: light)')
    ).toBe(DARK_THEME_COLOR);
    expect(
      getThemeColorForMedia('light', 'light', '(prefers-color-scheme: dark)')
    ).toBe(LIGHT_THEME_COLOR);
  });

  it('resolves color-scheme meta content', () => {
    expect(getColorSchemeMetaContent('system', 'dark')).toBe('light dark');
    expect(getColorSchemeMetaContent('dark', 'dark')).toBe('dark');
    expect(getColorSchemeMetaContent('light', 'light')).toBe('light');
  });

  it('syncs root classes and meta tags for explicit and system modes', () => {
    const { doc, classes, colorSchemeMeta, lightThemeMeta, darkThemeMeta } =
      createMockDocument();

    applyThemeToDocument('dark', 'dark', doc as unknown as Document);
    expect(classes.has('dark')).toBe(true);
    expect(classes.has('light')).toBe(false);
    expect(doc.documentElement.style.colorScheme).toBe('dark');
    expect(colorSchemeMeta.getAttribute('content')).toBe('dark');
    expect(lightThemeMeta.getAttribute('content')).toBe(DARK_THEME_COLOR);
    expect(darkThemeMeta.getAttribute('content')).toBe(DARK_THEME_COLOR);

    applyThemeToDocument('system', 'light', doc as unknown as Document);
    expect(classes.has('dark')).toBe(false);
    expect(classes.has('light')).toBe(true);
    expect(doc.documentElement.style.colorScheme).toBe('light');
    expect(colorSchemeMeta.getAttribute('content')).toBe('light dark');
    expect(lightThemeMeta.getAttribute('content')).toBe(LIGHT_THEME_COLOR);
    expect(darkThemeMeta.getAttribute('content')).toBe(DARK_THEME_COLOR);
  });
});
