import { OidcError, authorize, discovery, exchangeCode, jwks, oidcDeps, type AuthorizeRequest, type TokenRequest } from '../../server/identity/oidc';

// Sign in with Cosign, the OpenID Connect provider. Issuer <origin>/oidc:
//   GET  /oidc/.well-known/openid-configuration  discovery
//   GET  /oidc/jwks                               the public signing key
//   POST /oidc/authorize                          the consent page sends the signed login, gets a code (JSON)
//   POST /oidc/token                              code + PKCE verifier for an ID token (form or JSON)

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store', ...extra } });
const CORS = { 'access-control-allow-origin': '*' };

async function bodyOf(req: Request): Promise<Record<string, unknown>> {
  const type = req.headers.get('content-type') ?? '';
  if (type.includes('application/x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(await req.text()));
  const body = await req.json().catch(() => null);
  return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
}

export default async (req: Request) => {
  const route = new URL(req.url).pathname.replace(/^\/oidc/, '').replace(/\/+$/, '');
  try {
    const deps = oidcDeps(req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...CORS, 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST' } });
    if (route === '/.well-known/openid-configuration' && req.method === 'GET') return json(discovery(deps.origin), 200, CORS);
    if (route === '/jwks' && req.method === 'GET') return json(await jwks(deps), 200, CORS);
    if (route === '/authorize' && req.method === 'POST') return json(await authorize((await bodyOf(req)) as unknown as AuthorizeRequest, deps));
    if (route === '/token' && req.method === 'POST') return json(await exchangeCode((await bodyOf(req)) as TokenRequest, deps), 200, CORS);
    return json({ error: 'not_found' }, 404);
  } catch (error) {
    if (error instanceof OidcError) return json({ error: error.error, error_description: error.description }, error.status, CORS);
    return json({ error: 'server_error', error_description: error instanceof Error ? error.message : String(error) }, 500);
  }
};

export const config = { path: '/oidc/*' };
