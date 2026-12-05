import { describe, it, expect } from 'vitest';
import { createHash, generateKeyPairSync, sign as nodeSign } from 'node:crypto';
import type { Mandate, Pass, SignedMandate } from '../../shared/types';
import { memoryStore } from '../store';
import { challengeOf, softwareSign, toBase64Url } from './challenge';
import { verifyMandate, softwareCredential, registrationOptions, takeChallenge, challengeOf as reexported } from './signature';

const RP_ID = 'demo--cosign.netlify.app';
const ORIGIN = `https://${RP_ID}`;

const mandate: Mandate = {
  mandateId: 'm_1',
  passId: 'pass_maria',
  merchant: 'inter-tickets',
  event: 'derby-2026-12-13',
  maxQty: 1,
  maxPriceCents: 8000,
  currency: 'eur',
  expiresAt: '2026-12-13T20:45:00.000Z',
};

const basePass: Pass = {
  passId: 'pass_maria',
  personKey: 'pk_maria',
  claims: { unique: true, over18: true, country: 'IT' },
  status: 'active',
  issuedAt: '2026-12-05T10:00:00.000Z',
};

async function softwareKey() {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  return { privateKey: pair.privateKey, jwk };
}

async function softwareSetup() {
  const key = await softwareKey();
  const pass: Pass = { ...basePass, credential: softwareCredential(key.jwk) };
  const signed: SignedMandate = { mandate, assertion: await softwareSign(key.privateKey, mandate), kind: 'software' };
  return { key, pass, signed };
}

describe('challengeOf', () => {
  it('is stable for the same mandate whatever the key order', async () => {
    const shuffled = Object.fromEntries(Object.entries(mandate).reverse()) as Mandate;
    expect(Object.keys(shuffled)[0]).toBe('expiresAt');
    expect(await challengeOf(shuffled)).toBe(await challengeOf(mandate));
    expect(await reexported(mandate)).toBe(await challengeOf(mandate));
  });

  it('is base64url SHA-256 (43 characters, no padding) and changes with any field', async () => {
    const c = await challengeOf(mandate);
    expect(c).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await challengeOf({ ...mandate, maxQty: 2 })).not.toBe(c);
  });
});

describe('verifyMandate, software key', () => {
  it('accepts a mandate signed by the Pass key', async () => {
    const { pass, signed } = await softwareSetup();
    expect(await verifyMandate(signed, pass, RP_ID, ORIGIN)).toEqual({ ok: true });
  });

  it('refuses the same assertion on a mandate with a higher maxPriceCents', async () => {
    const { pass, signed } = await softwareSetup();
    const raised = { ...signed, mandate: { ...mandate, maxPriceCents: 50000 } };
    expect(await verifyMandate(raised, pass, RP_ID, ORIGIN)).toEqual({ ok: false, reason: 'bad_signature' });
  });

  it('refuses a mandate signed by another key', async () => {
    const { pass } = await softwareSetup();
    const other = await softwareKey();
    const signed: SignedMandate = { mandate, assertion: await softwareSign(other.privateKey, mandate), kind: 'software' };
    expect(await verifyMandate(signed, pass, RP_ID, ORIGIN)).toEqual({ ok: false, reason: 'bad_signature' });
  });

  it('refuses a mandate whose passId is not the Pass', async () => {
    const { key, pass } = await softwareSetup();
    const foreign = { ...mandate, passId: 'pass_scalper' };
    const signed: SignedMandate = { mandate: foreign, assertion: await softwareSign(key.privateKey, foreign), kind: 'software' };
    expect(await verifyMandate(signed, pass, RP_ID, ORIGIN)).toEqual({ ok: false, reason: 'bad_signature' });
  });

  it('refuses when the Pass has no credential, the kind does not match or the assertion is junk', async () => {
    const { pass, signed } = await softwareSetup();
    expect(await verifyMandate(signed, basePass, RP_ID, ORIGIN)).toEqual({ ok: false, reason: 'bad_signature' });
    expect(await verifyMandate({ ...signed, kind: 'passkey' }, pass, RP_ID, ORIGIN)).toEqual({ ok: false, reason: 'bad_signature' });
    expect(await verifyMandate({ ...signed, assertion: 'not base64!' }, pass, RP_ID, ORIGIN)).toEqual({ ok: false, reason: 'bad_signature' });
    expect(await verifyMandate({ ...signed, assertion: '' }, pass, RP_ID, ORIGIN)).toEqual({ ok: false, reason: 'bad_signature' });
  });

  it('accepts a JWK given as a JSON string and stores only the public half', async () => {
    const { key } = await softwareSetup();
    const cred = softwareCredential(JSON.stringify(key.jwk));
    expect(cred.kind).toBe('software');
    expect(JSON.parse(cred.publicKey)).toEqual({ kty: 'EC', crv: 'P-256', x: key.jwk.x, y: key.jwk.y });
    expect(cred.id).toMatch(/^soft_/);
    expect(() => softwareCredential('{"kty":"RSA"}')).toThrow();
  });
});

