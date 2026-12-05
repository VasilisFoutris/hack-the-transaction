import type { SignedMandate } from '../../shared/types';
import { relyingParty, verifyMandate } from '../../server/checkout/signature';
import { verifyPassToken } from '../../server/identity/pass';
import { getStore } from '../../server/store';

// Checks that the Pass credential signed exactly this mandate. Body: a SignedMandate plus the passToken.

const json = (body: unknown, status = 200) => Response.json(body, { status });

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const body = (await req.json().catch(() => null)) as (SignedMandate & { passToken?: unknown }) | null;
  if (!body || typeof body !== 'object' || !body.mandate || typeof body.assertion !== 'string') return json({ error: 'mandate, assertion, kind and passToken are required' }, 400);
  try {
    let pass;
    try {
      pass = await verifyPassToken(String(body.passToken ?? ''), process.env.PASS_TOKEN_SECRET ?? '', getStore());
    } catch {
      return json({ valid: false, reason: 'bad_pass', replayed: false, seed: false });
    }
    const { rpID, origin } = relyingParty(req);
    const { ok } = await verifyMandate({ mandate: body.mandate, assertion: body.assertion, kind: body.kind }, pass, rpID, origin);
    return json({ valid: ok, reason: ok ? 'ok' : 'bad_signature', replayed: false, seed: false });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : String(error) }, 500);
  }
};

export const config = { path: '/api/mandate' };
