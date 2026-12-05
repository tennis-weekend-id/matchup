import type { User } from 'firebase/auth';

export const TRUSTED_OAUTH_PROVIDER_IDS = ['google.com', 'apple.com'] as const;

type AuthUserLike = Pick<User, 'isAnonymous' | 'emailVerified' | 'providerData'>;

/**
 * Returns true if the user is allowed past the email verification gate
 * (anonymous guests, verified emails, or Google/Apple OAuth sign-ins).
 */
export function isTrustedAuthUser(
  user: AuthUserLike | null | undefined
): boolean {
  if (!user) return false;
  if (user.isAnonymous || user.emailVerified) return true;
  return user.providerData.some((provider) =>
    (TRUSTED_OAUTH_PROVIDER_IDS as readonly string[]).includes(
      provider.providerId
    )
  );
}

/**
 * Returns a human-readable label for the user's primary sign-in method.
 */
export function getAuthProviderLabel(
  user: Pick<User, 'isAnonymous' | 'providerData'> | null | undefined
): string {
  if (!user) return 'Account';
  if (user.isAnonymous) return 'Guest Session';

  const providerIds = user.providerData.map((p) => p.providerId);
  if (providerIds.includes('google.com')) return 'Google Account';
  if (providerIds.includes('apple.com')) return 'Apple Account';
  return 'Email Account';
}

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  'auth/account-exists-with-different-credential':
    'An account already exists with this email using a different sign-in method.',
  'auth/credential-already-in-use':
    'This sign-in credential is already linked to another account.',
  'auth/email-already-in-use': 'An account with this email already exists.',
  'auth/invalid-credential': 'Invalid email or password. Please try again.',
  'auth/invalid-email': 'Please enter a valid email address.',
  'auth/network-request-failed':
    'Network error. Check your internet connection and try again.',
  'auth/operation-not-allowed':
    'This sign-in method is not enabled in Firebase Authentication.',
  'auth/popup-blocked':
    'Sign-in popup was blocked by your browser. Please allow popups and try again.',
  'auth/too-many-requests':
    'Too many attempts. Please wait a moment and try again.',
  'auth/unauthorized-domain':
    'This domain is not authorized in Firebase Authentication settings.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/user-not-found': 'No account found with this email.',
  'auth/weak-password': 'Password must be at least 6 characters.',
  'auth/wrong-password': 'Incorrect password. Please try again.',
};

export function isPopupCancelledError(err: unknown): boolean {
  if (!err || typeof err !== 'object' || !('code' in err)) return false;
  const code = (err as { code?: unknown }).code;
  return (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request'
  );
}

export function formatAuthError(
  err: unknown,
  fallback = 'Authentication failed. Try again.'
): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code?: unknown }).code ?? '');
    if (code in AUTH_ERROR_MESSAGES) {
      return AUTH_ERROR_MESSAGES[code];
    }
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}
