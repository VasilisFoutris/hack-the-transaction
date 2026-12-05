import { createHash, randomBytes } from 'node:crypto';
import { createLocalJWKSet, decodeJwt, decodeProtectedHeader, exportJWK, generateKeyPair, jwtVerify } from 'jose';
import { describe, expect, it } from 'vitest';
import type { Pass } from '../../shared/types';
import { softwareSign } from '../checkout/challenge';
import { pairwiseSub, pseudonym } from '../checkout/pseudonym';
import { softwareCredential } from '../checkout/signature';
import { shopSignIn } from '../shop/signin';
import { memoryStore, type Store } from '../store';
import { OidcError, authorize, derivedJwk, discovery, exchangeCode, jwks, loginMandate, signingKey, type OidcDeps } from './oidc';
import { issuePass, signPassToken } from './pass';

const ORIGIN = 'http://localhost:5173';
const ISSUER = `${ORIGIN}/oidc`;
const MARIA = 'pk_maria';
const REDIRECT = (client: string) => `${ORIGIN}/shop/${client}/callback`;

function makeDeps(store: Store = memoryStore(), now = () => new Date('2026-12-05T10:00:00Z')): OidcDeps {
  return { store, secrets: { pass: 'pass-secret', pseudonym: 'ps-secret' }, now, origin: ORIGIN, rpID: 'localhost' };
}

/** A person with an active Pass, a software credential on it and a token for it. */
async function person(deps: OidcDeps, key = MARIA) {
  const pass = await issuePass(deps.store, key, { unique: true, over18: true, country: 'IT' }, deps.now);
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const withKey: Pass = { ...pass, credential: softwareCredential(await crypto.subtle.exportKey('jwk', pair.publicKey)) };
  await deps.store.set(`pass/${pass.passId}`, withKey);
  return { pass: withKey, token: await signPassToken(withKey, deps.secrets.pass), privateKey: pair.privateKey };
}

const pkce = () => {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
};

async function signIn(deps: OidcDeps, who: Awaited<ReturnType<typeof person>>, client = 'inter-tickets') {
  const nonce = randomBytes(12).toString('base64url');
  const { verifier, challenge } = pkce();
  const mandate = loginMandate(who.pass.passId, client, nonce, deps.now());
  const { code, redirect } = await authorize({
    client_id: client, redirect_uri: REDIRECT(client), response_type: 'code', scope: 'openid', state: 'st_1', nonce,
    code_challenge: challenge, code_challenge_method: 'S256', passToken: who.token,
    signed: { mandate, assertion: await softwareSign(who.privateKey, mandate), kind: 'software' },
  }, deps);
  return { code, redirect, verifier, nonce, client };
}

const exchange = (deps: OidcDeps, s: { code: string; verifier: string; client: string }, over: Record<string, string> = {}) =>
  exchangeCode({ grant_type: 'authorization_code', code: s.code, redirect_uri: REDIRECT(s.client), client_id: s.client, code_verifier: s.verifier, ...over }, deps);

const subOf = async (deps: OidcDeps, who: Awaited<ReturnType<typeof person>>, client = 'inter-tickets') =>
  decodeJwt((await exchange(deps, await signIn(deps, who, client))).id_token).sub;

describe('pairwiseSub', () => {
  it('is ps_ and 16 hex, stable per person and shop, different across shops and from the checkout pseudonym', () => {
    const a = pairwiseSub(MARIA, 'inter-tickets', 's');
    expect(a).toMatch(/^ps_[0-9a-f]{16}$/);
    expect(pairwiseSub(MARIA, 'inter-tickets', 's')).toBe(a);
    expect(pairwiseSub(MARIA, 'milan-store', 's')).not.toBe(a);
    expect(pairwiseSub('pk_luca', 'inter-tickets', 's')).not.toBe(a);
    expect(pseudonym(MARIA, 'inter-tickets', 'derby-2026-12-13', 's')).not.toBe(a);
    expect(() => pairwiseSub(MARIA, 'inter-tickets', '')).toThrow('PSEUDONYM_SECRET');
  });
});

