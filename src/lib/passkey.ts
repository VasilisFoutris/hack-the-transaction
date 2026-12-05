// Mandate signing in the browser (task 6). A passkey when this device has a platform authenticator and the
// Pass registered one; otherwise a software ECDSA P-256 key kept in localStorage, which the screen marks
// as Simulated (review focus 4: the headless flow and a judge's laptop still run steps 3 and 4).
import {
  browserSupportsWebAuthn,
  platformAuthenticatorIsAvailable,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/browser';
import type { Mandate, SignedMandate } from '../../shared/types';
import { ECDSA_P256, challengeOf, publicJwkString, softwareSign } from '../../server/checkout/challenge';

export { challengeOf } from '../../server/checkout/challenge';

const softKeyName = (passId: string) => `cosign.softkey.${passId}`;
const passkeyName = (passId: string) => `cosign.passkey.${passId}`;

// localStorage when there is one, a Map otherwise (tests, a private window that refuses storage).
const memory = new Map<string, string>();
const storage = {
  get(k: string): string | null {
    try { return globalThis.localStorage ? globalThis.localStorage.getItem(k) : memory.get(k) ?? null; } catch { return memory.get(k) ?? null; }
  },
  set(k: string, v: string) {
    try { if (globalThis.localStorage) { globalThis.localStorage.setItem(k, v); return; } } catch { /* fall through */ }
    memory.set(k, v);
  },
};

/** True only with WebAuthn and a user verifying platform authenticator. False in headless or automated Chrome. */
export async function hasPasskeySupport(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.webdriver) return false;
    if (!browserSupportsWebAuthn()) return false;
    return await platformAuthenticatorIsAvailable();
  } catch {
    return false;
  }
}

/**
 * Creates the passkey from the options the pass function sent (registrationOptions on the server) and
 * remembers its id for this Pass. Send the answer back to the pass function to verify and store.
 */
export async function registerCredential(options: PublicKeyCredentialCreationOptionsJSON, passId: string = options.user.name): Promise<RegistrationResponseJSON> {
  const response = await startRegistration({ optionsJSON: options });
  storage.set(passkeyName(passId), response.id);
  return response;
}

/** The passkey id registered on this device for the Pass, if any. */
export function registeredPasskeyId(passId: string): string | null {
  return storage.get(passkeyName(passId));
}

async function softwareKeyPair(passId: string): Promise<{ privateKey: CryptoKey; publicJwk: JsonWebKey }> {
  const saved = storage.get(softKeyName(passId));
  if (saved) {
    const jwk = JSON.parse(saved) as JsonWebKey;
    const privateKey = await crypto.subtle.importKey('jwk', jwk, ECDSA_P256, false, ['sign']);
    return { privateKey, publicJwk: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y } };
  }
  const pair = (await crypto.subtle.generateKey(ECDSA_P256, true, ['sign', 'verify'])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  storage.set(softKeyName(passId), JSON.stringify(jwk));
  return { privateKey: pair.privateKey, publicJwk: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y } };
}

/**
 * The software public key for the Pass as a JWK JSON string, creating the key on first use.
 * The pass function registers it with softwareCredential(publicKey).
 */
export async function softwarePublicKey(passId: string): Promise<string> {
  return publicJwkString((await softwareKeyPair(passId)).publicJwk);
}

export type SignOptions = {
  /** The passkey credential id on the Pass. Defaults to the one registerCredential saved on this device. */
  credentialId?: string | null;
  /** Force the software key, for example when the Pass was registered with one. */
  software?: boolean;
};

/**
 * Signs the mandate with the passkey (Touch ID prompt) when one is registered and this browser supports it,
 * else with the software key, returning kind 'software'. A cancelled passkey prompt throws: a software
 * signature would not match a passkey Pass anyway.
 */
export async function signMandate(m: Mandate, opts: SignOptions = {}): Promise<SignedMandate> {
  const credentialId = opts.credentialId ?? registeredPasskeyId(m.passId);
  if (!opts.software && credentialId && (await hasPasskeySupport())) {
    const response = await startAuthentication({
      optionsJSON: {
        challenge: await challengeOf(m),
        allowCredentials: [{ id: credentialId, type: 'public-key' }],
        userVerification: 'required',
        timeout: 60_000,
      },
    });
    return { mandate: m, assertion: JSON.stringify(response), kind: 'passkey' };
  }
  const { privateKey } = await softwareKeyPair(m.passId);
  return { mandate: m, assertion: await softwareSign(privateKey, m), kind: 'software' };
}
