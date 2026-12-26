import { describe, expect, it } from 'vitest';
import {
  getFirebaseAiLogicConsoleUrl,
  getFirebaseAppCheckConsoleUrl,
  mapAiError,
  TileScanError,
} from '../tileVisionService';

describe('tileVisionService error mapping & console URLs', () => {
  it('returns Firebase console URLs safely', () => {
    expect(getFirebaseAiLogicConsoleUrl()).toMatch(
      /^https:\/\/console\.firebase\.google\.com\//
    );
    expect(getFirebaseAppCheckConsoleUrl()).toMatch(
      /^https:\/\/console\.firebase\.google\.com\//
    );
  });

  it('classifies API-not-enabled errors (including generativelanguage.googleapis.com)', () => {
    const err1 = mapAiError({
      code: 'ai/api-not-enabled',
      message: 'API not enabled',
    });
    expect(err1).toBeInstanceOf(TileScanError);
    expect(err1.code).toBe('api_not_enabled');
    expect(err1.consoleUrl).toBeDefined();

    const err2 = mapAiError(
      new Error('generativelanguage.googleapis.com has not been used or it is disabled')
    );
    expect(err2.code).toBe('api_not_enabled');
  });

  it('classifies App Check 401 and 403 rejections with App Check console URL', () => {
    const err401 = mapAiError(
      new Error('[401 Unauthorized] Firebase App Check token is invalid.')
    );
    expect(err401.code).toBe('unknown');
    expect(err401.message).toContain('App Check');
    expect(err401.consoleUrl).toBeDefined();

    const err403 = mapAiError({
      message: 'Request rejected by app-check attestation',
      customErrorData: { status: 403 },
    });
    expect(err403.message).toContain('App Check');
    expect(err403.consoleUrl).toBeDefined();
  });

  it('classifies rate limit, offline, and abort errors', () => {
    expect(
      mapAiError(new Error('[429 Too Many Requests] RESOURCE_EXHAUSTED')).code
    ).toBe('rate_limited');
    expect(mapAiError(new Error('Failed to fetch')).code).toBe('offline');
    expect(mapAiError(new DOMException('Aborted', 'AbortError')).code).toBe(
      'aborted'
    );
  });
});
