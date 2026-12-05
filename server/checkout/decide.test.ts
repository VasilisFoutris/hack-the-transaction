import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuditEvent, Mandate, PurchaseRequest, SignedMandate, Ticket } from '../../shared/types';
import { CAP_PER_EVENT, DEMO, SECOND_SHOP, TEST_CARDS } from '../../shared/types';
import { keyOf } from '../fallback';
import { issuePass, personKey, signPassToken } from '../identity/pass';
import { memoryStore, type Store } from '../store';
import { listAudit } from './audit';
import { capKey } from './cap';
import { decide, decideAnswer, type CheckoutDeps } from './decide';
import { pseudonym } from './pseudonym';

const secrets = { pass: 'pass-token-secret', pseudonym: 'pseudonym-secret' };
const claims = { unique: true as const, over18: true, country: 'IT' };
const now = new Date('2026-12-05T12:00:00.000Z');

let dir: string;
beforeEach(() => {
  vi.stubEnv('DEMO_RECORD', '');
  vi.stubEnv('DEMO_FORCE_REPLAY', '');
  dir = mkdtempSync(join(tmpdir(), 'cosign-decide-'));
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

/** A fake Stripe: every token has the fingerprint fp_<token>, every charge succeeds. */
function fakeStripe() {
  let n = 0;
  const methods = { create: vi.fn(async (p: Record<string, unknown>) => ({ id: `pm_${++n}`, card: { fingerprint: `fp_${(p.card as { token: string }).token}` } })) };
  const intents = {
    create: vi.fn(async (p: Record<string, unknown>) => ({ id: `pi_${++n}`, status: 'succeeded', amount: p.amount as number, currency: p.currency as string })),
    retrieve: vi.fn(),
  };
  return { methods, intents, makeClient: () => ({ paymentIntents: intents, paymentMethods: methods }) };
}

function setup() {
  const store = memoryStore();
  const stripe = fakeStripe();
  const verifyMandate = vi.fn(async (s: SignedMandate) => (s.assertion === 'good' ? { ok: true } : { ok: false, reason: 'bad_signature' as const }));
  const deps: CheckoutDeps = { store, secrets, pay: { secretKey: 'sk_test_x', makeClient: stripe.makeClient }, now: () => now, verifyMandate, recordingsDir: dir };
  return { store, stripe, deps, verifyMandate };
}

async function enrol(store: Store, docNumber: string) {
  const key = personKey({ country: 'IT', docType: 'id', docNumber }, 'person-key-secret');
  const pass = await issuePass(store, key, claims);
  return { key, pass, token: await signPassToken(pass, secrets.pass) };
}

const buy = (passToken: string, over: Partial<PurchaseRequest> = {}): PurchaseRequest => ({
  passToken, merchant: DEMO.merchant, event: DEMO.event, qty: 1, priceCents: DEMO.faceCents, actor: 'person',
  cardToken: TEST_CARDS.maria, deviceId: 'device-maria', ...over,
});

const mandateFor = (passId: string, over: Partial<Mandate> = {}): Mandate => ({
  mandateId: 'm_1', passId, merchant: DEMO.merchant, event: DEMO.event, maxQty: 1, maxPriceCents: 8000,
  currency: 'eur', expiresAt: '2026-12-05T18:00:00.000Z', ...over,
});
const signed = (m: Mandate, assertion = 'good'): SignedMandate => ({ mandate: m, assertion, kind: 'software' });

describe('pseudonym', () => {
  it('differs between merchants for one person and never shows the person key', () => {
    const a = pseudonym('pk_maria', 'inter-tickets', DEMO.event, secrets.pseudonym);
    const b = pseudonym('pk_maria', 'milan-tickets', DEMO.event, secrets.pseudonym);
    expect(a).toMatch(/^ps_[0-9a-f]{16}$/);
    expect(b).not.toBe(a);
    expect(pseudonym('pk_maria', 'inter-tickets', DEMO.event, secrets.pseudonym)).toBe(a);
    expect(a).not.toContain('pk_maria');
  });
});

describe('decide', () => {
  it('lets Maria buy 1, her agent buy 1, then refuses a third with cap_full', async () => {
    const { store, stripe, deps } = setup();
    const maria = await enrol(store, 'CA12345AB');
    const first = await decide(buy(maria.token), deps);
    expect(first).toMatchObject({ outcome: 'allowed', reason: 'ok', used: 1, cap: CAP_PER_EVENT });
    expect(first.paymentId).toMatch(/^pi_/);
    expect(first.pseudonym).toBe(pseudonym(maria.key, DEMO.merchant, DEMO.event, secrets.pseudonym));
    const ticket = await store.get<Ticket>(`ticket/${first.ticketId}`);
    expect(ticket).toEqual({ ticketId: first.ticketId, event: DEMO.event, holderPassId: maria.pass.passId, faceCents: DEMO.faceCents });

    const second = await decide(buy(maria.token, { actor: 'agent', signed: signed(mandateFor(maria.pass.passId)) }), deps);
    expect(second).toMatchObject({ outcome: 'allowed', reason: 'ok', used: 2, cap: 2 });

    const third = await decide(buy(maria.token), deps);
    expect(third).toMatchObject({ outcome: 'refused', reason: 'cap_full', used: 2, cap: 2 });
    expect(third.paymentId).toBeUndefined();
    expect(stripe.intents.create).toHaveBeenCalledTimes(2);
  });

  it('keeps the cap when Maria enrols again (review focus 1)', async () => {
    const { store, deps } = setup();
    const maria = await enrol(store, 'CA12345AB');
    await decide(buy(maria.token), deps);
    await decide(buy(maria.token), deps);
    const again = await enrol(store, 'ca 12345 ab');
    expect(again.pass.passId).not.toBe(maria.pass.passId);
    expect(await decide(buy(again.token), deps)).toMatchObject({ outcome: 'refused', reason: 'cap_full', used: 2, cap: 2 });
  });

  it('refuses a quantity that would go past the cap', async () => {
    const { store, deps } = setup();
    const maria = await enrol(store, 'CA12345AB');
    await decide(buy(maria.token), deps);
    expect(await decide(buy(maria.token, { qty: 2 }), deps)).toMatchObject({ outcome: 'refused', reason: 'cap_full', used: 1 });
  });

  it('asks a fourth Pass on the scalper card for a step-up, after three others paid with it', async () => {
    const { store, stripe, deps } = setup();
    for (const doc of ['T0001', 'T0002', 'T0003']) {
      const scalper = await enrol(store, doc);
      expect(await decide(buy(scalper.token, { cardToken: TEST_CARDS.scalper, deviceId: `device-${doc}` }), deps)).toMatchObject({ outcome: 'allowed' });
    }
    const fourth = await enrol(store, 'T0004');
    expect(await decide(buy(fourth.token, { cardToken: TEST_CARDS.scalper, deviceId: 'device-T0004' }), deps)).toMatchObject({ outcome: 'step_up', reason: 'shared_card', used: 0 });
    expect(stripe.intents.create).toHaveBeenCalledTimes(3);
    expect(await store.get<string[]>(`card/fp_${TEST_CARDS.scalper}`)).toHaveLength(4);
  });

  it('asks a fourth Pass on one device for a step-up', async () => {
    const { store, deps } = setup();
    const cards = ['tok_visa_debit', 'tok_mastercard_debit', 'tok_discover'];
    for (const [i, doc] of ['D0001', 'D0002', 'D0003'].entries()) {
      const p = await enrol(store, doc);
      expect(await decide(buy(p.token, { cardToken: cards[i], deviceId: 'device-farm-1' }), deps)).toMatchObject({ outcome: 'allowed' });
    }
    const fourth = await enrol(store, 'D0004');
    expect(await decide(buy(fourth.token, { cardToken: TEST_CARDS.friend, deviceId: 'device-farm-1' }), deps)).toMatchObject({ outcome: 'step_up', reason: 'shared_device' });
  });

  it('answers a bad token with refused bad_pass and no pseudonym, without throwing', async () => {
    const { stripe, deps } = setup();
    expect(await decide(buy('not-a-token'), deps)).toEqual({ outcome: 'refused', reason: 'bad_pass', pseudonym: '', used: 0, cap: CAP_PER_EVENT });
    expect(stripe.methods.create).not.toHaveBeenCalled();
  });

  it('adds one audit event per call, allowed or not, with the pseudonym and no name or person key', async () => {
    const { store, deps } = setup();
    const maria = await enrol(store, 'CA12345AB');
    await decide(buy(maria.token), deps);
    await decide(buy('not-a-token'), deps);
    await decide(buy(maria.token, { actor: 'agent' }), deps);
    await decide(buy(maria.token, { actor: 'agent', signed: signed(mandateFor(maria.pass.passId), 'bad') }), deps);
    await decide(buy(maria.token), deps);
    await decide(buy(maria.token), deps);
    const items = await listAudit(store);
    expect(items.map((e) => [e.actor, e.outcome, e.reason])).toEqual([
      ['person', 'allowed', 'ok'],
      ['person', 'refused', 'bad_pass'],
      ['agent', 'refused', 'bad_signature'],
      ['agent', 'refused', 'bad_signature'],
      ['person', 'allowed', 'ok'],
      ['person', 'refused', 'cap_full'],
    ]);
    const ps = pseudonym(maria.key, DEMO.merchant, DEMO.event, secrets.pseudonym);
    expect(items[0]).toEqual<AuditEvent>({ at: now.toISOString(), pseudonym: ps, merchant: DEMO.merchant, event: DEMO.event, actor: 'person', outcome: 'allowed', reason: 'ok', kind: 'purchase', qty: 1, faceCents: 6000, ticketIds: [expect.stringMatching(/^tkt_/)] });
    // Only a sale carries the counts a bill is rebuilt from (AC9.6).
    expect(items[1].pseudonym).toBe('');
    expect(items.slice(1).every((e) => e.outcome === 'allowed' || e.qty === undefined)).toBe(true);
    expect(items[3].mandateId).toBe('m_1');
    const raw = JSON.stringify(items);
    expect(raw).not.toContain(maria.key);
    expect(raw).not.toContain(maria.pass.passId);
    expect(raw).not.toMatch(/maria/i);
    expect((await store.list('audit/')).every((k) => /^audit\/2026-12-05T12:00:00\.000Z-\d{6}$/.test(k))).toBe(true);
  });

  it('refuses an agent with no mandate, a bad signature or a mandate for another Pass, and charges nothing', async () => {
    const { store, stripe, deps } = setup();
    const maria = await enrol(store, 'CA12345AB');
    const other = await enrol(store, 'ZZ99999');
    expect(await decide(buy(maria.token, { actor: 'agent' }), deps)).toMatchObject({ outcome: 'refused', reason: 'bad_signature' });
    expect(await decide(buy(maria.token, { actor: 'agent', signed: signed(mandateFor(maria.pass.passId), 'bad') }), deps)).toMatchObject({ outcome: 'refused', reason: 'bad_signature' });
    expect(await decide(buy(maria.token, { actor: 'agent', signed: signed(mandateFor(other.pass.passId)) }), deps)).toMatchObject({ outcome: 'refused', reason: 'bad_signature' });
    expect(stripe.methods.create).not.toHaveBeenCalled();
  });

  it('asks Maria when her agent goes over the mandate price, and refuses an expired mandate', async () => {
    const { store, stripe, deps } = setup();
    const maria = await enrol(store, 'CA12345AB');
    const m = mandateFor(maria.pass.passId);
    expect(await decide(buy(maria.token, { actor: 'agent', priceCents: 12000, signed: signed(m) }), deps)).toMatchObject({ outcome: 'ask', reason: 'outside_mandate', used: 0 });
    expect(await decide(buy(maria.token, { actor: 'agent', signed: signed({ ...m, expiresAt: '2026-12-05T11:00:00.000Z' }) }), deps)).toMatchObject({ outcome: 'refused', reason: 'expired' });
    expect(stripe.methods.create).not.toHaveBeenCalled();
    expect(await store.get('mandate-used/m_1')).toBeNull();
  });

  it('never lets one mandate buy more than its quantity (review focus 3)', async () => {
    const { store, deps } = setup();
    const maria = await enrol(store, 'CA12345AB');
    const s = signed(mandateFor(maria.pass.passId, { maxQty: 1 }));
    expect(await decide(buy(maria.token, { actor: 'agent', signed: s }), deps)).toMatchObject({ outcome: 'allowed', used: 1 });
    expect(await decide(buy(maria.token, { actor: 'agent', signed: s }), deps)).toMatchObject({ outcome: 'ask', reason: 'outside_mandate', used: 1 });
    expect(await store.get('mandate-used/m_1')).toBe(1);
  });

  it('refuses a quantity that is not a whole number of at least one', async () => {
    const { store, stripe, deps } = setup();
    const maria = await enrol(store, 'CA12345AB');
    expect(await decide(buy(maria.token, { qty: 0 }), deps)).toMatchObject({ outcome: 'refused', reason: 'outside_mandate', used: 0 });
    expect(await decide(buy(maria.token, { qty: -2 }), deps)).toMatchObject({ outcome: 'refused', reason: 'outside_mandate', used: 0 });
    expect(stripe.methods.create).not.toHaveBeenCalled();
  });

  it('counts nothing when the charge fails with no recording', async () => {
    const { store, stripe, deps } = setup();
    stripe.intents.create.mockRejectedValue(new Error('Stripe is down'));
    const maria = await enrol(store, 'CA12345AB');
    await expect(decide(buy(maria.token, { actor: 'agent', signed: signed(mandateFor(maria.pass.passId)) }), deps)).rejects.toThrow('Stripe is down');
    expect(await store.get(`used/${capKey(maria.key, DEMO.event, secrets.pseudonym)}`)).toBeNull();
    expect(await store.get('mandate-used/m_1')).toBeNull();
    expect(await store.list('ticket/')).toEqual([]);
  });

  it('replays the Stripe recordings when Stripe is down and says so (review focus 5)', async () => {
    const { store, deps } = setup();
    const down = vi.fn(async () => { throw new Error('Stripe is down'); });
    deps.pay = { secretKey: 'sk_test_x', makeClient: () => ({ paymentIntents: { create: down, retrieve: down }, paymentMethods: { create: down } }) };
    writeFileSync(join(dir, `pay-fingerprint.${keyOf(TEST_CARDS.maria)}.json`), JSON.stringify({ fingerprint: 'fp_recorded' }));
    writeFileSync(join(dir, `pay-charge.${keyOf({ cardToken: TEST_CARDS.maria, amountCents: 6000 })}.json`), JSON.stringify({ paymentId: 'pi_recorded', status: 'succeeded', fingerprint: 'fp_recorded' }));
    const maria = await enrol(store, 'CA12345AB');
    const answer = await decideAnswer(buy(maria.token), deps);
    expect(answer).toMatchObject({ outcome: 'allowed', reason: 'ok', paymentId: 'pi_recorded', used: 1, replayed: true, seed: false });
    expect(await store.get<string[]>('card/fp_recorded')).toEqual([maria.pass.passId]);
  });

  it('answers from hand-written seed recordings with seed true when no key works', async () => {
    const { store, deps } = setup();
    deps.pay = { secretKey: undefined };
    writeFileSync(join(dir, `pay-fingerprint.${keyOf(TEST_CARDS.maria)}.json`), JSON.stringify({ seed: true, fingerprint: 'fp_seed' }));
    writeFileSync(join(dir, `pay-charge.${keyOf({ cardToken: TEST_CARDS.maria, amountCents: 6000 })}.json`), JSON.stringify({ seed: true, paymentId: 'pi_seed', status: 'succeeded', fingerprint: 'fp_seed' }));
    const maria = await enrol(store, 'CA12345AB');
    expect(await decideAnswer(buy(maria.token), deps)).toMatchObject({ outcome: 'allowed', paymentId: 'pi_seed', replayed: true, seed: true });
  });

  it('stops at a live key and never replays around it', async () => {
    const { store, stripe, deps } = setup();
    deps.pay = { secretKey: 'sk_live_x', makeClient: stripe.makeClient };
    writeFileSync(join(dir, `pay-fingerprint.${keyOf(TEST_CARDS.maria)}.json`), JSON.stringify({ fingerprint: 'fp_recorded' }));
    const maria = await enrol(store, 'CA12345AB');
    await expect(decide(buy(maria.token), deps)).rejects.toThrow('test mode keys only');
    expect(stripe.methods.create).not.toHaveBeenCalled();
  });

  it('answers live with replayed false', async () => {
    const { store, deps } = setup();
    const maria = await enrol(store, 'CA12345AB');
    expect(await decideAnswer(buy(maria.token), deps)).toMatchObject({ outcome: 'allowed', replayed: false, seed: false });
    expect(await decideAnswer(buy('bad'), deps)).toMatchObject({ outcome: 'refused', reason: 'bad_pass', replayed: false, seed: false });
  });
});

describe('the cap across shops (issue #1, AC4.2)', () => {
  it('refuses the same person at a second shop once 2 of 2 are used, and the shops see different pseudonyms', async () => {
    const { store, deps } = setup();
    const maria = await enrol(store, 'CA12345AB');
    const first = await decide(buy(maria.token), deps);
    const second = await decide(buy(maria.token), deps);
    expect([first.outcome, second.outcome, second.used]).toEqual(['allowed', 'allowed', 2]);
    const other = await decide(buy(maria.token, { merchant: SECOND_SHOP }), deps);
    expect(other).toMatchObject({ outcome: 'refused', reason: 'cap_full', used: 2, cap: CAP_PER_EVENT });
    expect(other.pseudonym).not.toBe(first.pseudonym);
  });

  it('counts across shops after a new Pass too: the key comes from the person, not the Pass', async () => {
    const { store, deps } = setup();
    const maria = await enrol(store, 'CA12345AB');
    await decide(buy(maria.token), deps);
    const again = await enrol(store, 'ca-12345-ab');
    expect(await decide(buy(again.token, { merchant: SECOND_SHOP }), deps)).toMatchObject({ outcome: 'allowed', used: 2 });
    expect(await decide(buy(again.token, { merchant: SECOND_SHOP }), deps)).toMatchObject({ outcome: 'refused', reason: 'cap_full' });
  });

  it('keeps two people apart at the same shops', async () => {
    const { store, deps } = setup();
    const maria = await enrol(store, 'CA12345AB');
    const luca = await enrol(store, 'FR55555XY');
    for (let i = 0; i < 2; i++) await decide(buy(maria.token), deps);
    expect(await decide(buy(luca.token, { merchant: SECOND_SHOP, cardToken: TEST_CARDS.friend, deviceId: 'device-luca' }), deps)).toMatchObject({ outcome: 'allowed', used: 1 });
  });
});
