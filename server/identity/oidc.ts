// Sign in with Cosign (issue #1, AC2.1 to 2.3): a small OpenID Connect provider.
// Authorization code flow, public clients with PKCE S256, ID tokens signed ES256. The token says only
// that a verified person is signing in, under a pairwise subject per shop. No name, no document, no
// person key and no passId ever leave the server.
import { createECDH, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { SignJWT, calculateJwkThumbprint, importJWK, type JWK } from 'jose';
import type { Pass, SignedMandate } from '../../shared/types';
import { OIDC_CLIENTS, type OidcClient } from '../../shared/types';
import { pairwiseSub } from '../checkout/pseudonym';
import { relyingParty, verifyMandate as realVerifyMandate } from '../checkout/signature';
import type { MandateVerifier } from '../checkout/decide';
import { getStore, type Store } from '../store';
import { LOGIN_EVENT } from './login-mandate';
import { verifyPassToken } from './pass';

export { LOGIN_EVENT, loginMandate } from './login-mandate';

export const CODE_TTL_MS = 60_000;
export const ID_TOKEN_TTL_S = 600;
/** The login mandate may live at most this long: a sign in is one tap, not a standing permission. */
export const LOGIN_MANDATE_MAX_MS = 10 * 60_000;

export type OidcDeps = {
  store: Store;
  secrets: { pass: string; pseudonym: string };
  /** OIDC_SIGNING_KEY (a private JWK as JSON) when set; otherwise the key is derived from PASS_TOKEN_SECRET. */
  signingJwk?: string;
  now: () => Date;
  /** The site origin, for example "https://cosign-demo.netlify.app". The issuer is <origin>/oidc. */
  origin: string;
  /** The WebAuthn relying party host, for the passkey check of the login mandate. */
  rpID: string;
  /** Replaced in tests. Default: verifyMandate from ../checkout/signature. */
  verifyMandate?: MandateVerifier;
};

/** Deps for a Netlify function: secrets from the environment, origin and relying party from the request URL. */
export function oidcDeps(req: Request): OidcDeps {
  const { rpID, origin } = relyingParty(req);
  return {
    store: getStore(),
    secrets: { pass: process.env.PASS_TOKEN_SECRET ?? '', pseudonym: process.env.PSEUDONYM_SECRET ?? '' },
    signingJwk: process.env.OIDC_SIGNING_KEY || undefined,
    now: () => new Date(),
    origin,
    rpID,
  };
}

export const issuerOf = (origin: string) => `${origin.replace(/\/+$/, '')}/oidc`;

/** An OAuth error: `error` is the standard code, `status` the HTTP status the endpoint answers with. */
export class OidcError extends Error {
  constructor(readonly error: string, readonly description: string, readonly status = 400) {
    super(`${error}: ${description}`);
  }
}

// ---------- The signing key ----------

const b64url = (buf: Buffer | Uint8Array) => Buffer.from(buf).toString('base64url');

/**
 * A P-256 private JWK derived from the secret: HKDF-SHA256 with info "cosign-oidc-signing", 32 bytes as the
 * private scalar. The same secret gives the same key on every function instance, so the JWKS always matches.
 */
export function derivedJwk(secret: string): JWK {
  if (!secret) throw new Error('PASS_TOKEN_SECRET is not set');
  const d = Buffer.from(hkdfSync('sha256', secret, Buffer.alloc(0), 'cosign-oidc-signing', 32));
  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(d);
  const point = ecdh.getPublicKey(); // 0x04 || x || y
  return { kty: 'EC', crv: 'P-256', x: b64url(point.subarray(1, 33)), y: b64url(point.subarray(33, 65)), d: b64url(d) };
}

export type SigningKey = { kid: string; privateKey: CryptoKey | Uint8Array; publicJwk: JWK };
const keys = new Map<string, Promise<SigningKey>>();

async function loadKey(source: string, jwk: JWK): Promise<SigningKey> {
  if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !jwk.x || !jwk.y || !jwk.d) throw new Error(`OIDC ${source} is not a P-256 private JWK`);
  const { kty, crv, x, y } = jwk;
  const kid = jwk.kid ?? `cosign-${(await calculateJwkThumbprint({ kty, crv, x, y })).slice(0, 16)}`;
  const privateKey = (await importJWK({ kty, crv, x, y, d: jwk.d }, 'ES256')) as CryptoKey;
  return { kid, privateKey, publicJwk: { kty, crv, x, y, kid, alg: 'ES256', use: 'sig' } };
}

