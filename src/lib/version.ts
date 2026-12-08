/** Current application semantic version injected from package.json at build time. */
export const APP_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0';

/**
 * Formats a semantic version string with a leading "v" prefix (e.g. "v1.0.0").
 */
export function formatAppVersion(version: string = APP_VERSION): string {
  const trimmed = version.trim();
  if (!trimmed) return 'v0.0.0';
  return trimmed.startsWith('v') ? trimmed : `v${trimmed}`;
}