describe('the signing key', () => {
  it('is derived the same way every time from the same secret, and differs by secret', async () => {
    expect(derivedJwk('pass-secret')).toEqual(derivedJwk('pass-secret'));
    expect(derivedJwk('other').x).not.toBe(derivedJwk('pass-secret').x);
    const a = await jwks({ secrets: { pass: 'pass-secret', pseudonym: '' } });
    expect(a.keys[0]).toMatchObject({ kty: 'EC', crv: 'P-256', alg: 'ES256', use: 'sig' });
    expect(a.keys[0]).not.toHaveProperty('d');
    expect(a.keys[0].kid).toMatch(/^cosign-/);
    expect(a.keys[0].kid).toBe((await jwks({ secrets: { pass: 'pass-secret', pseudonym: '' } })).keys[0].kid);
  });

  it('uses OIDC_SIGNING_KEY when it is set', async () => {
    const { privateKey } = await generateKeyPair('ES256', { extractable: true });
    const jwk = { ...(await exportJWK(privateKey)), kid: 'k1' };
    const key = await signingKey({ signingJwk: JSON.stringify(jwk), secrets: { pass: 'pass-secret', pseudonym: '' } });
    expect(key.kid).toBe('k1');
    expect(key.publicJwk.x).toBe(jwk.x);
    expect(key.publicJwk).not.toHaveProperty('d');
  });
});

describe('discovery', () => {
  it('names the issuer and the endpoints under it', () => {
    const d = discovery(ORIGIN);
    expect(d.issuer).toBe(ISSUER);
    expect(d.jwks_uri).toBe(`${ISSUER}/jwks`);
    expect(d.token_endpoint).toBe(`${ISSUER}/token`);
    expect(d.code_challenge_methods_supported).toEqual(['S256']);
    expect(d.subject_types_supported).toEqual(['pairwise']);
  });
});

describe('sign in with Cosign', () => {
  it('gives an ID token that verifies against the JWKS and carries no personal data (AC2.2)', async () => {
    const deps = makeDeps();
    const maria = await person(deps);
    const s = await signIn(deps, maria);
    expect(new URL(s.redirect).searchParams.get('state')).toBe('st_1');
    expect(new URL(s.redirect).searchParams.get('code')).toBe(s.code);
    const { id_token } = await exchange(deps, s);

    const { payload, protectedHeader } = await jwtVerify(id_token, createLocalJWKSet(await jwks(deps)), { issuer: ISSUER, audience: 'inter-tickets', currentDate: deps.now() });
    expect(protectedHeader.alg).toBe('ES256');
    expect(protectedHeader.kid).toBe((await jwks(deps)).keys[0].kid);
    expect(Object.keys(payload).sort()).toEqual(['aud', 'exp', 'human_verified', 'iat', 'iss', 'nonce', 'over_18', 'sub']);
    expect(payload).toMatchObject({ human_verified: true, over_18: true, nonce: s.nonce, sub: pairwiseSub(MARIA, 'inter-tickets', 'ps-secret') });
    expect(payload.exp! - payload.iat!).toBe(600);
    const raw = Buffer.from(id_token.split('.')[1], 'base64url').toString();
    for (const secret of [MARIA, maria.pass.passId, 'Maria', 'Rossi', 'CA12345AB', 'IT']) expect(raw).not.toContain(secret);
    expect(decodeProtectedHeader(id_token).typ).toBe('JWT');
  });

  it('gives the same sub at the same shop, also after a new Pass, and another sub at another shop (AC2.3)', async () => {
    const deps = makeDeps();
    const first = await subOf(deps, await person(deps));
    const again = await subOf(deps, await person(deps)); // issuePass again: the old Pass is revoked
    expect(again).toBe(first);
    const milan = await subOf(deps, await person(deps), 'milan-store');
    expect(milan).not.toBe(first);
    expect(await subOf(deps, await person(deps, 'pk_luca'))).not.toBe(first);
  });

  it('lets the shop backend verify the token and keep only the claims', async () => {
    const deps = makeDeps();
    const s = await signIn(deps, await person(deps));
    const view = await shopSignIn({ clientId: 'inter-tickets', code: s.code, codeVerifier: s.verifier, redirectUri: REDIRECT('inter-tickets'), nonce: s.nonce }, deps);
    expect(view).toMatchObject({ sub: pairwiseSub(MARIA, 'inter-tickets', 'ps-secret'), human_verified: true, over_18: true, aud: 'inter-tickets', iss: ISSUER });
  });

  it('refuses the shop when the nonce does not match', async () => {
    const deps = makeDeps();
    const s = await signIn(deps, await person(deps));
    await expect(shopSignIn({ clientId: 'inter-tickets', code: s.code, codeVerifier: s.verifier, redirectUri: REDIRECT('inter-tickets'), nonce: 'other-nonce' }, deps)).rejects.toThrow('nonce');
  });
});