/** The signing key: OIDC_SIGNING_KEY when given, else the key derived from PASS_TOKEN_SECRET. Cached per value. */
export function signingKey(deps: Pick<OidcDeps, 'signingJwk' | 'secrets'>): Promise<SigningKey> {
  const cacheKey = deps.signingJwk ? `jwk:${deps.signingJwk}` : `derived:${deps.secrets.pass}`;
  let key = keys.get(cacheKey);
  if (!key) {
    key = deps.signingJwk ? loadKey('OIDC_SIGNING_KEY', JSON.parse(deps.signingJwk) as JWK) : loadKey('derived key', derivedJwk(deps.secrets.pass));
    keys.set(cacheKey, key);
    key.catch(() => keys.delete(cacheKey));
  }
  return key;
}

/** The public keys, as /oidc/jwks serves them. */
export async function jwks(deps: Pick<OidcDeps, 'signingJwk' | 'secrets'>): Promise<{ keys: JWK[] }> {
  return { keys: [(await signingKey(deps)).publicJwk] };
}

/** The discovery document, served at <issuer>/.well-known/openid-configuration. */
export function discovery(origin: string) {
  const issuer = issuerOf(origin);
  return {
    issuer,
    authorization_endpoint: `${origin.replace(/\/+$/, '')}/cosign/authorize`,
    token_endpoint: `${issuer}/token`,
    jwks_uri: `${issuer}/jwks`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code'],
    subject_types_supported: ['pairwise'],
    id_token_signing_alg_values_supported: ['ES256'],
    scopes_supported: ['openid'],
    token_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    claims_supported: ['iss', 'aud', 'sub', 'iat', 'exp', 'nonce', 'human_verified', 'over_18'],
  };
}

// ---------- Clients ----------

/** The client, or invalid_client. */
export function clientOf(clientId: unknown): OidcClient {
  if (typeof clientId !== 'string' || !Object.hasOwn(OIDC_CLIENTS, clientId)) throw new OidcError('invalid_client', 'unknown client_id', 401);
  return OIDC_CLIENTS[clientId];
}

/**
 * Checks the redirect URI against the client's allowed paths, on the origin Cosign itself answers on
 * (localhost in dev, the Netlify host on the site): the demo shops live on the same site.
 */
export function checkRedirect(client: OidcClient, redirectUri: unknown, origin: string): string {
  let url: URL;
  try {
    url = new URL(String(redirectUri));
  } catch {
    throw new OidcError('invalid_request', 'redirect_uri is not a URL');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.hash || url.username || url.password) throw new OidcError('invalid_request', 'redirect_uri is not allowed');
  if (url.origin !== new URL(origin).origin || !client.redirectPaths.includes(url.pathname)) throw new OidcError('invalid_request', 'redirect_uri is not registered for this client');
  return url.toString();
}

// ---------- Authorize: the consent page sends a signed login mandate, the answer is a code ----------

export type AuthorizeRequest = {
  client_id: string;
  redirect_uri: string;
  response_type: string;
  scope: string;
  state?: string;
  nonce: string;
  code_challenge: string;
  code_challenge_method: string;
  passToken: string;
  signed: SignedMandate;
};

type CodeRecord = { clientId: string; redirectUri: string; codeChallenge: string; nonce: string; sub: string; over18: boolean; expiresAt: number };

const codeKey = (code: string) => `oidc/code/${code}`;
const loginKey = (mandateId: string) => `oidc/login/${mandateId}`;
/** passId behind a pairwise sub at one shop. Never sent to a shop. */
export const subKey = (clientId: string, sub: string) => `oidc/sub/${clientId}/${sub}`;
const PKCE_CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const PKCE_VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;
const NONCE = /^[A-Za-z0-9._~-]{8,128}$/;

