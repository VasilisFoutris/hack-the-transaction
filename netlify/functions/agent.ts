import { checkoutDeps } from '../../server/checkout/decide';
import { parseAgentBody, runTicketAgent } from '../../server/agent/ticket-agent';

/**
 * POST { prompt, passToken, signed?, priceCents?, deviceId? } → Answer<{ reply, decision?, steps }>.
 * The decision always comes from the checkout, live; see runTicketAgent for when Claude answers.
 */
export default async (req: Request) => {
  const body = parseAgentBody(await req.json().catch(() => ({})));
  if (typeof body === 'string') return Response.json({ error: body }, { status: 400 });
  try {
    return Response.json(await runTicketAgent(body, checkoutDeps(req)));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
};

export const config = { path: '/api/agent' };
