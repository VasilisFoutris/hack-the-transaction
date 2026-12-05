import { randomBytes } from 'node:crypto';
import { importJWK, jwtVerify } from 'jose';
import type { AuditEvent, Pass, SignedMandate } from '../../shared/types';
import { CAP_PER_EVENT, DEMO } from '../../shared/types';
import { appendAudit } from '../checkout/audit';
import { addUsed, capKey as capKeyOf, readUsed } from '../checkout/cap';
import type { MandateVerifier } from '../checkout/decide';
import { getHold, heldFor } from '../checkout/hold';
import { mandateUsedKey, withinMandate } from '../checkout/mandate';
import { pseudonym } from '../checkout/pseudonym';
import { verifyMandate as realVerifyMandate } from '../checkout/signature';
import { issuerOf, signingKey, subKey } from '../identity/oidc';
import type { Store } from '../store';

/**
 * The fair-share API (issue #3): a shop asks Cosign before it charges (reserve) and tells it after
 * (confirm or release). Cosign never takes the payment. Answers say allowed, ask or refused with a
 * reason, never the person's count, cap, name or another shop's pseudonym (AC10.12 to 10.14).
 */
export const HOLD_MS = 10 * 60_000;
export const APPROVAL_MS = 10 * 60_000;
export const PROOF_MAX_AGE_S = 600;

export type RefusalReason = 'cap_full' | 'not_authorised_seller' | 'bad_proof' | 'not_yet' | 'expired' | 'cancelled' | 'shared_card';
export type FairShareAnswer =
  | { outcome: 'allowed'; reservationId: string; expiresAt: string; status: 'held' | 'confirmed' | 'released' }
  | { outcome: 'ask'; approvalId: string; approvalUrl: string }
  | { outcome: 'refused'; reason: RefusalReason };

/** Who may sell what (AC10.2). The organiser lists both demo shops for the derby. */
export const AUTHORISED_SELLERS: Record<string, readonly string[]> = { [DEMO.event]: ['inter-tickets', 'milan-store'] };

export type FairShareDeps = {
  store: Store;
  secrets: { pass: string; pseudonym: string };
  signingJwk?: string;
  now: () => Date;
  /** Cosign's own origin: the ID token issuer and the host of approval pages. */
  origin: string;
  rpID: string;
  verifyMandate?: MandateVerifier;
};

/**
 * The proof of a live purchase. idToken: a fresh Sign in with Cosign ID token for this shop.
 * mandate: a mandate the person signed with their passkey. It is AP2-shaped (allowed merchant, time
 * window, quantity and price limits) but it is not an AP2 mandate: there is no separate open and
 * closed mandate and no agent key in cnf, so this does not claim AP2 compliance (AC10.5 partial).
 */
export type Proof = { idToken?: string; mandate?: SignedMandate };
export type ReserveRequest = { event: string; qty: number; faceCents: number; proof?: Proof };

/** One hold. Lives in the cap document of its person and event; reservationIndex points to it. */
type Reservation = {
  id: string; clientId: string; event: string; qty: number; faceCents: number; pseudonym: string;
  mandateId?: string; actor: 'person' | 'agent'; expiresAt: string;
  status: 'held' | 'confirming' | 'confirmed' | 'released'; ticketIds?: string[];
};
type CapDoc = { res: Record<string, Reservation> };
type Approval = {
  id: string; clientId: string; passId: string; capKey: string; event: string; qty: number; faceCents: number;
  pseudonym: string; mandateId?: string; expiresAt: string; status: 'pending' | 'approved' | 'declined'; reservationId?: string;
};

const docKey = (capKey: string) => `fair-share/cap/${capKey}`;
const indexKey = (id: string) => `fair-share/reservation/${id}`;
const approvalKey = (id: string) => `fair-share/approval/${id}`;
const refused = (reason: RefusalReason): FairShareAnswer => ({ outcome: 'refused', reason });
const newId = (prefix: string) => `${prefix}_${randomBytes(12).toString('base64url')}`;

/**
 * Read, change, write only if nobody wrote in between, else read again (AC10.11). Netlify Blobs has no
 * transactions but offers onlyIfMatch / onlyIfNew on one key, so every hold for one person and event
 * lives in one document and every change to it goes through here. Limit: tickets bought (used/) and
 * mandate holds live under other keys and are read outside this check. Two writers can only race there
 * through the older checkout path, which does not see fair-share holds.
 */
