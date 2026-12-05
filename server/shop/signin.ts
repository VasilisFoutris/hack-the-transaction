// The shop's own backend in the demo: what Inter Tickets or Milan Store would run after "Sign in with Cosign".
// It trades the code for an ID token, checks the token against Cosign's published keys and keeps only the claims.
import { createLocalJWKSet, jwtVerify } from 'jose';
import { exchangeCode, issuerOf, jwks, type OidcDeps } from '../identity/oidc';

export type ShopCallback = { clientId: string; code: string; codeVerifier: string; redirectUri: string; nonce: string };
/** What the shop knows about the person after sign in. */
export type ShopView = { sub: string; human_verified: boolean; over_18?: boolean; iss: string; aud: string; exp: number; claimNames: string[] };

export async function shopSignIn(cb: ShopCallback, deps: OidcDeps): Promise<ShopView> {
  const tokens = await exchangeCode(
    { grant_type: 'authorization_code', code: cb.code, redirect_uri: cb.redirectUri, client_id: cb.clientId, code_verifier: cb.codeVerifier },
    deps,
  );
  // The shop would fetch <issuer>/jwks over HTTP. In this demo it runs next to the issuer, so it reads the same document.
  const keySet = createLocalJWKSet(await jwks(deps));
  const { payload } = await jwtVerify(tokens.id_token, keySet, { issuer: issuerOf(deps.origin), audience: cb.clientId, algorithms: ['ES256'], currentDate: deps.now() });
  if (payload.nonce !== cb.nonce) throw new Error('the ID token nonce does not match');
  if (typeof payload.sub !== 'string' || payload.human_verified !== true) throw new Error('the ID token is missing its claims');
  return {
    sub: payload.sub,
    human_verified: true,
    ...(typeof payload.over_18 === 'boolean' ? { over_18: payload.over_18 } : {}),
    iss: String(payload.iss),
    aud: cb.clientId,
    exp: Number(payload.exp),
    claimNames: Object.keys(payload).sort(),
  };
}
