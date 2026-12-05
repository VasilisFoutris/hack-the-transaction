import { randomBytes } from 'node:crypto';
import type { Answer, AuditEvent, Decision, Outcome, Pass, PurchaseRequest, Reason, SignedMandate, Ticket } from '../../shared/types';
import { CAP_PER_EVENT } from '../../shared/types';
import { keyOf, withFallback } from '../fallback';
import { verifyPassToken } from '../identity/pass';
import { assertTestKey, cardFingerprint, chargeTicket, type PayDeps } from '../pay';
import { getStore, type Store } from '../store';
import { appendAudit } from './audit';
import { addUsed, capKey, fitsCap, readUsed } from './cap';
import { fairShareHeld } from '../fairshare/fairshare';
import { getHold, heldFor } from './hold';
import { mandateUsedKey, withinMandate } from './mandate';
import { pseudonym } from './pseudonym';
import { riskCheck } from './risk';
import { verifyMandate as realVerifyMandate } from './signature';

export type MandateVerifier = (s: SignedMandate, pass: Pass, rpID: string, origin: string) => Promise<{ ok: boolean; reason?: string }>;

export type CheckoutDeps = {
  store: Store;
  secrets: { pass: string; pseudonym: string };
  pay: PayDeps;
  now: () => Date;
  /** The WebAuthn relying party. Default: the dev server on localhost:5173. */
  rp?: { rpID: string; origin: string };
  /** Replaced in tests. Default: verifyMandate from ./signature. */
  verifyMandate?: MandateVerifier;
  /** Where the Stripe recordings live. Default: demo/recordings under the working directory. */
  recordingsDir?: string;
};

const DEV_RP = { rpID: 'localhost', origin: 'http://localhost:5173' };

/** Deps for a Netlify function: secrets and the Stripe key from the environment, the relying party from the request URL. */
export function checkoutDeps(req?: Request): CheckoutDeps {
  const url = req ? new URL(req.url) : null;
  return {
    store: getStore(),
    secrets: { pass: process.env.PASS_TOKEN_SECRET ?? '', pseudonym: process.env.PSEUDONYM_SECRET ?? '' },
    pay: { secretKey: process.env.STRIPE_SECRET_KEY },
    now: () => new Date(),
    rp: url ? { rpID: url.hostname, origin: url.origin } : undefined,
  };
}

const isWholeAtLeastOne = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 1;

const ticketWords = (qty: number) => (qty === 1 ? '1 ticket' : `${qty} tickets`);

type Run = Answer<Decision>;

/**
 * The checkout. Checks in this order and stops at the first failure: pass token, request shape,
 * mandate signature (agent only), mandate expiry, quantity and price (agent only), cap, card and
 * device risk. Only then it charges, counts the tickets, bumps the mandate and writes the tickets.
 * Every call that reaches a decision appends exactly one audit event, allowed or not. A Stripe
 * failure with no recording throws: no decision was made, nothing is counted and nothing is audited.
 */
