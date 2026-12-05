import { DEMO_EVENT_RECORD } from '../../shared/types';
import { closeEvent, readBill } from '../../server/billing/close';
import { readOrganiser, registerOrganiser, type BillingDeps } from '../../server/billing/organiser';
import { lastScalper } from '../../server/scalper/run';
import { getStore } from '../../server/store';

/**
 * The organiser: GET reads its state, POST { action: 'register', name } saves a test card,
 * POST { action: 'close' } closes the derby and bills it. The bill holds counts and amounts only.
 */

const json = (body: unknown, status = 200) => Response.json(body, { status });

async function state(deps: BillingDeps) {
  const [organiser, bill, scalper] = await Promise.all([readOrganiser(deps.store), readBill(deps.store), lastScalper(deps.store)]);
  return { organiser, event: DEMO_EVENT_RECORD, bill, scalper };
}

export default async (req: Request) => {
  const deps: BillingDeps = { store: getStore(), pay: { secretKey: process.env.STRIPE_SECRET_KEY }, now: () => new Date() };
  try {
    if (req.method === 'GET') return json({ ...(await state(deps)), replayed: false, seed: false });
    if (req.method !== 'POST') return json({ error: 'GET or POST only' }, 405);
    const body = (await req.json().catch(() => null)) as { action?: unknown; name?: unknown } | null;
    if (body?.action === 'register') {
      const r = await registerOrganiser(typeof body.name === 'string' ? body.name : '', deps);
      return json({ ...(await state(deps)), replayed: r.replayed, seed: r.seed });
    }
    if (body?.action === 'close') {
      const bill = await closeEvent(DEMO_EVENT_RECORD.eventId, deps);
      return json({ ...(await state(deps)), replayed: bill.replayed, seed: false });
    }
    return json({ error: 'action must be register or close' }, 400);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : String(error) }, 500);
  }
};

export const config = { path: '/api/organiser' };
