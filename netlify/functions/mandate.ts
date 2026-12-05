import type { SignedMandate } from '../../shared/types';
import { relyingParty, verifyMandate } from '../../server/checkout/signature';
import { verifyPassToken } from '../../server/identity/pass';
import { capKey } from '../../server/checkout/cap';
import { reserve } from '../../server/checkout/hold';
import { getStore } from '../../server/store';

// Checks that the Pass credential signed exactly this mandate, then holds its tickets against the
// person's cap (issue #1, AC3.2). Body: a SignedMandate plus the passToken.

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
    if (!ok) return json({ valid: false, reason: 'bad_signature', replayed: false, seed: false });
    // An acceptance of a transfer is signed the same way but buys nothing, so it holds nothing.
    if (body.mandate.mandateId.startsWith('accept_')) return json({ valid: true, reason: 'ok', replayed: false, seed: false });
    const held = await reserve(getStore(), body.mandate, capKey(pass.personKey, body.mandate.event, process.env.PSEUDONYM_SECRET ?? ''), new Date());
    // valid speaks for the signature; holding says whether the cap had room for the mandate's tickets.
    return json({ valid: true, holding: held.ok, reason: held.ok ? 'ok' : held.reason, used: held.used, held: held.held, replayed: false, seed: false });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : String(error) }, 500);
  }
};

export const config = { path: '/api/mandate' };
