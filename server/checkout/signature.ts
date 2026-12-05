// Mandate signatures (task 6). A mandate is signed by the Pass credential: a passkey (WebAuthn) or,
// on a browser without one, a software ECDSA P-256 key. Both sign challengeOf(mandate).
//
// Credential formats stored on Pass.credential:
// - passkey: id = the WebAuthn credential id (base64url), publicKey = the COSE public key from registration (base64url).
// - software: id = "soft_" + the first 16 characters of the JWK x, publicKey = the public JWK as a JSON string
//   ({"kty":"EC","crv":"P-256","x":...,"y":...}), never the private part.
import {
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import type { Pass, SignedMandate } from '../../shared/types';
import type { Store } from '../store';
import { challengeOf, fromBase64Url, publicJwkString, softwareVerify, toBase64Url } from './challenge';

export { challengeOf } from './challenge';

export type Credential = NonNullable<Pass['credential']>;
type Result = { ok: boolean; reason?: 'bad_signature' };
const BAD: Result = { ok: false, reason: 'bad_signature' };

/**
 * Checks that the Pass credential signed exactly this mandate. rpID is the host the page is served from
 * (no scheme, no port) and origin is its full origin, for example "demo--cosign.netlify.app" and
 * "https://demo--cosign.netlify.app". Only the passkey path uses them. Never throws.
 */
export async function verifyMandate(s: SignedMandate, pass: Pass, rpID: string, origin: string): Promise<Result> {
  try {
    const cred = pass?.credential;
    if (!s || !s.mandate || typeof s.assertion !== 'string' || !s.assertion) return BAD;
    if (!cred || cred.kind !== s.kind) return BAD;
    if (s.mandate.passId !== pass.passId) return BAD;

    if (s.kind === 'software') {
      const jwk = JSON.parse(cred.publicKey) as JsonWebKey;
      return (await softwareVerify(jwk, s.mandate, s.assertion)) ? { ok: true } : BAD;
    }

    if (s.kind === 'passkey') {
      const response = JSON.parse(s.assertion) as AuthenticationResponseJSON;
      if (!response || typeof response !== 'object' || response.id !== cred.id) return BAD;
      const { verified } = await verifyAuthenticationResponse({
        response,
        expectedChallenge: await challengeOf(s.mandate),
        expectedOrigin: origin,
        expectedRPID: rpID,
        // The counter is not stored on the Pass (the seam has no field for it), so clone detection is off.
        // Platform passkeys report 0 anyway.
        credential: { id: cred.id, publicKey: fromBase64Url(cred.publicKey), counter: 0 },
        requireUserVerification: true,
      });
      return verified ? { ok: true } : BAD;
    }
    return BAD;
  } catch {
    return BAD;
  }
}

/** A software credential from the browser's public JWK (object or JSON string). Throws if it is not a P-256 key. */
export function softwareCredential(jwk: JsonWebKey | string): Credential {
  const parsed = typeof jwk === 'string' ? (JSON.parse(jwk) as JsonWebKey) : jwk;
  const publicKey = publicJwkString(parsed);
  return { id: `soft_${parsed.x!.slice(0, 16)}`, publicKey, kind: 'software' };
}

const challengeKey = (passId: string) => `challenge/${passId}`;

/** Stores a registration challenge for the Pass, replacing any earlier one. */
export async function rememberChallenge(store: Store, passId: string, challenge: string): Promise<void> {
  await store.set(challengeKey(passId), challenge);
}

/** Reads the registration challenge for the Pass and clears it, so it is used once. */
export async function takeChallenge(store: Store, passId: string): Promise<string | null> {
  const challenge = await store.get<string>(challengeKey(passId));
  if (challenge !== null) await store.set(challengeKey(passId), null);
  return challenge;
}

/**
 * WebAuthn creation options for the Pass, a platform passkey with user verification. The user name is the
 * passId, never the person's name. With a store, the challenge is saved under challenge/<passId>.
 */
export async function registrationOptions(pass: Pass, rpID: string, rpName: string, store?: Store): Promise<PublicKeyCredentialCreationOptionsJSON> {
  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: pass.passId,
    userDisplayName: 'Cosign Human Pass',
    userID: new TextEncoder().encode(pass.passId),
    attestationType: 'none',
    authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' },
    supportedAlgorithmIDs: [-7, -257],
  });
  if (store) await rememberChallenge(store, pass.passId, options.challenge);
  return options;
}

/** Verifies the browser's registration answer. Throws if it does not verify; the caller answers 400. */
export async function verifyRegistration(response: RegistrationResponseJSON, expectedChallenge: string, rpID: string, origin: string): Promise<Credential> {
  const result = await verifyRegistrationResponse({
    response,
    expectedChallenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: true,
  });
  if (!result.verified) throw new Error('passkey registration did not verify');
  const { credential } = result.registrationInfo;
  return { id: credential.id, publicKey: toBase64Url(credential.publicKey), kind: 'passkey' };
}

/** rpID and origin of the page that called a function, from the request URL (Netlify gives the public host). */
export function relyingParty(req: Request): { rpID: string; origin: string } {
  const url = new URL(req.url);
  return { rpID: url.hostname, origin: url.origin };
}
