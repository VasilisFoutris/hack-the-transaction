import type { Answer, Decision, SignedMandate } from '../../shared/types';
import { DEMO, TEST_CARDS } from '../../shared/types';
import type { CheckoutDeps } from '../checkout/decide';
import { keyOf, withFallback } from '../fallback';
import { runAgent, type AgentStep } from './loop';
import { BUY_TICKET, buyTicketTool, type BuyTicketInput } from './tools';

/** What POST /api/agent takes. priceCents is the shop's price for the ticket on offer: 6000 by default, 12000 for step 4. */
export type AgentBody = { prompt: string; passToken: string; signed?: SignedMandate; priceCents?: number; deviceId?: string };
export type AgentReply = { reply: string; decision?: Decision; steps: AgentStep[] };

/** Maria's sentence on screen, and the limit it states. */
export const MARIA_PROMPT = 'One more ticket for the derby, up to €80';
export const MARIA_MAX_CENTS = 8000;
export const MARIA_DEVICE = 'device-maria';

export const AGENT_SYSTEM = [
  "You are Maria's ticket agent. Maria holds a Cosign Human Pass and signed a mandate that lets you buy tickets for her inside its limits.",
  `The derby is event "${DEMO.event}" at ${DEMO.merchant}. Read her sentence, then call ${BUY_TICKET} once with the event, the quantity`,
  'and the most she said she would pay for one ticket, in euro cents. The shop sets the price, not you.',
  'Then answer in one or two short sentences from the decision the tool returned: what happened and why.',
  'If the outcome is "ask", say that Maria has been asked to approve it. Never claim a purchase the tool did not make. No dashes.',
  'Keep two limits apart: her mandate lets you buy 1 ticket at up to €80, while her cap is 2 tickets per match across every shop. Never say the mandate allows 2 tickets.',
  'Never quote ticket ids, payment ids or codes. Write plain English without colons.',
].join(' ');

/** Checks the request body. Returns the body or an error message for a 400. */
export function parseAgentBody(raw: unknown): AgentBody | string {
  const b = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (typeof b.prompt !== 'string' || !b.prompt.trim() || b.prompt.length > 2000) return 'prompt is required, at most 2000 characters';
  if (typeof b.passToken !== 'string' || !b.passToken) return 'passToken is required';
  if (b.signed !== undefined && b.signed !== null && typeof b.signed !== 'object') return 'signed must be a signed mandate';
  if (b.priceCents !== undefined && !(Number.isInteger(b.priceCents) && (b.priceCents as number) >= 1 && (b.priceCents as number) <= 1_000_000)) return 'priceCents must be a whole number of cents';
  if (b.deviceId !== undefined && typeof b.deviceId !== 'string') return 'deviceId must be a string';
  return {
    prompt: b.prompt,
    passToken: b.passToken,
    ...(b.signed ? { signed: b.signed as SignedMandate } : {}),
    ...(b.priceCents !== undefined ? { priceCents: b.priceCents as number } : {}),
    ...(b.deviceId ? { deviceId: b.deviceId as string } : {}),
  };
}

const euros = (cents: number) => `€${cents % 100 === 0 ? cents / 100 : (cents / 100).toFixed(2)}`;

/** The reply the scripted agent gives for a decision. Plain sentences, no model text. */
export function replyFor(d: Decision, priceCents: number, maxCents: number): string {
  const count = `Your cap shows ${d.used} of ${d.cap}.`;
  switch (d.reason) {
    case 'ok': return `I bought one derby ticket for ${euros(priceCents)}, within your mandate. ${count}`;
    case 'outside_mandate': return `This ticket costs ${euros(priceCents)}, more than the ${euros(maxCents)} your mandate allows, so I asked you to approve it.`;
    case 'cap_full': return `I did not buy it because you already hold ${d.used} of ${d.cap} tickets for this match.`;
    case 'expired': return 'Your mandate has expired, so I did not buy it. Sign a new one and I will try again.';
    case 'not_yet': return 'I will buy it when the sale starts, because that is when your mandate opens.';
    case 'cancelled': return 'I did not buy it because you cancelled this mandate.';
    case 'bad_signature': return 'I did not buy it because no mandate signed with your Pass covers this purchase.';
    case 'bad_pass': return 'I did not buy it because your Human Pass is not valid.';
    case 'shared_card':
    case 'shared_device': return 'I did not buy it yet, because the shop wants an extra check on this payment first.';
  }
}

/**
 * Maria's ticket agent. With ANTHROPIC_API_KEY, Claude runs the tool loop through withFallback('agent').
 * Without a key, or when the live run fails, times out or would replay, a scripted agent calls the same
 * buy_ticket tool with the demo request, so the decision is always computed now and never replayed from a
 * recording. The scripted answer carries seed: true, so the screen shows Simulated.
 * replayed and seed also turn true when the Stripe charge answered from a recording.
 */
export async function runTicketAgent(body: AgentBody, deps: CheckoutDeps, client?: Parameters<typeof runAgent>[1]): Promise<Answer<AgentReply>> {
  let last: Answer<Decision> | undefined;
  const priceCents = body.priceCents ?? DEMO.faceCents;
  const tool = buyTicketTool({
    passToken: body.passToken,
    signed: body.signed,
    deps,
    cardToken: TEST_CARDS.maria,
    deviceId: body.deviceId ?? MARIA_DEVICE,
    priceCents,
    onDecision: (a) => { last = a; },
  });
  const maxCents = body.signed?.mandate?.maxPriceCents ?? MARIA_MAX_CENTS;
  const strip = ({ replayed: _r, seed: _s, ...d }: Answer<Decision>): Decision => d;

  if (process.env.ANTHROPIC_API_KEY) {
    try {
      const live = await withFallback('agent', () => runAgent({ system: AGENT_SYSTEM, prompt: body.prompt, tools: [tool] }, client), { key: keyOf(body.prompt), timeoutMs: 20000 });
      if (!live.replayed) {
        return { reply: live.data.reply, steps: live.data.steps, ...(last ? { decision: strip(last) } : {}), replayed: last?.replayed ?? false, seed: last?.seed ?? false };
      }
    } catch { /* falls through to the scripted agent */ }
    // A live run that bought before it failed keeps that decision: buying again would count twice.
    if (last) {
      const decision = strip(last);
      return { reply: replyFor(decision, priceCents, maxCents), decision, steps: [], replayed: last.replayed, seed: true };
    }
  }

  const input: BuyTicketInput = { event: DEMO.event, qty: 1, maxPriceCents: MARIA_MAX_CENTS };
  const output = await tool.run(input);
  if (!last) throw new Error('the scripted agent made no decision');
  const decision = strip(last);
  return { reply: replyFor(decision, priceCents, maxCents), decision, steps: [{ tool: BUY_TICKET, input, output }], replayed: last.replayed, seed: true };
}
