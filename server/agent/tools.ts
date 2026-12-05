import type { Answer, Decision, SignedMandate } from '../../shared/types';
import { DEMO } from '../../shared/types';
import { decideAnswer, type CheckoutDeps } from '../checkout/decide';
import type { Tool } from './loop';

export const BUY_TICKET = 'buy_ticket';

export type BuyTicketInput = { event: string; qty: number; maxPriceCents: number };
/** What the tool hands back to the model: the checkout decision, the price the shop asked and the limit from the person's sentence. */
export type BuyTicketOutput = Decision & { priceCents: number; maxPriceCents: number };

export type BuyTicketContext = {
  passToken: string;
  signed?: SignedMandate;
  deps: CheckoutDeps;
  cardToken: string;
  deviceId: string;
  /** The shop's price for one ticket, in cents. Default: the demo event's face value (6000). Step 4 offers a 12000 premium seat. */
  priceCents?: number;
  /** Called with every decision, replayed and seed included, so the caller can answer with it. */
  onDecision?: (answer: Answer<Decision>) => void;
};

const numberOrNaN = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? n : NaN);

/**
 * The agent's one tool: buys tickets through the checkout with actor 'agent' and the mandate the person
 * signed. The shop sets the price, never the model: it comes from the context (the ticket on offer), so
 * the model cannot talk a €120 seat down to €60. maxPriceCents is the model's reading of the person's
 * sentence ("up to €80"); the signed mandate stays the only limit that binds, and decide checks it.
 */
export function buyTicketTool(ctx: BuyTicketContext): Tool {
  return {
    name: BUY_TICKET,
    description:
      "Buys tickets for an event with the person's Human Pass, inside the mandate she signed. The shop sets the price. " +
      'Returns the checkout decision: outcome "allowed" means bought; "ask" means the purchase is outside the mandate and the person has been asked to approve it; ' +
      '"refused" and "step_up" mean nothing was bought. reason says why.',
    input_schema: {
      type: 'object',
      properties: {
        event: { type: 'string', description: `The event id, for the derby "${DEMO.event}"` },
        qty: { type: 'integer', minimum: 1, description: 'How many tickets to buy' },
        maxPriceCents: { type: 'integer', minimum: 1, description: 'The most the person said she would pay for one ticket, in euro cents (€80 is 8000)' },
      },
      required: ['event', 'qty', 'maxPriceCents'],
      additionalProperties: false,
    },
    async run(input) {
      const raw = (input ?? {}) as Partial<Record<keyof BuyTicketInput, unknown>>;
      const event = typeof raw.event === 'string' ? raw.event : '';
      const qty = numberOrNaN(raw.qty);
      const maxPriceCents = numberOrNaN(raw.maxPriceCents);
      const priceCents = ctx.priceCents ?? DEMO.faceCents;
      const answer = await decideAnswer(
        { passToken: ctx.passToken, merchant: DEMO.merchant, event, qty, priceCents, actor: 'agent', signed: ctx.signed, cardToken: ctx.cardToken, deviceId: ctx.deviceId },
        ctx.deps,
      );
      ctx.onDecision?.(answer);
      const { replayed: _r, seed: _s, ...decision } = answer;
      return { ...decision, priceCents, maxPriceCents } satisfies BuyTicketOutput;
    },
  };
}
