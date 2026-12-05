import type { Mandate, PurchaseRequest } from '../../shared/types';

export const mandateUsedKey = (mandateId: string) => `mandate-used/${mandateId}`;

const isWholeAtLeastOne = (n: number) => Number.isInteger(n) && n >= 1;

/**
 * Whether a purchase fits inside a signed mandate. usedQty is what the mandate already bought
 * (mandate-used/<mandateId>), so one mandate used twice never buys more than maxQty (review focus 3).
 * maxPriceCents is the price of one ticket. A missing or unreadable expiresAt counts as expired.
 * An unreadable notBefore counts as not open yet.
 */
export function withinMandate(
  m: Mandate,
  req: Pick<PurchaseRequest, 'merchant' | 'event' | 'qty' | 'priceCents'>,
  usedQty: number,
  now: Date = new Date(),
): { ok: true } | { ok: false; reason: 'outside_mandate' | 'expired' | 'not_yet' } {
  const expires = Date.parse(m.expiresAt);
  if (Number.isNaN(expires) || expires <= now.getTime()) return { ok: false, reason: 'expired' };
  // Before the window opens, for example before the sale starts, the agent may not buy (AC3.5).
  if (m.notBefore !== undefined) {
    const opens = Date.parse(m.notBefore);
    if (Number.isNaN(opens) || now.getTime() < opens) return { ok: false, reason: 'not_yet' };
  }
  if (req.merchant !== m.merchant || req.event !== m.event) return { ok: false, reason: 'outside_mandate' };
  if (!isWholeAtLeastOne(req.qty) || !Number.isFinite(req.priceCents)) return { ok: false, reason: 'outside_mandate' };
  if (req.priceCents > m.maxPriceCents) return { ok: false, reason: 'outside_mandate' };
  if (usedQty + req.qty > m.maxQty) return { ok: false, reason: 'outside_mandate' };
  return { ok: true };
}