const code = async (p: Promise<unknown>) => {
  try { await p; } catch (e) { return e instanceof OidcError ? e.error : String(e); }
  return 'ok';
};

describe('the token endpoint refuses', () => {
  it('a PKCE verifier that does not match', async () => {
    const deps = makeDeps();
    const s = await signIn(deps, await person(deps));
    expect(await code(exchange(deps, s, { code_verifier: pkce().verifier }))).toBe('invalid_grant');
  });

  it('a code used twice', async () => {
    const deps = makeDeps();
    const s = await signIn(deps, await person(deps));
    expect(await code(exchange(deps, s))).toBe('ok');
    expect(await code(exchange(deps, s))).toBe('invalid_grant');
  });

  it('a code after 60 seconds', async () => {
    let t = new Date('2026-12-05T10:00:00Z').getTime();
    const deps = makeDeps(memoryStore(), () => new Date(t));
    const s = await signIn(deps, await person(deps));
    t += 61_000;
    expect(await code(exchange(deps, s))).toBe('invalid_grant');
  });

  it('a redirect_uri other than the one in the request, and a code for another client', async () => {
    const deps = makeDeps();
    const s = await signIn(deps, await person(deps));
    expect(await code(exchange(deps, s, { redirect_uri: `${ORIGIN}/shop/inter-tickets/other` }))).toBe('invalid_grant');
    const t = await signIn(deps, await person(deps));
    expect(await code(exchange(deps, t, { client_id: 'milan-store', redirect_uri: REDIRECT('milan-store') }))).toBe('invalid_grant');
  });
});

describe('the authorize endpoint refuses', () => {
  it('a redirect_uri that is not registered, an unknown client and a missing PKCE challenge', async () => {
    const deps = makeDeps();
    const maria = await person(deps);
    const s = await signIn(deps, maria);
    expect(s.code).toBeTruthy();
    const nonce = 'nonce_12345';
    const mandate = loginMandate(maria.pass.passId, 'inter-tickets', nonce, deps.now());
    const base = {
      client_id: 'inter-tickets', redirect_uri: REDIRECT('inter-tickets'), response_type: 'code', scope: 'openid', nonce,
      code_challenge: pkce().challenge, code_challenge_method: 'S256', passToken: maria.token,
      signed: { mandate, assertion: await softwareSign(maria.privateKey, mandate), kind: 'software' as const },
    };
    expect(await code(authorize({ ...base, redirect_uri: 'https://evil.example/steal' }, deps))).toBe('invalid_request');
    expect(await code(authorize({ ...base, redirect_uri: 'https://evil.example/shop/inter-tickets/callback' }, deps))).toBe('invalid_request');
    expect(await code(authorize({ ...base, redirect_uri: REDIRECT('milan-store') }, deps))).toBe('invalid_request');
    expect(await code(authorize({ ...base, client_id: 'evil-shop' }, deps))).toBe('invalid_client');
    expect(await code(authorize({ ...base, code_challenge_method: 'plain' }, deps))).toBe('invalid_request');
    expect(await code(authorize({ ...base, passToken: 'nope' }, deps))).toBe('access_denied');
    expect(await code(authorize(base, deps))).toBe('ok');
    expect(await code(authorize(base, deps))).toBe('access_denied'); // the same signed login twice
  });

  it('a login signed for another shop or by another key', async () => {
    const deps = makeDeps();
    const maria = await person(deps);
    const nonce = 'nonce_abcdef';
    const forMilan = loginMandate(maria.pass.passId, 'milan-store', nonce, deps.now());
    const req = {
      client_id: 'inter-tickets', redirect_uri: REDIRECT('inter-tickets'), response_type: 'code', scope: 'openid', nonce,
      code_challenge: pkce().challenge, code_challenge_method: 'S256', passToken: maria.token,
      signed: { mandate: forMilan, assertion: await softwareSign(maria.privateKey, forMilan), kind: 'software' as const },
    };
    expect(await code(authorize(req, deps))).toBe('access_denied');
    const mine = loginMandate(maria.pass.passId, 'inter-tickets', nonce, deps.now());
    const other = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    expect(await code(authorize({ ...req, signed: { mandate: mine, assertion: await softwareSign(other.privateKey, mine), kind: 'software' } }, deps))).toBe('access_denied');
  });
});
