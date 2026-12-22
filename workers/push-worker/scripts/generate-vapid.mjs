import { webcrypto } from 'node:crypto';

function toBase64Url(bytes) {
  return Buffer.from(bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

const keyPair = await webcrypto.subtle.generateKey(
  { name: 'ECDSA', namedCurve: 'P-256' },
  true,
  ['sign', 'verify']
);

const rawPublic = new Uint8Array(
  await webcrypto.subtle.exportKey('raw', keyPair.publicKey)
);
const privateJwk = await webcrypto.subtle.exportKey('jwk', keyPair.privateKey);

const vapidPublicKey = toBase64Url(rawPublic);
const vapidPrivateKey = privateJwk.d;

console.log('\n=== Generated VAPID Keypair (P-256) ===\n');
console.log(`VAPID_PUBLIC_KEY=${vapidPublicKey}`);
console.log(`VAPID_PRIVATE_KEY=${vapidPrivateKey}\n`);
console.log('Next steps:');
console.log('  1. Upload secrets to Cloudflare Worker:');
console.log('       npx wrangler secret put VAPID_PUBLIC_KEY');
console.log('       npx wrangler secret put VAPID_PRIVATE_KEY');
console.log('       npx wrangler secret put VAPID_SUBJECT    # e.g. mailto:you@example.com');
console.log('  2. Add VITE_VAPID_PUBLIC_KEY (same public key) & VITE_PUSH_WORKER_URL to .env and GitHub Secrets.\n');
