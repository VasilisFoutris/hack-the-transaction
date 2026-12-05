import { OidcError, oidcDeps } from '../../server/identity/oidc';
import { shopSignIn, type ShopCallback } from '../../server/shop/signin';

// The demo shops' backend for "Sign in with Cosign": POST { clientId, code, codeVerifier, redirectUri, nonce }.
// Answers with what the shop now knows: a pairwise sub, human_verified and over_18. Nothing else.

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const body = (await req.json().catch(() => null)) as Partial<ShopCallback> | null;
  const fields = ['clientId', 'code', 'codeVerifier', 'redirectUri', 'nonce'] as const;
  if (!body || fields.some((f) => typeof body[f] !== 'string' || !body[f])) return json({ error: `${fields.join(', ')} are required` }, 400);
  try {
    return json({ shop: await shopSignIn(body as ShopCallback, oidcDeps(req)) });
  } catch (error) {
    if (error instanceof OidcError) return json({ error: error.description }, error.status);
    return json({ error: error instanceof Error ? error.message : String(error) }, 400);
  }
};

export const config = { path: '/api/shop/callback' };
