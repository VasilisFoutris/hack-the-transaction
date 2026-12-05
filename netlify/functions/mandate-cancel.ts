import { cancel } from '../../server/checkout/hold';
import { verifyPassToken } from '../../server/identity/pass';
import { getStore } from '../../server/store';

// Cancels a mandate the person signed. Its held tickets go back to the cap at once (issue #1, AC3.6).
// Body: { passToken, mandateId }.

const json = (body: unknown, status = 200) => Response.json(body, { status });

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const body = (await req.json().catch(() => null)) as { passToken?: unknown; mandateId?: unknown } | null;
  if (!body || typeof body.mandateId !== 'string' || typeof body.passToken !== 'string') return json({ error: 'passToken and mandateId are required' }, 400);
  const store = getStore();
  try {
    const pass = await verifyPassToken(body.passToken, process.env.PASS_TOKEN_SECRET ?? '', store).catch(() => null);
    if (!pass) return json({ cancelled: false, reason: 'bad_pass', replayed: false, seed: false });
    const done = await cancel(store, body.mandateId, pass.passId);
    return json({ cancelled: done, reason: done ? 'ok' : 'bad_signature', replayed: false, seed: false });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : String(error) }, 500);
  }
};

export const config = { path: '/api/mandate/cancel' };
