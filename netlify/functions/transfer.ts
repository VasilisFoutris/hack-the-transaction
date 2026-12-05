import { checkoutDeps } from '../../server/checkout/decide';
import { transfer } from '../../server/checkout/transfer';
import type { SignedMandate } from '../../shared/types';

// A ticket moves between two Passes at face value and counts against the new holder's cap.

const json = (body: unknown, status = 200) => Response.json(body, { status });

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const body = (await req.json().catch(() => null)) as { ticketId?: unknown; fromPassToken?: unknown; toPassToken?: unknown; priceCents?: unknown; accept?: unknown } | null;
  if (!body || typeof body.ticketId !== 'string' || typeof body.fromPassToken !== 'string' || typeof body.toPassToken !== 'string')
    return json({ error: 'ticketId, fromPassToken and toPassToken are required' }, 400);
  if (body.priceCents !== undefined && (typeof body.priceCents !== 'number' || !Number.isInteger(body.priceCents)))
    return json({ error: 'priceCents must be a whole number of cents' }, 400);
  // The friend takes the ticket only with a signed acceptance, so nobody is handed a ticket they did not ask for.
  if (!body.accept || typeof body.accept !== 'object') return json({ error: 'accept, the friend\'s signed acceptance, is required' }, 400);
  try {
    const opts = { accept: body.accept as SignedMandate, ...(typeof body.priceCents === 'number' ? { priceCents: body.priceCents } : {}) };
    const decision = await transfer(body.ticketId, body.fromPassToken, body.toPassToken, checkoutDeps(req), opts);
    return json({ replayed: false, seed: false, ...decision });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return json({ error: message }, message === 'test mode keys only' ? 400 : 500);
  }
};

export const config = { path: '/api/transfer' };