async function update<R>(store: Store, key: string, change: (doc: CapDoc) => { doc?: CapDoc; result: R }): Promise<R> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const { value, etag } = await store.getVersioned<CapDoc>(key);
    const { doc, result } = change(structuredClone(value ?? { res: {} }));
    if (!doc) return result;
    if (await store.setIf(key, doc, etag)) return result;
  }
  throw new Error('too many concurrent writes, try again');
}

/** Tickets fair-share holds keep at this moment. A confirming hold counts until it is in used/. */
function holding(doc: CapDoc, now: Date): number {
  let n = 0;
  for (const r of Object.values(doc.res)) {
    if (r.status === 'confirming' || (r.status === 'held' && Date.parse(r.expiresAt) > now.getTime())) n += r.qty;
  }
  return n;
}

/**
 * What the shop API holds right now for one person and event. The person-facing checkout
 * (server/checkout/decide.ts) adds this to its own count, so a purchase through either path
 * cannot take a ticket the other has on hold.
 */
export async function fairShareHeld(store: Store, capKey: string, now: Date): Promise<number> {
  const doc = await store.get<CapDoc>(docKey(capKey));
  return doc?.res ? holding(doc, now) : 0;
}

/** Drops holds that ended more than a day ago, so the document stays small. */
function prune(doc: CapDoc, now: Date): CapDoc {
  const cutoff = now.getTime() - 24 * 3600_000;
  for (const [id, r] of Object.entries(doc.res)) {
    if (r.status !== 'confirming' && Date.parse(r.expiresAt) < cutoff) delete doc.res[id];
  }
  return doc;
}

type Person = { pass: Pass; mandate?: SignedMandate };

/** Checks the proof. bad_proof for anything that does not hold up, never a reason that leaks more. */
async function checkProof(proof: Proof | undefined, clientId: string, deps: FairShareDeps): Promise<Person | RefusalReason> {
  if (proof?.idToken && typeof proof.idToken === 'string') {
    try {
      const key = await signingKey(deps);
      const { payload } = await jwtVerify(proof.idToken, await importJWK(key.publicJwk, 'ES256'), {
        issuer: issuerOf(deps.origin), audience: clientId, algorithms: ['ES256'],
        maxTokenAge: PROOF_MAX_AGE_S, currentDate: deps.now(),
      });
      const passId = typeof payload.sub === 'string' ? await deps.store.get<string>(subKey(clientId, payload.sub)) : null;
      const pass = passId ? await deps.store.get<Pass>(`pass/${passId}`) : null;
      return pass && pass.status === 'active' ? { pass } : 'bad_proof';
    } catch {
      return 'bad_proof';
    }
  }
  const signed = proof?.mandate;
  if (signed && typeof signed === 'object' && signed.mandate && typeof signed.mandate.passId === 'string') {
    const pass = await deps.store.get<Pass>(`pass/${signed.mandate.passId}`);
    if (!pass || pass.status !== 'active') return 'bad_proof';
    const { ok } = await (deps.verifyMandate ?? realVerifyMandate)(signed, pass, deps.rpID, deps.origin);
    if (!ok || signed.mandate.merchant !== clientId) return 'bad_proof';
    return { pass, mandate: signed };
  }
  return 'bad_proof';
}

/** Puts a hold in the person's cap document, or cap_full when it does not fit. */
async function hold(deps: FairShareDeps, capKey: string, r: Omit<Reservation, 'id' | 'expiresAt' | 'status'>): Promise<FairShareAnswer> {
  const now = deps.now();
  const used = await readUsed(deps.store, capKey);
  const mandateHolds = await heldFor(deps.store, capKey, now, r.mandateId);
  const id = newId('res');
  const expiresAt = new Date(now.getTime() + HOLD_MS).toISOString();
  const fits = await update(deps.store, docKey(capKey), (doc) => {
    if (used + mandateHolds + holding(doc, now) + r.qty > CAP_PER_EVENT) return { result: false };
    doc.res[id] = { ...r, id, expiresAt, status: 'held' };
    return { doc: prune(doc, now), result: true };
  });
  if (!fits) return refused('cap_full');
  await deps.store.set(indexKey(id), { capKey, clientId: r.clientId });
  return { outcome: 'allowed', reservationId: id, expiresAt, status: 'held' };
}

const isWhole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1;

