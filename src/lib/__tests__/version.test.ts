import { describe, expect, it } from 'vitest';
import { APP_VERSION, formatAppVersion } from '../version';

describe('app version utilities', () => {
  it('exposes a valid semantic version from build config', () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+(?:[-+].+)?$/);
  });

  it('formats version strings with a leading v prefix', () => {
    expect(formatAppVersion('1.0.0')).toBe('v1.0.0');
    expect(formatAppVersion('v1.2.0')).toBe('v1.2.0');
    expect(formatAppVersion(' 2.1.0 ')).toBe('v2.1.0');
    expect(formatAppVersion('')).toBe('v0.0.0');
    expect(formatAppVersion()).toBe(
      APP_VERSION.startsWith('v') ? APP_VERSION : `v${APP_VERSION}`
    );
  });
});
