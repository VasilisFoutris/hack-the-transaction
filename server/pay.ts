import Stripe from 'stripe';

export type PaymentInput = { amount: number; currency: string; description: string };
export type Payment = { id: string; status: string; amount: number; currency: string };

type Intents = {
  create(params: Record<string, unknown>): Promise<Payment>;
  retrieve(id: string): Promise<Payment>;
};
/** A card PaymentMethod as Stripe returns it: the fingerprint is the same for every use of one card number. */
export type CardMethod = { id: string; card?: { fingerprint?: string | null } | null };
type Methods = { create(params: Record<string, unknown>): Promise<CardMethod> };
/** The part of the Stripe client Cosign uses. paymentMethods is optional so older fakes still fit. */
export type PayClient = { paymentIntents: Intents; paymentMethods?: Methods };
export type PayDeps = {
  secretKey: string | undefined;
  /** Replaced in tests. The default builds a Stripe client. */
  makeClient?: (key: string) => PayClient;
};

/** Only test mode keys exist in a hackathon repository. Anything else stops here, before any call. */
export function assertTestKey(key: string | undefined): string {
  if (!key) throw new Error('STRIPE_SECRET_KEY is not set');
  if (!key.startsWith('sk_test_')) throw new Error('test mode keys only');
  return key;
}

const defaultClient = (key: string) => new Stripe(key) as unknown as PayClient;

function client({ secretKey, makeClient = defaultClient }: PayDeps) {
  return makeClient(assertTestKey(secretKey));
}

const summary = ({ id, status, amount, currency }: Payment): Payment => ({ id, status, amount, currency });

/** Creates a PaymentIntent and confirms it with Stripe's test Visa card. Nothing here touches real money. */
export async function createPayment(input: PaymentInput, deps: PayDeps): Promise<Payment> {
  const stripe = client(deps);
  const intent = await stripe.paymentIntents.create({
    amount: input.amount,
    currency: input.currency,
    description: input.description,
    payment_method: 'pm_card_visa',
    confirm: true,
    automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
  });
  return summary(intent);
}

export async function readPayment(id: string, deps: PayDeps): Promise<Payment> {
  return summary(await client(deps).paymentIntents.retrieve(id));
}

/** Turns a test card token into a PaymentMethod and reads its fingerprint. */
async function cardMethod(cardToken: string, stripe: PayClient): Promise<{ id: string; fingerprint: string }> {
  if (!stripe.paymentMethods) throw new Error('this Stripe client cannot create payment methods');
  const method = await stripe.paymentMethods.create({ type: 'card', card: { token: cardToken } });
  const fingerprint = method.card?.fingerprint;
  if (!fingerprint) throw new Error('Stripe gave no card fingerprint');
  return { id: method.id, fingerprint };
}

/** The card's fingerprint: one card number gives one fingerprint, whichever Pass pays with it. */
export async function cardFingerprint(cardToken: string, deps: PayDeps): Promise<string> {
  return (await cardMethod(cardToken, client(deps))).fingerprint;
}

export type TicketCharge = { paymentId: string; status: string; fingerprint: string };

/** Charges a ticket in euro on the card behind a test token, confirmed at once with no redirect. */
export async function chargeTicket(input: { cardToken: string; amountCents: number; description: string }, deps: PayDeps): Promise<TicketCharge> {
  const stripe = client(deps);
  const method = await cardMethod(input.cardToken, stripe);
  const intent = await stripe.paymentIntents.create({
    amount: input.amountCents,
    currency: 'eur',
    description: input.description,
    payment_method: method.id,
    confirm: true,
    automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
  });
  return { paymentId: intent.id, status: intent.status, fingerprint: method.fingerprint };
}