async function run(req: PurchaseRequest, deps: CheckoutDeps): Promise<Run> {
  const { store } = deps;
  const at = deps.now().toISOString();
  let replayed = false;
  let seed = false;
  const mandateId = req.actor === 'agent' && typeof req.signed?.mandate?.mandateId === 'string' ? req.signed.mandate.mandateId : undefined;

  const finish = async (outcome: Outcome, reason: Reason, ps: string, used: number, extra: Partial<Decision> = {}, sold?: Pick<AuditEvent, 'qty' | 'faceCents' | 'ticketIds'>): Promise<Run> => {
    // A sale that produced tickets records how many and at what face value, so a bill can be rebuilt from the log (AC9.6).
    const event: AuditEvent = { at, pseudonym: ps, merchant: req.merchant, event: req.event, actor: req.actor, ...(mandateId ? { mandateId } : {}), outcome, reason, kind: 'purchase', ...(sold ?? {}) };
    await appendAudit(store, event);
    return { outcome, reason, pseudonym: ps, used, cap: CAP_PER_EVENT, ...extra, replayed, seed };
  };

  // 1. The Pass. A missing secret is a setup error, not a bad Pass, so it throws.
  if (!deps.secrets.pass) throw new Error('PASS_TOKEN_SECRET is not set');
  let pass: Pass;
  try {
    pass = await verifyPassToken(req.passToken, deps.secrets.pass, store);
  } catch {
    return finish('refused', 'bad_pass', '', 0);
  }
  const ps = pseudonym(pass.personKey, req.merchant, req.event, deps.secrets.pseudonym);
  // The cap counts per person and event, across every shop: the shop's pseudonym is not the key.
  const ck = capKey(pass.personKey, req.event, deps.secrets.pseudonym);
  const used = await readUsed(store, ck);

  // 2. A quantity below one would lower the count, so it never reaches the cap.
  const shapeOk = isWholeAtLeastOne(req.qty) && isWholeAtLeastOne(req.priceCents) && (req.actor === 'person' || req.actor === 'agent');
  if (!shapeOk) return finish('refused', 'outside_mandate', ps, used);

  // 3 and 4. The agent's mandate: signed for this Pass, not expired, quantity and price inside it.
  let bumpMandate: string | undefined;
  if (req.actor === 'agent') {
    const signed = req.signed;
    if (!signed?.mandate || signed.mandate.passId !== pass.passId) return finish('refused', 'bad_signature', ps, used);
    const rp = deps.rp ?? DEV_RP;
    const verify = deps.verifyMandate ?? realVerifyMandate;
    const sig = await verify(signed, pass, rp.rpID, rp.origin).catch(() => ({ ok: false }));
    if (!sig.ok) return finish('refused', 'bad_signature', ps, used);
    const hold = await getHold(store, signed.mandate.mandateId);
    if (hold?.cancelled) return finish('refused', 'cancelled', ps, used);
    const key = mandateUsedKey(signed.mandate.mandateId);
    const within = withinMandate(signed.mandate, req, (await store.get<number>(key)) ?? 0, deps.now());
    if (!within.ok) return finish(within.reason === 'outside_mandate' ? 'ask' : 'refused', within.reason, ps, used);
    bumpMandate = key;
  }

  // A person approving what their agent asked for buys with the tickets that mandate holds (AC4.4).
  if (req.actor === 'person' && typeof req.approves === 'string') {
    const hold = await getHold(store, req.approves);
    if (hold && hold.passId === pass.passId && !hold.cancelled) bumpMandate = mandateUsedKey(req.approves);
  }
  const ownHold = req.actor === 'agent' ? mandateId : bumpMandate ? req.approves : undefined;

  // 5. The cap, per person per event, at every shop. Tickets that live mandates hold count too,
  // except the ones held by the mandate this purchase runs under.
  const held = (await heldFor(store, ck, deps.now(), ownHold)) + (await fairShareHeld(store, ck, deps.now()));
  if (!fitsCap(used + held, req.qty)) return finish('refused', 'cap_full', ps, used);

  // 6. Card and device. A live key stops here, before withFallback could replay around the guard.
  if (deps.pay.secretKey) assertTestKey(deps.pay.secretKey);
  // The recording holds { fingerprint } rather than a bare string, so a hand-written one can carry "seed": true.
  const fp = await withFallback('pay-fingerprint', async () => ({ fingerprint: await cardFingerprint(req.cardToken, deps.pay) }), { key: keyOf(req.cardToken), dir: deps.recordingsDir });
  replayed ||= fp.replayed;
  seed ||= fp.seed;
  if (typeof fp.data?.fingerprint !== 'string' || !fp.data.fingerprint) throw new Error('no card fingerprint');
  const risk = await riskCheck(store, { passId: pass.passId, fingerprint: fp.data.fingerprint, deviceId: req.deviceId });
  if (risk) return finish('step_up', risk, ps, used);

  // 7. Every check passed: charge.
  const amountCents = req.priceCents * req.qty;
  const charge = await withFallback(
    'pay-charge',
    () => chargeTicket({ cardToken: req.cardToken, amountCents, description: `Cosign: ${ticketWords(req.qty)} for ${req.event} at ${req.merchant}` }, deps.pay),
    { key: keyOf({ cardToken: req.cardToken, amountCents }), dir: deps.recordingsDir },
  );
  replayed ||= charge.replayed;
  seed ||= charge.seed;
  if (charge.data.status !== 'succeeded') throw new Error(`payment ${charge.data.status}`);

  // 8. Count, bump the mandate, write one ticket per seat.
  const nowUsed = await addUsed(store, ck, req.qty);
  if (bumpMandate) await store.set(bumpMandate, ((await store.get<number>(bumpMandate)) ?? 0) + req.qty);
  const tickets: Ticket[] = Array.from({ length: req.qty }, () => ({ ticketId: `tkt_${randomBytes(8).toString('hex')}`, event: req.event, holderPassId: pass.passId, faceCents: req.priceCents }));
  for (const t of tickets) await store.set(`ticket/${t.ticketId}`, t);

  // 9. The audit event.
  return finish('allowed', 'ok', ps, nowUsed, { paymentId: charge.data.paymentId, ticketId: tickets[0].ticketId }, { qty: tickets.length, faceCents: req.priceCents, ticketIds: tickets.map((t) => t.ticketId) });
}

/** The decision for one purchase. See run for the order of the checks. */
export async function decide(req: PurchaseRequest, deps: CheckoutDeps): Promise<Decision> {
  const { replayed: _r, seed: _s, ...decision } = await run(req, deps);
  return decision;
}

/** The decision with replayed and seed, as the checkout function answers it: replayed is true when a Stripe call answered from a recording. */
export async function decideAnswer(req: PurchaseRequest, deps: CheckoutDeps): Promise<Answer<Decision>> {
  return run(req, deps);
}