/** POST /api/fair-share/reserve. */
export async function reserve(clientId: string, req: ReserveRequest, deps: FairShareDeps): Promise<FairShareAnswer> {
  if (!req || typeof req.event !== 'string' || !isWhole(req.qty) || typeof req.faceCents !== 'number' || !(req.faceCents >= 0))
    throw new FairShareError(400, 'event, qty and faceCents are required');
  if (!(AUTHORISED_SELLERS[req.event] ?? []).includes(clientId)) return refused('not_authorised_seller');
  const person = await checkProof(req.proof, clientId, deps);
  if (typeof person === 'string') return refused(person);

  const now = deps.now();
  const capKey = capKeyOf(person.pass.personKey, req.event, deps.secrets.pseudonym);
  const base = {
    clientId, event: req.event, qty: req.qty, faceCents: req.faceCents,
    pseudonym: pseudonym(person.pass.personKey, clientId, req.event, deps.secrets.pseudonym),
  };
  if (!person.mandate) return hold(deps, capKey, { ...base, actor: 'person' });

  const m = person.mandate.mandate;
  if ((await getHold(deps.store, m.mandateId))?.cancelled) return refused('cancelled');
  const bought = (await deps.store.get<number>(mandateUsedKey(m.mandateId))) ?? 0;
  const inside = withinMandate(m, { merchant: clientId, event: req.event, qty: req.qty, priceCents: req.faceCents }, bought, now);
  if (inside.ok) return hold(deps, capKey, { ...base, actor: 'agent', mandateId: m.mandateId });
  if (inside.reason !== 'outside_mandate') return refused(inside.reason);

  // Outside the mandate: the person decides on Cosign's own page (AC10.15).
  const id = newId('apr');
  const approval: Approval = { id, ...base, passId: person.pass.passId, capKey, expiresAt: new Date(now.getTime() + APPROVAL_MS).toISOString(), status: 'pending' };
  await deps.store.set(approvalKey(id), approval);
  return { outcome: 'ask', approvalId: id, approvalUrl: approvalUrl(deps.origin, id) };
}

/**
 * The approval link. It opens step 4 of the demo (/approval), where the person approves with their
 * passkey. That page does not read approvalId yet: the decision for an API approval goes through
 * decideApproval (POST /api/fair-share/approval/:id/decide).
 */
export const approvalUrl = (origin: string, id: string) => `${origin.replace(/\/+$/, '')}/approval?approvalId=${encodeURIComponent(id)}`;

async function ownReservation(deps: FairShareDeps, clientId: string, id: unknown): Promise<string> {
  const index = typeof id === 'string' ? await deps.store.get<{ capKey: string; clientId: string }>(indexKey(id)) : null;
  // Another shop's hold looks the same as no hold (AC10.10).
  if (!index || index.clientId !== clientId) throw new FairShareError(404, 'no such reservation');
  return index.capKey;
}

const answerOf = (r: Reservation): FairShareAnswer => ({ outcome: 'allowed', reservationId: r.id, expiresAt: r.expiresAt, status: r.status === 'confirming' ? 'confirmed' : (r.status as 'held' | 'confirmed' | 'released') });

/**
 * POST /api/fair-share/confirm. The payment went through: the hold becomes bought tickets and one audit
 * event is written. A second confirm changes nothing and gives the same answer (AC10.8).
 */
export async function confirm(clientId: string, req: { reservationId?: unknown; ticketIds?: unknown }, deps: FairShareDeps): Promise<FairShareAnswer> {
  const id = String(req?.reservationId ?? '');
  const capKey = await ownReservation(deps, clientId, id);
  const now = deps.now();
  type Step = { done: FairShareAnswer } | { go: Reservation };
  const step = await update<Step>(deps.store, docKey(capKey), (doc) => {
    const r = doc.res[id];
    if (!r) return { result: { done: refused('expired') } };
    if (r.status === 'confirmed' || r.status === 'confirming') return { result: { done: answerOf(r) } };
    if (r.status === 'released') return { result: { done: refused('cancelled') } };
    if (Date.parse(r.expiresAt) <= now.getTime()) return { result: { done: refused('expired') } };
    r.status = 'confirming';
    if (Array.isArray(req.ticketIds)) r.ticketIds = req.ticketIds.filter((t): t is string => typeof t === 'string').slice(0, r.qty);
    return { doc, result: { go: { ...r } } };
  });
  if ('done' in step) return step.done;

  const r = step.go;
  await addUsed(deps.store, capKey, r.qty);
  if (r.mandateId) await deps.store.set(mandateUsedKey(r.mandateId), ((await deps.store.get<number>(mandateUsedKey(r.mandateId))) ?? 0) + r.qty);
  const event: AuditEvent = {
    at: now.toISOString(), pseudonym: r.pseudonym, merchant: r.clientId, event: r.event, actor: r.actor,
    ...(r.mandateId ? { mandateId: r.mandateId } : {}), outcome: 'allowed', reason: 'ok', kind: 'purchase',
    // faceCents is the face value of one ticket, as on Ticket.
    qty: r.qty, faceCents: r.faceCents, ...(r.ticketIds?.length ? { ticketIds: r.ticketIds } : {}),
  };
  await appendAudit(deps.store, event);
  return update(deps.store, docKey(capKey), (doc) => {
    const cur = doc.res[id];
    cur.status = 'confirmed';
    return { doc, result: answerOf(cur) };
  });
}

