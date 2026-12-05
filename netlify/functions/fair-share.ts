import { relyingParty } from '../../server/checkout/signature';
import { authenticateClient } from '../../server/fairshare/client';
import { FairShareError, approvalStatus, confirm, decideApproval, release, reserve, type FairShareDeps } from '../../server/fairshare/fairshare';
import { verifyPassToken } from '../../server/identity/pass';
import { getStore } from '../../server/store';

// The fair-share API for shop servers (issue #3). Every shop call carries client_secret_basic auth.
//   POST /api/fair-share/reserve               event, qty, faceCents, proof { idToken } or { mandate }
//   POST /api/fair-share/confirm               reservationId, ticketIds (optional)
//   POST /api/fair-share/release               reservationId
//   GET  /api/fair-share/approval/:id          the approval status, with a reservationId once approved
// And one call for the person, not the shop, authenticated by their pass token:
//   POST /api/fair-share/approval/:id/decide   passToken, approve, signed (a passkey-signed mandate)

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

function deps(req: Request): FairShareDeps {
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

async function body(req: Request): Promise<Record<string, unknown>> {
  const b = await req.json().catch(() => null);
  return b && typeof b === 'object' ? (b as Record<string, unknown>) : {};
}

export default async (req: Request) => {
  const route = new URL(req.url).pathname.replace(/^\/api\/fair-share/, '').replace(/\/+$/, '');
  try {
    const d = deps(req);
    const decide = /^\/approval\/([A-Za-z0-9_-]+)\/decide$/.exec(route);
    if (decide && req.method === 'POST') {
      const b = await body(req);
      let pass;
      try {
        pass = await verifyPassToken(String(b.passToken ?? ''), d.secrets.pass, d.store);
      } catch {
        return json({ error: 'the Human Pass is not valid' }, 401);
      }
      return json(await decideApproval(decide[1], pass, { approve: b.approve === true, signed: b.signed as never }, d));
    }

    const clientId = authenticateClient(req.headers.get('authorization'), d.secrets.pass);
    if (!clientId) return json({ error: 'unauthorized' }, 401);
    const approval = /^\/approval\/([A-Za-z0-9_-]+)$/.exec(route);
    if (approval && req.method === 'GET') return json(await approvalStatus(clientId, approval[1], d));
    if (req.method !== 'POST') return json({ error: 'not_found' }, 404);
    if (route === '/reserve') return json(await reserve(clientId, (await body(req)) as never, d));
    if (route === '/confirm') return json(await confirm(clientId, await body(req), d));
    if (route === '/release') return json(await release(clientId, await body(req), d));
    return json({ error: 'not_found' }, 404);
  } catch (error) {
    if (error instanceof FairShareError) return json({ error: error.message }, error.status);
    // Never echo a secret: the message is ours, not the request's.
    return json({ error: error instanceof Error ? error.message : 'server_error' }, 500);
  }
};

export const config = { path: '/api/fair-share/*' };
