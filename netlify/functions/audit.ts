import { listAudit } from '../../server/checkout/audit';
import { getStore } from '../../server/store';

// Every decision, oldest first, with pseudonyms only and the last scalper run.

export default async (req: Request) => {
  if (req.method !== 'GET') return Response.json({ error: 'GET only' }, { status: 405 });
  try {
    const store = getStore();
    const [items, scalper] = await Promise.all([listAudit(store), store.get('scalper/last')]);
    return Response.json({ items, scalper });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
};

export const config = { path: '/api/audit' };
