import type { AuditEvent, FeeTerms } from '../../shared/types';

/** Cosign's fee for one ticket: the higher of the fixed fee and pct percent of the face value, in cents. */
export function feeCents(faceCents: number, terms: FeeTerms): number {
  return Math.max(terms.fixedCents, Math.round((terms.pct / 100) * faceCents));
}

/**
 * The one rule for what is billed: a completed sale. That is a purchase event (or an older event with no
 * kind) that was allowed and sold at least one ticket. Refusals, ask, step-ups and transfers are never billed.
 *
 * Note for the merge with the fair-share branch: there `confirm` writes the sale event. Billing must stay
 * keyed on the event that records a completed sale with its qty, never on any 'allowed' decision, so an
 * allowed check that sold nothing (a reservation, an approval still open) is never billed.
 */
export function isBillable(e: AuditEvent): boolean {
  return (e.kind === undefined || e.kind === 'purchase') && e.outcome === 'allowed' && typeof e.qty === 'number' && e.qty > 0;
}