/** POST /api/fair-share/release. The payment failed: the tickets go back to the cap (AC10.9). */
export async function release(clientId: string, req: { reservationId?: unknown }, deps: FairShareDeps): Promise<FairShareAnswer> {
  const id = String(req?.reservationId ?? '');
  const capKey = await ownReservation(deps, clientId, id);
  return update(deps.store, docKey(capKey), (doc) => {
    const r = doc.res[id];
    if (!r) return { result: refused('expired') };
    if (r.status !== 'held') return { result: answerOf(r) };
    r.status = 'released';
    return { doc, result: answerOf(r) };
  });
}

export type ApprovalStatus =
  | { approvalId: string; status: 'pending' | 'declined' | 'expired' }
  | { approvalId: string; status: 'approved'; reservationId: string; expiresAt: string };

/** GET /api/fair-share/approval/:id. Only the shop that asked can read it. */
export async function approvalStatus(clientId: string, id: string, deps: FairShareDeps): Promise<ApprovalStatus> {
  const a = await deps.store.get<Approval>(approvalKey(id));
  if (!a || a.clientId !== clientId) throw new FairShareError(404, 'no such approval');
  if (a.status === 'approved' && a.reservationId) {
    const r = (await deps.store.get<CapDoc>(docKey(a.capKey)))?.res[a.reservationId];
    return { approvalId: id, status: 'approved', reservationId: a.reservationId, expiresAt: r?.expiresAt ?? a.expiresAt };
  }
  if (a.status === 'pending' && Date.parse(a.expiresAt) <= deps.now().getTime()) return { approvalId: id, status: 'expired' };
  return { approvalId: id, status: a.status === 'approved' ? 'pending' : a.status };
}

/**
 * The person's decision on an approval. Approving needs a passkey signature on a mandate that names
 * exactly this purchase (mandateId approve_<approvalId>): then the tickets are held and the shop gets a
 * reservationId. Declining needs only the person's Pass. A declined or expired approval holds nothing.
 */
export async function decideApproval(id: string, pass: Pass, decision: { approve: boolean; signed?: SignedMandate }, deps: FairShareDeps): Promise<ApprovalStatus | FairShareAnswer> {
  const a = await deps.store.get<Approval>(approvalKey(id));
  if (!a || a.passId !== pass.passId) throw new FairShareError(404, 'no such approval');
  const current = await approvalStatus(a.clientId, id, deps);
  if (current.status !== 'pending') return current;
  if (!decision.approve) {
    await deps.store.set(approvalKey(id), { ...a, status: 'declined' } satisfies Approval);
    return { approvalId: id, status: 'declined' };
  }
  const s = decision.signed;
  const m = s?.mandate;
  if (!s || !m || m.mandateId !== `approve_${id}` || m.passId !== pass.passId || m.merchant !== a.clientId || m.event !== a.event || m.maxQty < a.qty || m.maxPriceCents < a.faceCents)
    return refused('bad_proof');
  const { ok } = await (deps.verifyMandate ?? realVerifyMandate)(s, pass, deps.rpID, deps.origin);
  if (!ok) return refused('bad_proof');
  const held = await hold(deps, a.capKey, { clientId: a.clientId, event: a.event, qty: a.qty, faceCents: a.faceCents, pseudonym: a.pseudonym, actor: 'person' });
  if (held.outcome !== 'allowed') return held;
  await deps.store.set(approvalKey(id), { ...a, status: 'approved', reservationId: held.reservationId } satisfies Approval);
  return { approvalId: id, status: 'approved', reservationId: held.reservationId, expiresAt: held.expiresAt };
}

export class FairShareError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