/** Checks the request, the Pass and the passkey signature of the login mandate, then stores a 60 s code. */
export async function authorize(req: AuthorizeRequest, deps: OidcDeps): Promise<{ code: string; redirect: string }> {
  const client = clientOf(req?.client_id);
  const redirectUri = checkRedirect(client, req.redirect_uri, deps.origin);
  if (req.response_type !== 'code') throw new OidcError('unsupported_response_type', 'response_type must be code');
  if (typeof req.scope !== 'string' || !req.scope.split(' ').includes('openid')) throw new OidcError('invalid_scope', 'scope must include openid');
  if (req.code_challenge_method !== 'S256' || typeof req.code_challenge !== 'string' || !PKCE_CHALLENGE.test(req.code_challenge))
    throw new OidcError('invalid_request', 'PKCE with S256 is required');
  if (typeof req.nonce !== 'string' || !NONCE.test(req.nonce)) throw new OidcError('invalid_request', 'nonce is required');
  if (req.state !== undefined && (typeof req.state !== 'string' || req.state.length > 256)) throw new OidcError('invalid_request', 'state is too long');

  let pass: Pass;
  try {
    pass = await verifyPassToken(String(req.passToken ?? ''), deps.secrets.pass, deps.store);
  } catch {
    throw new OidcError('access_denied', 'the Human Pass is not valid', 403);
  }

  const m = req.signed?.mandate;
  const now = deps.now().getTime();
  const expires = m ? Date.parse(m.expiresAt) : NaN;
  if (!m || m.mandateId !== `login_${req.nonce}` || m.merchant !== client.clientId || m.event !== LOGIN_EVENT || m.maxQty !== 0 || m.maxPriceCents !== 0 || m.passId !== pass.passId)
    throw new OidcError('access_denied', 'the signed login does not match this request', 403);
  if (!(expires > now && expires <= now + LOGIN_MANDATE_MAX_MS)) throw new OidcError('access_denied', 'the signed login has expired', 403);
  const verify = deps.verifyMandate ?? realVerifyMandate;
  const { ok } = await verify(req.signed, pass, deps.rpID, deps.origin);
  if (!ok) throw new OidcError('access_denied', 'the passkey signature is not valid', 403);
  if (await deps.store.get(loginKey(m.mandateId))) throw new OidcError('access_denied', 'this signed login was already used', 403);
  await deps.store.set(loginKey(m.mandateId), { at: new Date(now).toISOString() });

  const code = randomBytes(24).toString('base64url');
  const record: CodeRecord = {
    clientId: client.clientId, redirectUri, codeChallenge: req.code_challenge, nonce: req.nonce,
    sub: pairwiseSub(pass.personKey, client.clientId, deps.secrets.pseudonym), over18: pass.claims.over18, expiresAt: now + CODE_TTL_MS,
  };
  await deps.store.set(codeKey(code), record);
  // The fair-share API takes this ID token as proof and must find the person behind the pairwise sub.
  // Server side only: the sub cannot be reversed, so Cosign keeps which Pass it belongs to.
  await deps.store.set(subKey(client.clientId, record.sub), pass.passId);
  const back = new URL(redirectUri);
  back.searchParams.set('code', code);
  if (req.state) back.searchParams.set('state', req.state);
  return { code, redirect: back.toString() };
}

// ---------- Token: the code and the PKCE verifier for an ID token ----------

export type TokenRequest = { grant_type?: string; code?: string; redirect_uri?: string; client_id?: string; code_verifier?: string };
export type TokenResponse = { id_token: string; access_token: string; token_type: 'Bearer'; expires_in: number; scope: 'openid' };

const s256 = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');

/** Exchanges a code once. The code is spent on the first try, whatever the outcome, and dies after 60 s. */
export async function exchangeCode(req: TokenRequest, deps: OidcDeps): Promise<TokenResponse> {
  if (req?.grant_type !== 'authorization_code') throw new OidcError('unsupported_grant_type', 'grant_type must be authorization_code');
  const client = clientOf(req.client_id);
  if (typeof req.code !== 'string' || !req.code) throw new OidcError('invalid_request', 'code is required');
  const record = await deps.store.get<CodeRecord>(codeKey(req.code));
  if (!record) throw new OidcError('invalid_grant', 'the code is unknown or already used');
  await deps.store.set(codeKey(req.code), null);
  const now = deps.now();
  if (now.getTime() > record.expiresAt) throw new OidcError('invalid_grant', 'the code has expired');
  if (record.clientId !== client.clientId) throw new OidcError('invalid_grant', 'the code belongs to another client');
  if (req.redirect_uri !== record.redirectUri) throw new OidcError('invalid_grant', 'redirect_uri does not match');
  if (typeof req.code_verifier !== 'string' || !PKCE_VERIFIER.test(req.code_verifier) || s256(req.code_verifier) !== record.codeChallenge)
    throw new OidcError('invalid_grant', 'the PKCE verifier does not match');

  const key = await signingKey(deps);
  const iat = Math.floor(now.getTime() / 1000);
  // The whole token. Nothing else goes in: no name, no document, no person key, no passId.
  const idToken = await new SignJWT({ nonce: record.nonce, human_verified: true, over_18: record.over18 })
    .setProtectedHeader({ alg: 'ES256', kid: key.kid, typ: 'JWT' })
    .setIssuer(issuerOf(deps.origin))
    .setAudience(client.clientId)
    .setSubject(record.sub)
    .setIssuedAt(iat)
    .setExpirationTime(iat + ID_TOKEN_TTL_S)
    .sign(key.privateKey);
  // There is no userinfo endpoint: the access token is opaque and opens nothing. OAuth requires one in the answer.
  return { id_token: idToken, access_token: randomBytes(16).toString('base64url'), token_type: 'Bearer', expires_in: ID_TOKEN_TTL_S, scope: 'openid' };
}
