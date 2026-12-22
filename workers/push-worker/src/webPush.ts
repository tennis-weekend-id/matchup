const TE = new TextEncoder();

export interface StoredPushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export interface WebPushMessage {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  badgeCount?: number;
  data?: Record<string, unknown>;
}

export interface WebPushSendResult {
  ok: boolean;
  status: number;
  gone: boolean;
}

export function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function fromBase64Url(input: string): Uint8Array<ArrayBuffer> {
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

function concatBytes(...arrays: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = arrays.reduce((acc, a) => acc + a.length, 0);
  const buf = new ArrayBuffer(total);
  const out = new Uint8Array(buf);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
}

/**
 * Builds an RFC 8292 VAPID Authorization header (`vapid t=<jwt>, k=<pubKey>`).
 */
export async function buildVapidAuthHeader(
  endpoint: string,
  vapid: VapidConfig,
  expirationSec = 12 * 60 * 60
): Promise<string> {
  const origin = new URL(endpoint).origin;
  const rawPub = fromBase64Url(vapid.publicKey);
  if (rawPub.length !== 65 || rawPub[0] !== 0x04) {
    throw new Error('VAPID public key must be a 65-byte uncompressed P-256 point.');
  }

  const x = toBase64Url(rawPub.slice(1, 33));
  const y = toBase64Url(rawPub.slice(33, 65));

  const signingKey = await crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x,
      y,
      d: vapid.privateKey,
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  const headerB64 = toBase64Url(TE.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const exp = Math.floor(Date.now() / 1000) + expirationSec;
  const payloadB64 = toBase64Url(
    TE.encode(
      JSON.stringify({
        aud: origin,
        exp,
        sub: vapid.subject,
      })
    )
  );

  const unsignedToken = `${headerB64}.${payloadB64}`;
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      signingKey,
      TE.encode(unsignedToken)
    )
  );

  const jwt = `${unsignedToken}.${toBase64Url(signature)}`;
  return `vapid t=${jwt}, k=${vapid.publicKey}`;
}

/**
 * Encrypts a UTF-8 Web Push payload according to RFC 8291 (`aes128gcm` content coding).
 */
export async function encryptWebPushPayload(
  payloadBytes: Uint8Array,
  receiverP256dh: string,
  receiverAuth: string
): Promise<Uint8Array<ArrayBuffer>> {
  const uaPublicBytes = fromBase64Url(receiverP256dh);
  if (uaPublicBytes.length !== 65 || uaPublicBytes[0] !== 0x04) {
    throw new Error('Invalid subscriber p256dh key.');
  }
  const authSecret = fromBase64Url(receiverAuth);
  if (authSecret.length !== 16) {
    throw new Error('Invalid subscriber auth secret.');
  }

  // 1. Ephemeral application server ECDH keypair
  const asKeyPair = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  )) as CryptoKeyPair;
  const asPublicBytes = new Uint8Array(
    (await crypto.subtle.exportKey('raw', asKeyPair.publicKey)) as ArrayBuffer
  );

  // 2. ECDH shared secret with subscriber public key
  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    uaPublicBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: uaPublicKey } as unknown as Parameters<
        SubtleCrypto['deriveBits']
      >[0],
      asKeyPair.privateKey,
      256
    )
  );

  // 3. RFC 8291 §3.3 IKM derivation: HKDF(salt=auth_secret, ikm=ecdh_secret, info="WebPush: info\0" || ua_pub || as_pub, 32)
  const ecdhKey = await crypto.subtle.importKey(
    'raw',
    ecdhSecret,
    'HKDF',
    false,
    ['deriveBits']
  );
  const keyInfo = concatBytes(
    TE.encode('WebPush: info\0'),
    uaPublicBytes,
    asPublicBytes
  );
  const ikm = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt: authSecret, info: keyInfo },
      ecdhKey,
      256
    )
  );

  // 4. RFC 8188 CEK & Nonce derivation using 16-byte random salt
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);

  const ikmKey = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, [
    'deriveBits',
  ]);
  const cekBytes = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt,
        info: TE.encode('Content-Encoding: aes128gcm\0'),
      },
      ikmKey,
      128
    )
  );
  const nonceBytes = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt,
        info: TE.encode('Content-Encoding: nonce\0'),
      },
      ikmKey,
      96
    )
  );

  // 5. AES-128-GCM encryption of payload || 0x02 (final record delimiter)
  const aesKey = await crypto.subtle.importKey(
    'raw',
    cekBytes,
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );
  const paddedPlaintext = concatBytes(payloadBytes, new Uint8Array([0x02]));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonceBytes },
      aesKey,
      paddedPlaintext
    )
  );

  // 6. RFC 8188 header: salt (16B) || rs (4B BE = 4096) || idlen (1B = 65) || as_public (65B)
  const rsBytes = new Uint8Array(4);
  new DataView(rsBytes.buffer).setUint32(0, 4096, false);
  const idLenByte = new Uint8Array([asPublicBytes.length]);

  return concatBytes(salt, rsBytes, idLenByte, asPublicBytes, ciphertext);
}

/**
 * Sends a single encrypted Web Push notification to a browser subscription endpoint.
 */
export async function sendWebPush(
  subscription: StoredPushSubscription,
  message: WebPushMessage,
  vapid: VapidConfig,
  options?: { ttl?: number; urgency?: 'very-low' | 'low' | 'normal' | 'high'; topic?: string }
): Promise<WebPushSendResult> {
  const payloadBytes = TE.encode(JSON.stringify(message));
  const encryptedBody = await encryptWebPushPayload(
    payloadBytes,
    subscription.p256dh,
    subscription.auth
  );
  const authHeader = await buildVapidAuthHeader(subscription.endpoint, vapid);

  const headers: Record<string, string> = {
    Authorization: authHeader,
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    TTL: String(options?.ttl ?? 86400),
    Urgency: options?.urgency ?? 'normal',
  };
  if (options?.topic) {
    // Web Push Topic header must be <= 32 URL-safe chars
    const safeTopic = options.topic.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
    if (safeTopic) {
      headers.Topic = safeTopic;
    }
  }

  const res = await fetch(subscription.endpoint, {
    method: 'POST',
    headers,
    body: encryptedBody,
  });

  return {
    ok: res.ok,
    status: res.status,
    gone: res.status === 404 || res.status === 410,
  };
}
