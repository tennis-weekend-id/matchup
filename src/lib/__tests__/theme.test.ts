import { describe, expect, it } from 'vitest';
import {
  getNextQuickTheme,
  parseThemePreference,
  resolveTheme,
} from '../theme';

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
});
