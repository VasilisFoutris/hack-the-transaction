import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mandate, PurchaseRequest, SignedMandate } from '../../shared/types';
import { DEMO, SECOND_SHOP, TEST_CARDS } from '../../shared/types';
import { issuePass, personKey, signPassToken } from '../identity/pass';
import { memoryStore, type Store } from '../store';
import { capKey } from './cap';
import { decide, type CheckoutDeps } from './decide';
import { cancel, heldFor, reserve } from './hold';

const secrets = { pass: 'pass-token-secret', pseudonym: 'pseudonym-secret' };
const claims = { unique: true as const, over18: true, country: 'IT' };
let now = new Date('2026-12-05T12:00:00.000Z');
const later = (ms: number) => new Date(now.getTime() + ms);

let dir: string;
beforeEach(() => { now = new Date('2026-12-05T12:00:00.000Z'); dir = mkdtempSync(join(tmpdir(), 'cosign-hold-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function setup() {
  const store = memoryStore();
  let n = 0;
  const client = {
    paymentMethods: { create: vi.fn(async (p: Record<string, unknown>) => ({ id: `pm_${++n}`, card: { fingerprint: `fp_${(p.card as { token: string }).token}` } })) },
    paymentIntents: { create: vi.fn(async (p: Record<string, unknown>) => ({ id: `pi_${++n}`, status: 'succeeded', amount: p.amount as number, currency: p.currency as string })), retrieve: vi.fn() },
  };
  const deps: CheckoutDeps = { store, secrets, pay: { secretKey: 'sk_test_x', makeClient: () => client }, now: () => now, verifyMandate: async (s: SignedMandate) => ({ ok: s.assertion === 'good' }), recordingsDir: dir };
  return { store, deps };
}

async function enrol(store: Store) {
  const key = personKey({ country: 'IT', docType: 'id', docNumber: 'CA12345AB' }, 'person-key-secret');
  const pass = await issuePass(store, key, claims);
  return { key, pass, token: await signPassToken(pass, secrets.pass), ck: capKey(key, DEMO.event, secrets.pseudonym) };
}

const mandate = (passId: string, over: Partial<Mandate> = {}): Mandate => ({
  mandateId: 'm_1', passId, merchant: DEMO.merchant, event: DEMO.event, maxQty: 1, maxPriceCents: 8000, currency: 'eur', expiresAt: later(3600_000).toISOString(), ...over,
});
const signed = (m: Mandate): SignedMandate => ({ mandate: m, assertion: 'good', kind: 'software' });
const buy = (passToken: string, over: Partial<PurchaseRequest> = {}): PurchaseRequest => ({
  passToken, merchant: DEMO.merchant, event: DEMO.event, qty: 1, priceCents: DEMO.faceCents, actor: 'person', cardToken: TEST_CARDS.maria, deviceId: 'device-maria', ...over,
});

describe('mandates hold tickets (issue #1, AC3.2 to 3.6)', () => {
  it('holds the mandate tickets when signed, so the person cannot buy past the cap meanwhile', async () => {
    const { store, deps } = setup();
    const maria = await enrol(store);
    await decide(buy(maria.token), deps);
    expect(await reserve(store, mandate(maria.pass.passId), maria.ck, now)).toEqual({ ok: true, used: 1, held: 1 });
    expect(await decide(buy(maria.token, { merchant: SECOND_SHOP }), deps)).toMatchObject({ outcome: 'refused', reason: 'cap_full' });
    expect(await decide(buy(maria.token, { actor: 'agent', signed: signed(mandate(maria.pass.passId)) }), deps)).toMatchObject({ outcome: 'allowed', used: 2 });
    expect(await heldFor(store, maria.ck, now)).toBe(0);
  });

  it('refuses at signing a mandate that would pass the cap, at any shop', async () => {
    const { store, deps } = setup();
    const maria = await enrol(store);
    await decide(buy(maria.token, { merchant: SECOND_SHOP }), deps);
    expect(await reserve(store, mandate(maria.pass.passId, { maxQty: 2 }), maria.ck, now)).toMatchObject({ ok: false, reason: 'cap_full' });
    expect(await reserve(store, mandate(maria.pass.passId, { mandateId: 'm_2', maxQty: 1 }), maria.ck, now)).toMatchObject({ ok: true });
    expect(await reserve(store, mandate(maria.pass.passId, { mandateId: 'm_3', maxQty: 1 }), maria.ck, now)).toMatchObject({ ok: false, reason: 'cap_full' });
  });

  it('gives the tickets back when the mandate expires unused', async () => {
    const { store, deps } = setup();
    const maria = await enrol(store);
    await reserve(store, mandate(maria.pass.passId, { maxQty: 2, expiresAt: later(60_000).toISOString() }), maria.ck, now);
    expect(await decide(buy(maria.token), deps)).toMatchObject({ outcome: 'refused', reason: 'cap_full' });
    now = later(61_000);
    expect(await decide(buy(maria.token), deps)).toMatchObject({ outcome: 'allowed', used: 1 });
  });

  it('refuses the agent before the window opens, then buys with no tap once it is open', async () => {
    const { store, deps } = setup();
    const maria = await enrol(store);
    const m = mandate(maria.pass.passId, { notBefore: later(600_000).toISOString(), expiresAt: later(7200_000).toISOString() });
    await reserve(store, m, maria.ck, now);
    expect(await decide(buy(maria.token, { actor: 'agent', signed: signed(m) }), deps)).toMatchObject({ outcome: 'refused', reason: 'not_yet' });
    now = later(600_000);
    expect(await decide(buy(maria.token, { actor: 'agent', signed: signed(m) }), deps)).toMatchObject({ outcome: 'allowed' });
  });

  it('lets only the signer cancel, gives the tickets back and refuses the agent after', async () => {
    const { store, deps } = setup();
    const maria = await enrol(store);
    const m = mandate(maria.pass.passId, { maxQty: 2 });
    await reserve(store, m, maria.ck, now);
    expect(await cancel(store, 'm_1', 'pass_someone_else')).toBe(false);
    expect(await cancel(store, 'm_1', maria.pass.passId)).toBe(true);
    expect(await heldFor(store, maria.ck, now)).toBe(0);
    expect(await decide(buy(maria.token, { actor: 'agent', signed: signed(m) }), deps)).toMatchObject({ outcome: 'refused', reason: 'cancelled' });
    expect(await decide(buy(maria.token), deps)).toMatchObject({ outcome: 'allowed', used: 1 });
  });

  it('lets the person approve what the agent asked for, using the ticket the mandate holds', async () => {
    const { store, deps } = setup();
    const maria = await enrol(store);
    await decide(buy(maria.token), deps);
    const m = mandate(maria.pass.passId);
    await reserve(store, m, maria.ck, now);
    expect(await decide(buy(maria.token, { actor: 'agent', signed: signed(m), priceCents: 12000 }), deps)).toMatchObject({ outcome: 'ask', reason: 'outside_mandate' });
    expect(await decide(buy(maria.token, { priceCents: 12000 }), deps)).toMatchObject({ outcome: 'refused', reason: 'cap_full' });
    expect(await decide(buy(maria.token, { priceCents: 12000, approves: 'm_1' }), deps)).toMatchObject({ outcome: 'allowed', used: 2 });
    expect(await heldFor(store, maria.ck, now)).toBe(0);
  });
});
