import { describe, expect, it } from 'vitest';
import {
  formatAuthError,
  getAuthProviderLabel,
  isPopupCancelledError,
  isTrustedAuthUser,
} from '../authHelpers';

describe('isTrustedAuthUser', () => {
  it('returns false for null or unverified email/password user', () => {
    expect(isTrustedAuthUser(null)).toBe(false);
    expect(
      isTrustedAuthUser({
        isAnonymous: false,
        emailVerified: false,
        providerData: [{ providerId: 'password' } as never],
      })
    ).toBe(false);
  });

  it('returns true for anonymous, verified email, Google, and Apple users', () => {
    expect(
      isTrustedAuthUser({
        isAnonymous: true,
        emailVerified: false,
        providerData: [],
      })
    ).toBe(true);

    expect(
      isTrustedAuthUser({
        isAnonymous: false,
        emailVerified: true,
        providerData: [{ providerId: 'password' } as never],
      })
    ).toBe(true);

    expect(
      isTrustedAuthUser({
        isAnonymous: false,
        emailVerified: false,
        providerData: [{ providerId: 'google.com' } as never],
      })
    ).toBe(true);

    expect(
      isTrustedAuthUser({
        isAnonymous: false,
        emailVerified: false,
        providerData: [{ providerId: 'apple.com' } as never],
      })
    ).toBe(true);
  });
});

describe('getAuthProviderLabel', () => {
  it('identifies guest, Google, Apple, and email accounts', () => {
    expect(
      getAuthProviderLabel({ isAnonymous: true, providerData: [] })
    ).toBe('Guest Session');
    expect(
      getAuthProviderLabel({
        isAnonymous: false,
        providerData: [{ providerId: 'google.com' } as never],
      })
    ).toBe('Google Account');
    expect(
      getAuthProviderLabel({
        isAnonymous: false,
        providerData: [{ providerId: 'apple.com' } as never],
      })
    ).toBe('Apple Account');
    expect(
      getAuthProviderLabel({
        isAnonymous: false,
        providerData: [{ providerId: 'password' } as never],
      })
    ).toBe('Email Account');
  });
});

describe('auth error helpers', () => {
  it('detects cancelled popup errors', () => {
    expect(isPopupCancelledError({ code: 'auth/popup-closed-by-user' })).toBe(
      true
    );
    expect(isPopupCancelledError({ code: 'auth/cancelled-popup-request' })).toBe(
      true
    );
    expect(isPopupCancelledError({ code: 'auth/unauthorized-domain' })).toBe(
      false
    );
  });

  it('formats known Firebase error codes cleanly', () => {
    expect(
      formatAuthError({
        code: 'auth/account-exists-with-different-credential',
      })
    ).toContain('different sign-in method');
    expect(formatAuthError(new Error('Custom error'))).toBe('Custom error');
  });
});
