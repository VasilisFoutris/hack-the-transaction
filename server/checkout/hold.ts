import type { Mandate } from '../../shared/types';
import { CAP_PER_EVENT } from '../../shared/types';
import type { Store } from '../store';
import { fitsCap, readUsed } from './cap';
import { mandateUsedKey } from './mandate';

/**
 * A signed mandate holds its tickets against the person's cap from the moment it is signed
 * (issue #1, AC3.2), so an agent with a mandate never finds the cap already full. What a hold
 * keeps is what the mandate has not bought yet. An expired or cancelled hold keeps nothing,
 * so its tickets go back on their own (AC3.3, AC3.6).
 */
export type Hold = { mandateId: string; passId: string; capKey: string; maxQty: number; expiresAt: string; cancelled?: boolean };

const holdKey = (mandateId: string) => `mandate-hold/${mandateId}`;

export const getHold = (store: Store, mandateId: string) => store.get<Hold>(holdKey(mandateId));

/** Tickets a hold still keeps at this moment. */
async function keeps(store: Store, h: Hold, now: Date): Promise<number> {
  if (h.cancelled || Date.parse(h.expiresAt) <= now.getTime()) return 0;
  const bought = (await store.get<number>(mandateUsedKey(h.mandateId))) ?? 0;
  return Math.max(0, h.maxQty - bought);
}

/** Tickets held for this person and event by live mandates, leaving out one mandate when given. */
export async function heldFor(store: Store, capKey: string, now: Date, except?: string): Promise<number> {
  let held = 0;
  for (const k of await store.list('mandate-hold/')) {
    const h = await store.get<Hold>(k);
    if (h && h.capKey === capKey && h.mandateId !== except) held += await keeps(store, h, now);
  }
  return held;
}

/**
 * Holds a mandate's tickets. Refused with cap_full when tickets bought plus tickets already held
 * plus this mandate would pass the cap, at any shop. Signing the same mandate again is a no-op.
 */
export async function reserve(store: Store, m: Mandate, capKey: string, now: Date): Promise<{ ok: true; used: number; held: number } | { ok: false; reason: 'cap_full'; used: number; held: number }> {
  const used = await readUsed(store, capKey);
  const held = await heldFor(store, capKey, now, m.mandateId);
  if (!fitsCap(used + held, m.maxQty, CAP_PER_EVENT)) return { ok: false, reason: 'cap_full', used, held };
  if (!(await getHold(store, m.mandateId))) {
    await store.set(holdKey(m.mandateId), { mandateId: m.mandateId, passId: m.passId, capKey, maxQty: m.maxQty, expiresAt: m.expiresAt } satisfies Hold);
  }
  return { ok: true, used, held: held + m.maxQty };
}

/** Cancels a mandate. Only the Pass that signed it can. Its hold goes back at once. */
export async function cancel(store: Store, mandateId: string, passId: string): Promise<boolean> {
  const h = await getHold(store, mandateId);
  if (!h || h.passId !== passId) return false;
  await store.set(holdKey(mandateId), { ...h, cancelled: true } satisfies Hold);
  return true;
}
