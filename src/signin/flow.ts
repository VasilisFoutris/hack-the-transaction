// The browser half of "Sign in with Cosign". The shop starts the flow (PKCE verifier, state and nonce kept in
// sessionStorage), the Cosign consent page signs the login with the Pass credential, the shop backend trades
// the code for an ID token. In the demo both sides run on one origin, so one sessionStorage holds both.
import { OIDC_CLIENTS, type OidcClient } from '../../shared/types';
import { toBase64Url } from '../../server/checkout/challenge';

/** The Pass this browser holds, saved by step 2 after the bank check. Cosign's side of the demo reads it. */
export type Wallet = { passToken: string; passId: string };
/** What the shop remembers between the button and the callback. */
type Pending = { verifier: string; state: string; nonce: string; redirectUri: string };
/** What the shop's backend answered: the verified claims of the ID token. */
export type ShopView = { sub: string; human_verified: boolean; over_18?: boolean; iss: string; aud: string; exp: number; claimNames: string[] };

const WALLET = 'cosign.wallet';
const pendingKey = (clientId: string) => `cosign.signin.${clientId}`;
const viewKey = (clientId: string) => `cosign.shopview.${clientId}`;

const read = <T,>(k: string): T | null => {
  try { return JSON.parse(sessionStorage.getItem(k) ?? 'null') as T | null; } catch { return null; }
};
const write = (k: string, v: unknown) => {
  try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* storage refused */ }
};

export const saveWallet = (w: Wallet) => write(WALLET, w);
export const readWallet = () => read<Wallet>(WALLET);
export const readShopView = (clientId: string) => read<ShopView>(viewKey(clientId));
export const saveShopView = (clientId: string, v: ShopView | null) => write(viewKey(clientId), v);

const random = (n = 32) => toBase64Url(crypto.getRandomValues(new Uint8Array(n)));
const s256 = async (verifier: string) => toBase64Url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));

export const clientOf = (id: string | null): OidcClient | null => (id && Object.hasOwn(OIDC_CLIENTS, id) ? OIDC_CLIENTS[id] : null);
export const callbackPath = (clientId: string) => `/shop/${clientId}/callback`;

/** The shop's "Sign in with Cosign" button: keeps the PKCE verifier, state and nonce, then opens Cosign's consent page. */
export async function startSignIn(clientId: string): Promise<void> {
  const verifier = random();
  const pending: Pending = { verifier, state: random(16), nonce: random(16), redirectUri: `${location.origin}${callbackPath(clientId)}` };
  write(pendingKey(clientId), pending);
  const q = new URLSearchParams({
    client_id: clientId, redirect_uri: pending.redirectUri, response_type: 'code', scope: 'openid',
    state: pending.state, nonce: pending.nonce, code_challenge: await s256(verifier), code_challenge_method: 'S256',
  });
  location.assign(`/cosign/authorize?${q}`);
}

/** The callback: checks the state, then hands code and verifier to the shop's backend. Each pending sign in is used once. */
export async function finishSignIn(clientId: string, params: URLSearchParams): Promise<ShopView> {
  const pending = read<Pending>(pendingKey(clientId));
  write(pendingKey(clientId), null);
  if (params.get('error')) throw new Error('You did not sign in, so the shop got nothing.');
  if (!pending || params.get('state') !== pending.state) throw new Error('Signing in did not start on this page, so start again from step 2.');
  const res = await fetch('/api/shop/callback', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ clientId, code: params.get('code') ?? '', codeVerifier: pending.verifier, redirectUri: pending.redirectUri, nonce: pending.nonce }),
  });
  const body = (await res.json().catch(() => ({}))) as { shop?: ShopView; error?: string };
  if (!res.ok || !body.shop) throw new Error(body.error ?? `The shop answered ${res.status}`);
  saveShopView(clientId, body.shop);
  return body.shop;
}