// A software WebAuthn authenticator: builds the same AuthenticationResponseJSON a browser returns,
// so the passkey path is checked end to end except for the real Touch ID prompt.
function fakeAuthenticator() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  const x = Buffer.from(jwk.x!, 'base64url');
  const y = Buffer.from(jwk.y!, 'base64url');
  // COSE EC2 key as CBOR: {1: 2, 3: -7, -1: 1, -2: x, -3: y}
  const cose = Buffer.concat([Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21, 0x58, 0x20]), x, Buffer.from([0x22, 0x58, 0x20]), y]);
  const id = toBase64Url(Buffer.from('cred-maria-laptop'));
  const credential = { id, publicKey: toBase64Url(cose), kind: 'passkey' as const };

  function assert(challenge: string, opts: { rpID?: string; origin?: string; flags?: number; id?: string } = {}) {
    const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin: opts.origin ?? ORIGIN, crossOrigin: false }));
    const rpIdHash = createHash('sha256').update(opts.rpID ?? RP_ID).digest();
    const authData = Buffer.concat([rpIdHash, Buffer.from([opts.flags ?? 0x05]), Buffer.from([0, 0, 0, 1])]);
    const signature = nodeSign('sha256', Buffer.concat([authData, createHash('sha256').update(clientDataJSON).digest()]), privateKey);
    return JSON.stringify({
      id: opts.id ?? id,
      rawId: opts.id ?? id,
      type: 'public-key',
      response: { clientDataJSON: toBase64Url(clientDataJSON), authenticatorData: toBase64Url(authData), signature: toBase64Url(signature) },
      clientExtensionResults: {},
      authenticatorAttachment: 'platform',
    });
  }
  return { credential, assert };
}

describe('verifyMandate, passkey', () => {
  it('accepts an assertion over challengeOf(mandate) from the registered credential', async () => {
    const a = fakeAuthenticator();
    const pass: Pass = { ...basePass, credential: a.credential };
    const signed: SignedMandate = { mandate, assertion: a.assert(await challengeOf(mandate)), kind: 'passkey' };
    expect(await verifyMandate(signed, pass, RP_ID, ORIGIN)).toEqual({ ok: true });
  });

  it('refuses the same assertion on a raised mandate, another origin, another rpID or without user verification', async () => {
    const a = fakeAuthenticator();
    const pass: Pass = { ...basePass, credential: a.credential };
    const c = await challengeOf(mandate);
    const bad = { ok: false, reason: 'bad_signature' };
    expect(await verifyMandate({ mandate: { ...mandate, maxPriceCents: 50000 }, assertion: a.assert(c), kind: 'passkey' }, pass, RP_ID, ORIGIN)).toEqual(bad);
    expect(await verifyMandate({ mandate, assertion: a.assert(c, { origin: 'https://evil.example' }), kind: 'passkey' }, pass, RP_ID, ORIGIN)).toEqual(bad);
    expect(await verifyMandate({ mandate, assertion: a.assert(c, { rpID: 'cosign.netlify.app' }), kind: 'passkey' }, pass, RP_ID, ORIGIN)).toEqual(bad);
    expect(await verifyMandate({ mandate, assertion: a.assert(c, { flags: 0x01 }), kind: 'passkey' }, pass, RP_ID, ORIGIN)).toEqual(bad);
    expect(await verifyMandate({ mandate, assertion: a.assert(c, { id: 'b3RoZXI' }), kind: 'passkey' }, pass, RP_ID, ORIGIN)).toEqual(bad);
  });

  it('refuses a passkey assertion signed by another authenticator', async () => {
    const a = fakeAuthenticator();
    const b = fakeAuthenticator();
    const pass: Pass = { ...basePass, credential: a.credential };
    expect(await verifyMandate({ mandate, assertion: b.assert(await challengeOf(mandate)), kind: 'passkey' }, pass, RP_ID, ORIGIN)).toEqual({ ok: false, reason: 'bad_signature' });
  });

  it('gives bad_signature for malformed passkey JSON', async () => {
    const pass: Pass = { ...basePass, credential: fakeAuthenticator().credential };
    for (const assertion of ['', '{', 'null', '{"id":"x"}', JSON.stringify({ id: pass.credential!.id, response: {} })]) {
      expect(await verifyMandate({ mandate, assertion, kind: 'passkey' }, pass, RP_ID, ORIGIN)).toEqual({ ok: false, reason: 'bad_signature' });
    }
  });
});

describe('registration helpers', () => {
  it('registrationOptions saves its challenge under challenge/<passId> and takeChallenge reads it once', async () => {
    const store = memoryStore();
    const opts = await registrationOptions(basePass, RP_ID, 'Cosign', store);
    expect(opts.rp).toEqual({ id: RP_ID, name: 'Cosign' });
    expect(opts.user.name).toBe(basePass.passId);
    expect(opts.authenticatorSelection?.userVerification).toBe('required');
    expect(await store.get('challenge/pass_maria')).toBe(opts.challenge);
    expect(await takeChallenge(store, 'pass_maria')).toBe(opts.challenge);
    expect(await takeChallenge(store, 'pass_maria')).toBeNull();
  });
});
