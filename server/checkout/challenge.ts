// The mandate challenge, shared by the browser (src/lib/passkey.ts) and the server (signature.ts).
// WebCrypto and plain JS only: no node: imports, so Vite can bundle this file for the page.
import type { Mandate } from '../../shared/types';

/** The signed fields, in the order they are hashed. A field outside this list is not covered by the signature. */
export const MANDATE_KEYS = ['mandateId', 'passId', 'merchant', 'event', 'maxQty', 'maxPriceCents', 'currency', 'expiresAt'] as const;

/** The mandate as JSON with its keys in MANDATE_KEYS order, whatever order the object had. */
export function canonicalMandate(m: Mandate): string {
  const ordered: Record<string, unknown> = {};
  for (const k of MANDATE_KEYS) ordered[k] = m[k];
  return JSON.stringify(ordered);
}

export function toBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Throws on anything that is not base64url. */
export function fromBase64Url(s: string): Uint8Array<ArrayBuffer> {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]*$/.test(s)) throw new Error('not base64url');
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * base64url (no padding) of SHA-256 over canonicalMandate(m).
 * Async because WebCrypto digest is async in both Node and the browser.
 * This string is the WebAuthn challenge for a passkey and the signed message for a software key.
 */
export async function challengeOf(m: Mandate): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalMandate(m)));
  return toBase64Url(digest);
}

export const ECDSA_P256 = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIGN_PARAMS = { name: 'ECDSA', hash: 'SHA-256' } as const;

/**
 * A software key's assertion: base64url of the raw (r || s, 64 bytes) ECDSA P-256 SHA-256 signature
 * over the UTF-8 bytes of challengeOf(m). Used by the browser fallback and by the tests.
 */
export async function softwareSign(privateKey: CryptoKey, m: Mandate): Promise<string> {
  const msg = new TextEncoder().encode(await challengeOf(m));
  return toBase64Url(await globalThis.crypto.subtle.sign(SIGN_PARAMS, privateKey, msg));
}

/** Checks a softwareSign assertion against a public JWK. Never throws: anything wrong is false. */
export async function softwareVerify(publicJwk: JsonWebKey, m: Mandate, assertion: string): Promise<boolean> {
  try {
    const { kty, crv, x, y } = publicJwk;
    if (kty !== 'EC' || crv !== 'P-256' || !x || !y) return false;
    const key = await globalThis.crypto.subtle.importKey('jwk', { kty, crv, x, y }, ECDSA_P256, false, ['verify']);
    const msg = new TextEncoder().encode(await challengeOf(m));
    return await globalThis.crypto.subtle.verify(SIGN_PARAMS, key, fromBase64Url(assertion), msg);
  } catch {
    return false;
  }
}

/** The public half of an EC JWK, without d or key_ops, as the canonical string stored on the Pass. */
export function publicJwkString(jwk: JsonWebKey): string {
  const { kty, crv, x, y } = jwk;
  if (kty !== 'EC' || crv !== 'P-256' || !x || !y) throw new Error('not a P-256 public key');
  return JSON.stringify({ kty, crv, x, y });
}
