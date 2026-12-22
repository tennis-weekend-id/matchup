import { describe, expect, it } from 'vitest';
import {
  buildVapidAuthHeader,
  encryptWebPushPayload,
  fromBase64Url,
  toBase64Url,
} from './webPush';

const TE = new TextEncoder();
const TD = new TextDecoder();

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

describe('webPush crypto (RFC 8291 + RFC 8292)', () => {
  it('signs a valid ES256 VAPID Authorization header verifiable with the public key', async () => {
    const keyPair = (await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify']
    )) as CryptoKeyPair;
    const rawPub = new Uint8Array(
      (await crypto.subtle.exportKey('raw', keyPair.publicKey)) as ArrayBuffer
    );
    const privJwk = (await crypto.subtle.exportKey(
      'jwk',
      keyPair.privateKey
    )) as JsonWebKey;

    const vapid = {
      publicKey: toBase64Url(rawPub),
      privateKey: privJwk.d!,
      subject: 'mailto:admin@tennisweekend.id',
    };

    const header = await buildVapidAuthHeader(
      'https://web.push.apple.com/QBj12345',
      vapid
    );
    expect(header.startsWith('vapid t=')).toBe(true);
    expect(header).toContain(`, k=${vapid.publicKey}`);

    const token = header.slice('vapid t='.length, header.indexOf(', k='));
    const [hPart, pPart, sPart] = token.split('.');
    const payload = JSON.parse(TD.decode(fromBase64Url(pPart))) as {
      aud: string;
      sub: string;
      exp: number;
    };
    expect(payload.aud).toBe('https://web.push.apple.com');
    expect(payload.sub).toBe('mailto:admin@tennisweekend.id');
    expect(payload.exp).toBeGreaterThan(Math.floor(Date.now() / 1000));

    const verified = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      keyPair.publicKey,
      fromBase64Url(sPart),
      TE.encode(`${hPart}.${pPart}`)
    );
    expect(verified).toBe(true);
  });

  it('encrypts payload with RFC 8291 aes128gcm that decrypts cleanly with receiver private key', async () => {
    // Receiver browser subscription keypair + 16-byte auth secret
    const uaKeyPair = (await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits']
    )) as CryptoKeyPair;
    const uaPubBytes = new Uint8Array(
      (await crypto.subtle.exportKey('raw', uaKeyPair.publicKey)) as ArrayBuffer
    );
    const authSecret = new Uint8Array(16);
    crypto.getRandomValues(authSecret);

    const originalText = JSON.stringify({
      title: 'Sunday Padel',
      body: 'Match starting on Court 1!',
      url: '#/meets/m-123',
    });

    const encrypted = await encryptWebPushPayload(
      TE.encode(originalText),
      toBase64Url(uaPubBytes),
      toBase64Url(authSecret)
    );

    // Parse RFC 8188 header: salt(16) || rs(4) || idlen(1) || as_public(65) || ciphertext
    const salt = encrypted.slice(0, 16);
    const rs = new DataView(
      encrypted.buffer,
      encrypted.byteOffset + 16,
      4
    ).getUint32(0, false);
    const idLen = encrypted[20];
    expect(rs).toBe(4096);
    expect(idLen).toBe(65);

    const asPubBytes = encrypted.slice(21, 21 + idLen);
    const ciphertext = encrypted.slice(21 + idLen);

    // Decrypt on receiver side using uaKeyPair.privateKey
    const asPublicKey = await crypto.subtle.importKey(
      'raw',
      asPubBytes,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      []
    );
    const sharedSecret = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: 'ECDH', public: asPublicKey } as unknown as Parameters<
          SubtleCrypto['deriveBits']
        >[0],
        uaKeyPair.privateKey,
        256
      )
    );

    const sharedKey = await crypto.subtle.importKey(
      'raw',
      sharedSecret,
      'HKDF',
      false,
      ['deriveBits']
    );
    const keyInfo = concatBytes(
      TE.encode('WebPush: info\0'),
      uaPubBytes,
      asPubBytes
    );
    const ikm = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: 'HKDF', hash: 'SHA-256', salt: authSecret, info: keyInfo },
        sharedKey,
        256
      )
    );

    const ikmKey = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, [
      'deriveBits',
    ]);
    const cek = new Uint8Array(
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
    const nonce = new Uint8Array(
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

    const aesKey = await crypto.subtle.importKey(
      'raw',
      cek,
      { name: 'AES-GCM' },
      false,
      ['decrypt']
    );
    const decryptedPadded = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: nonce },
        aesKey,
        ciphertext
      )
    );

    // Last byte must be final record delimiter 0x02
    expect(decryptedPadded[decryptedPadded.length - 1]).toBe(0x02);
    const decryptedText = TD.decode(
      decryptedPadded.slice(0, decryptedPadded.length - 1)
    );
    expect(decryptedText).toBe(originalText);
  });
});
