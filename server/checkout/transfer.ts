import type { AuditEvent, Decision, Mandate, Outcome, Pass, Reason, SignedMandate, Ticket } from '../../shared/types';
import { CAP_PER_EVENT, DEMO } from '../../shared/types';
import { verifyPassToken } from '../identity/pass';
import { appendAudit } from './audit';
import { addUsed, capKey, fitsCap, readUsed, setUsed } from './cap';
import type { CheckoutDeps } from './decide';
import { pseudonym } from './pseudonym';
import { verifyMandate as realVerifyMandate } from './signature';

/**
 * Passes one ticket from its holder to a friend, at face value or below. Checks in this order and
 * stops at the first failure: the holder's Pass token, the friend's Pass token, that the ticket exists
 * and belongs to the holder's Pass, the price, then the friend's cap for that event.
 *
 * - A bad or revoked token, a ticket the from Pass does not hold, or a friend who is the giver: refused bad_pass.
 * - A price above face value, or not a whole number of cents of at least zero: refused outside_mandate.
 * - When an acceptance is given (the transfer function always asks for one), it must be the friend's
 *   signed mandate `accept_<ticketId>` for this event, at this price or more, not expired: else refused bad_signature.
 * - The friend already at the cap: refused cap_full, and the ticket stays where it is.
 * - Otherwise the holder changes, the friend's count goes up by one and the giver's goes down by one,
 *   so the caps follow whoever holds the tickets.
 *
 * No money moves through Cosign: the price is checked, not charged. Every call appends exactly one
 * audit event, under the friend's pseudonym once the friend is known (empty before that), never a name.
 * The Decision speaks for the friend: pseudonym, used and cap are the friend's.
 */
export async function transfer(ticketId: string, fromToken: string, toToken: string, deps: CheckoutDeps, opts: { priceCents?: number; accept?: SignedMandate } = {}): Promise<Decision> {
  const { store } = deps;
  const merchant = DEMO.merchant;
  if (!deps.secrets.pass) throw new Error('PASS_TOKEN_SECRET is not set');

  const ticket = typeof ticketId === 'string' && ticketId ? await store.get<Ticket>(`ticket/${ticketId}`) : null;
  const event = ticket?.event ?? DEMO.event;

  const finish = async (outcome: Outcome, reason: Reason, ps: string, used: number, extra: Partial<Decision> = {}): Promise<Decision> => {
    const audit: AuditEvent = { at: deps.now().toISOString(), pseudonym: ps, merchant, event, actor: 'person', outcome, reason, kind: 'transfer' };
    await appendAudit(store, audit);
    return { outcome, reason, pseudonym: ps, used, cap: CAP_PER_EVENT, ...extra };
  };

  const verify = (token: string) => verifyPassToken(token, deps.secrets.pass, store).catch(() => null);
  const from: Pass | null = await verify(fromToken);
  if (!from) return finish('refused', 'bad_pass', '', 0);
  const to: Pass | null = await verify(toToken);
  if (!to) return finish('refused', 'bad_pass', '', 0);

  const psTo = pseudonym(to.personKey, merchant, event, deps.secrets.pseudonym);
  const ckTo = capKey(to.personKey, event, deps.secrets.pseudonym);
  const usedTo = await readUsed(store, ckTo);

  // A ticket the giver does not hold, or a transfer to the giver's own person, moves nothing.
  if (!ticket || ticket.holderPassId !== from.passId || to.personKey === from.personKey) return finish('refused', 'bad_pass', psTo, usedTo);

  const price = opts.priceCents ?? ticket.faceCents;
  if (!Number.isInteger(price) || price < 0 || price > ticket.faceCents) return finish('refused', 'outside_mandate', psTo, usedTo);

  if (opts.accept && !(await acceptedBy(opts.accept, to, ticket, price, deps))) return finish('refused', 'bad_signature', psTo, usedTo);

  if (!fitsCap(usedTo, 1)) return finish('refused', 'cap_full', psTo, usedTo, { ticketId: ticket.ticketId });

  await store.set(`ticket/${ticket.ticketId}`, { ...ticket, holderPassId: to.passId } satisfies Ticket);
  const nowUsed = await addUsed(store, ckTo, 1);
  const ckFrom = capKey(from.personKey, event, deps.secrets.pseudonym);
  await setUsed(store, ckFrom, (await readUsed(store, ckFrom)) - 1);

  return finish('allowed', 'ok', psTo, nowUsed, { ticketId: ticket.ticketId });
}

/** The acceptance id the friend signs for one ticket. */
export const acceptId = (ticketId: string) => `accept_${ticketId}`;

/** The mandate the friend signs to take one ticket: this ticket, this event, at most this price, for ten minutes. */
export function acceptMandate(ticketId: string, passId: string, event: string, priceCents: number, now = new Date()): Mandate {
  return { mandateId: acceptId(ticketId), passId, merchant: DEMO.merchant, event, maxQty: 1, maxPriceCents: priceCents, currency: 'eur', expiresAt: new Date(now.getTime() + 600_000).toISOString() };
}

async function acceptedBy(s: SignedMandate, to: Pass, ticket: Ticket, price: number, deps: CheckoutDeps): Promise<boolean> {
  const m = s?.mandate;
  if (!m || m.mandateId !== acceptId(ticket.ticketId) || m.passId !== to.passId || m.event !== ticket.event || m.merchant !== DEMO.merchant) return false;
  if (m.maxPriceCents < price || Date.parse(m.expiresAt) <= deps.now().getTime()) return false;
  const verify = deps.verifyMandate ?? realVerifyMandate;
  const rp = deps.rp ?? { rpID: 'localhost', origin: 'http://localhost:5173' };
  return (await verify(s, to, rp.rpID, rp.origin)).ok;
}
