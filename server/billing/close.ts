import type { AuditEvent, Bill, BillLine, EventRecord, FeeTerms } from '../../shared/types';
import { DEMO_EVENT_RECORD } from '../../shared/types';
import { listAudit } from '../checkout/audit';
import { keyOf, withFallback } from '../fallback';
import { assertTestKey, chargeSavedCard } from '../pay';
import type { Store } from '../store';
import { feeCents, isBillable } from './fee';
import { readOrganiser, type BillingDeps } from './organiser';

export const billKey = (eventId: string) => `bill/${eventId}`;

/** The events Cosign knows. In the demo, one: the derby. */
export const EVENTS: Record<string, EventRecord> = { [DEMO_EVENT_RECORD.eventId]: DEMO_EVENT_RECORD };

export async function readBill(store: Store, eventId: string = DEMO_EVENT_RECORD.eventId): Promise<Bill | null> {
  return store.get<Bill>(billKey(eventId));
}

/** The counts of a bill, from the audit log alone (AC9.6): one line per face value, and the refusals. */
export function tally(events: AuditEvent[], eventId: string, terms: FeeTerms): { lines: BillLine[]; tickets: number; totalCents: number; blocked: number; firstAt?: string } {
  const own = events.filter((e) => e.event === eventId);
  const byFace = new Map<number, number>();
  for (const e of own.filter(isBillable)) byFace.set(e.faceCents ?? 0, (byFace.get(e.faceCents ?? 0) ?? 0) + (e.qty ?? 0));
  const lines = [...byFace].sort(([a], [b]) => a - b).map(([faceCents, tickets]) => ({ faceCents, tickets, feeCents: feeCents(faceCents, terms) }));
  return {
    lines,
    tickets: lines.reduce((n, l) => n + l.tickets, 0),
    totalCents: lines.reduce((n, l) => n + l.tickets * l.feeCents, 0),
    // Attempts blocked: refused decisions, shown as value on the bill and never billed.
    blocked: own.filter((e) => e.outcome === 'refused').length,
    firstAt: own.map((e) => e.at).sort()[0],
  };
}

/**
 * Closes an event: reads its audit log, adds up the fees, writes one bill and charges the organiser's
 * saved card once, off-session (AC9.7, AC9.8). A bill already charged, or with nothing due, is returned as
 * it is, so closing twice never charges twice; Stripe's idempotency key guards a retry too. When Stripe
 * fails, the recording replays and the bill says replayed; with no recording the bill stays not_charged_yet
 * and the next close retries it (AC9.10).
 */
export async function closeEvent(eventId: string, deps: BillingDeps): Promise<Bill> {
  const { store } = deps;
  const existing = await readBill(store, eventId);
  if (existing && existing.status !== 'not_charged_yet') return existing;
  const record = EVENTS[eventId];
  if (!record) throw new Error(`no event named ${eventId}`);
  const organiser = await readOrganiser(store, record.organiserId);
  const t = tally(await listAudit(store), eventId, organiser.terms);
  const closedAt = deps.now().toISOString();
  const bill: Bill = {
    event: eventId,
    organiserId: organiser.organiserId,
    organiserName: organiser.name,
    tickets: t.tickets,
    lines: t.lines,
    feePerTicketCents: t.lines.length === 1 ? t.lines[0].feeCents : null,
    totalCents: t.totalCents,
    blocked: t.blocked,
    period: { from: existing?.period.from ?? t.firstAt ?? closedAt, to: closedAt },
    status: t.totalCents === 0 ? 'nothing_due' : 'not_charged_yet',
    ...(organiser.card ? { card: organiser.card } : {}),
    replayed: false,
    closedAt,
  };

  if (bill.status === 'not_charged_yet' && organiser.stripeCustomerId && organiser.paymentMethodId) {
    if (deps.pay.secretKey) assertTestKey(deps.pay.secretKey);
    const input = {
      customerId: organiser.stripeCustomerId,
      paymentMethodId: organiser.paymentMethodId,
      amountCents: bill.totalCents,
      description: `Cosign fees for ${eventId}: ${bill.tickets} tickets`,
      idempotencyKey: `cosign-bill-${eventId}-${organiser.stripeCustomerId}-${bill.totalCents}`,
    };
    try {
      const charge = await withFallback('billing-charge', () => chargeSavedCard(input, deps.pay), { key: keyOf({ amountCents: bill.totalCents }), dir: deps.recordingsDir });
      if (charge.data.status === 'succeeded') {
        bill.status = 'charged';
        bill.paymentId = charge.data.paymentId;
        bill.replayed = charge.replayed;
      }
    } catch {
      // No answer and no recording: the bill is kept as not charged yet and can be retried.
    }
  }
  await store.set(billKey(eventId), bill);
  return bill;
}
