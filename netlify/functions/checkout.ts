import type { PurchaseRequest } from '../../shared/types';
import { checkoutDeps, decideAnswer } from '../../server/checkout/decide';

// One purchase: every check runs before Stripe is asked to charge. Answers Answer<Decision>.

const json = (body: unknown, status = 200) => Response.json(body, { status });

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const body = (await req.json().catch(() => null)) as PurchaseRequest | null;
  if (!body || typeof body !== 'object' || typeof body.passToken !== 'string' || typeof body.cardToken !== 'string')
    return json({ error: 'a PurchaseRequest is required' }, 400);
  try {
    return json(await decideAnswer(body, checkoutDeps(req)));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return json({ error: message }, message === 'test mode keys only' ? 400 : 500);
  }
};

export const config = { path: '/api/checkout' };
