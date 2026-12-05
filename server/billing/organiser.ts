import type { Organiser } from '../../shared/types';
import { DEMO_ORGANISER } from '../../shared/types';
import { keyOf, withFallback } from '../fallback';
import { assertTestKey, saveCard, type PayDeps } from '../pay';
import type { Store } from '../store';

export type BillingDeps = {
  store: Store;
  pay: PayDeps;
  now: () => Date;
  /** Where the Stripe recordings live. Default: demo/recordings under the working directory. */
  recordingsDir?: string;
};

export const organiserKey = (organiserId: string) => `organiser/${organiserId}`;

/** The organiser as stored, or the demo config with no card before registration. */
export async function readOrganiser(store: Store, organiserId: string = DEMO_ORGANISER.organiserId): Promise<Organiser> {
  return (await store.get<Organiser>(organiserKey(organiserId))) ?? { ...DEMO_ORGANISER, terms: { ...DEMO_ORGANISER.terms } };
}

/**
 * Registers the demo organiser: a Stripe test customer with the test Visa saved for later (AC9.1). Nothing is
 * charged. A second registration keeps the card already saved. A Stripe failure replays the recording.
 */
export async function registerOrganiser(name: string, deps: BillingDeps): Promise<{ organiser: Organiser; replayed: boolean; seed: boolean }> {
  const current = await readOrganiser(deps.store);
  if (current.card && current.stripeCustomerId) return { organiser: current, replayed: false, seed: false };
  const clean = name.trim().slice(0, 80) || DEMO_ORGANISER.name;
  // A live key stops here, before withFallback could replay around the guard.
  if (deps.pay.secretKey) assertTestKey(deps.pay.secretKey);
  const saved = await withFallback('billing-save-card', () => saveCard({ name: clean }, deps.pay), { key: keyOf('pm_card_visa'), dir: deps.recordingsDir });
  const organiser: Organiser = {
    ...current,
    name: clean,
    stripeCustomerId: saved.data.customerId,
    paymentMethodId: saved.data.paymentMethodId,
    card: { brand: saved.data.brand, last4: saved.data.last4 },
    registeredAt: deps.now().toISOString(),
  };
  await deps.store.set(organiserKey(organiser.organiserId), organiser);
  return { organiser, replayed: saved.replayed, seed: saved.seed };
}
