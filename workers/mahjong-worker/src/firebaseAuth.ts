const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

interface JwkEntry extends JsonWebKey {
  kid: string;
}

interface JwksCache {
  keys: Map<string, CryptoKey>;
  expiresAtMs: number;
}

let cachedJwks: JwksCache | null = null;

export interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
  signInProvider?: string;
}

function base64UrlToUint8Array(input: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (input.length % 4)) % 4);
  const base64 = (input + padding).replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64);
  const buf = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeJwtPart<T>(part: string): T {
  const bytes = base64UrlToUint8Array(part);
  const text = new TextDecoder().decode(bytes);
  return JSON.parse(text) as T;
}

async function getFirebasePublicKey(kid: string): Promise<CryptoKey | null> {
  const now = Date.now();
  if (cachedJwks && cachedJwks.expiresAtMs > now) {
    const existing = cachedJwks.keys.get(kid);
    if (existing) return existing;
  }

  const res = await fetch(FIREBASE_JWKS_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase JWKS (${res.status})`);
  }

  const cacheControl = res.headers.get('cache-control') ?? '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;

  const body = (await res.json()) as { keys?: JwkEntry[] };
  const keys = new Map<string, CryptoKey>();
  for (const jwk of body.keys ?? []) {
    if (!jwk.kid) continue;
    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    keys.set(jwk.kid, cryptoKey);
  }

  cachedJwks = {
    keys,
    expiresAtMs: now + ttlSec * 1000,
  };

  return keys.get(kid) ?? null;
}

export async function verifyFirebaseIdToken(
  token: string,
  projectId: string
): Promise<VerifiedFirebaseUser> {
  if (!token || !projectId) {
    throw new Error('Missing Firebase token or project ID.');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid JWT format.');
  }

  const [headerPart, payloadPart, signaturePart] = parts;
  const header = decodeJwtPart<{ alg?: string; kid?: string }>(headerPart);
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported JWT algorithm or missing kid.');
  }

  const payload = decodeJwtPart<{
    iss?: string;
    aud?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
    firebase?: { sign_in_provider?: string };
  }>(payloadPart);

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIss = `https://securetoken.google.com/${projectId}`;

  if (payload.iss !== expectedIss) {
    throw new Error('Invalid token issuer.');
  }
  if (payload.aud !== projectId) {
    throw new Error('Invalid token audience.');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Invalid token subject.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Token expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Token issued in the future.');
  }

  const publicKey = await getFirebasePublicKey(header.kid);
  if (!publicKey) {
    throw new Error('Matching Firebase signing key not found.');
  }

  const signedBytes = new TextEncoder().encode(`${headerPart}.${payloadPart}`);
  const signatureBytes = base64UrlToUint8Array(signaturePart);

  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    publicKey,
    signatureBytes,
    signedBytes
  );
  if (!valid) {
    throw new Error('Invalid token signature.');
  }

  const provider = payload.firebase?.sign_in_provider;
  const emailVerified = Boolean(payload.email_verified);
  const isTrusted =
    provider === 'anonymous' ||
    provider === 'google.com' ||
    provider === 'apple.com' ||
    emailVerified;

  if (!isTrusted) {
    throw new Error('Email address must be verified.');
  }

  return {
    uid: payload.sub,
    email: payload.email,
    emailVerified,
    signInProvider: provider,
  };
}
