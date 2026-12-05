import { checkoutDeps } from '../../server/checkout/decide';
import { runScalper } from '../../server/scalper/run';

// The scalper script: 34 made up accounts. With cosign off it counts a plain per account limit,
// with cosign on every account enrols and buys through the real checkout. The run is a simulation
// (made up accounts and a simulated card), so it always answers seed: true and the screen says Simulated.

const json = (body: unknown, status = 200) => Response.json(body, { status });

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const body = (await req.json().catch(() => null)) as { cosign?: unknown } | null;
  if (!body || typeof body.cosign !== 'boolean') return json({ error: 'cosign (true or false) is required' }, 400);
  try {
    const result = await runScalper(checkoutDeps(req), { cosign: body.cosign });
    return json({ ...result, replayed: false, seed: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return json({ error: message }, message === 'test mode keys only' ? 400 : 500);
  }
};

export const config = { path: '/api/scalper' };
