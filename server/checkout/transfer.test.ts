import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PurchaseRequest, Ticket } from '../../shared/types';
import { CAP_PER_EVENT, DEMO, TEST_CARDS } from '../../shared/types';
import { issuePass, personKey, signPassToken } from '../identity/pass';
import { memoryStore, type Store } from '../store';
import { listAudit } from './audit';
import { capKey, readUsed } from './cap';
import { decide, type CheckoutDeps } from './decide';
import { pseudonym } from './pseudonym';
import { acceptMandate, transfer } from './transfer';
import { ECDSA_P256, softwareSign } from './challenge';
import { softwareCredential } from './signature';
import type { Pass, SignedMandate } from '../../shared/types';

const secrets = { pass: 'pass-token-secret', pseudonym: 'pseudonym-secret' };
const claims = { unique: true as const, over18: true, country: 'IT' };
const now = new Date('2026-12-05T12:00:00.000Z');

let dir: string;
beforeEach(() => {
  vi.stubEnv('DEMO_RECORD', '');
  vi.stubEnv('DEMO_FORCE_REPLAY', '');
  dir = mkdtempSync(join(tmpdir(), 'cosign-transfer-'));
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
  const deps: CheckoutDeps = { store, secrets, pay: { secretKey: 'sk_test_x', makeClient: stripe.makeClient }, now: () => now, recordingsDir: dir };
  return { store, stripe, deps };
}

async function enrol(store: Store, docNumber: string) {
  const key = personKey({ country: 'IT', docType: 'id', docNumber }, 'person-key-secret');
  const pass = await issuePass(store, key, claims);
  return { key, pass, token: await signPassToken(pass, secrets.pass), ps: pseudonym(key, DEMO.merchant, DEMO.event, secrets.pseudonym), ck: capKey(key, DEMO.event, secrets.pseudonym) };
}

const buy = (passToken: string, cardToken: string, deviceId: string): PurchaseRequest => ({
  passToken, merchant: DEMO.merchant, event: DEMO.event, qty: 1, priceCents: DEMO.faceCents, actor: 'person', cardToken, deviceId,
});

/** Maria with one ticket bought through the checkout, and a friend with none. */
async function mariaAndFriend() {
  const s = setup();
  const maria = await enrol(s.store, 'CA12345AB');
  const friend = await enrol(s.store, 'FR55555XY');
  const bought = await decide(buy(maria.token, TEST_CARDS.maria, 'device-maria'), s.deps);
  expect(bought.outcome).toBe('allowed');
  return { ...s, maria, friend, ticketId: bought.ticketId! };
}

describe('transfer', () => {
  it('moves a ticket at face value: the friend holds it, the friend counts 1 and Maria gets her slot back', async () => {
    const { store, deps, stripe, maria, friend, ticketId } = await mariaAndFriend();
    const charges = stripe.intents.create.mock.calls.length;
    const d = await transfer(ticketId, maria.token, friend.token, deps);
    expect(d).toEqual({ outcome: 'allowed', reason: 'ok', pseudonym: friend.ps, used: 1, cap: CAP_PER_EVENT, ticketId });
    expect((await store.get<Ticket>(`ticket/${ticketId}`))?.holderPassId).toBe(friend.pass.passId);
    expect(await readUsed(store, friend.ck)).toBe(1);
    expect(await readUsed(store, maria.ck)).toBe(0);
    expect(stripe.intents.create.mock.calls.length).toBe(charges);
  });

  it('refuses a friend at 2 of 2 with cap_full and the ticket stays with Maria', async () => {
    const { store, deps, maria, friend, ticketId } = await mariaAndFriend();
    for (let i = 0; i < 2; i++) await decide(buy(friend.token, TEST_CARDS.friend, 'device-friend'), deps);
    expect(await readUsed(store, friend.ck)).toBe(2);
    expect(await transfer(ticketId, maria.token, friend.token, deps)).toMatchObject({ outcome: 'refused', reason: 'cap_full', pseudonym: friend.ps, used: 2, cap: 2 });
    expect((await store.get<Ticket>(`ticket/${ticketId}`))?.holderPassId).toBe(maria.pass.passId);
    expect(await readUsed(store, maria.ck)).toBe(1);
    expect(await readUsed(store, friend.ck)).toBe(2);
  });

  it('refuses a price above face value with outside_mandate and moves nothing', async () => {
    const { store, deps, maria, friend, ticketId } = await mariaAndFriend();
    expect(await transfer(ticketId, maria.token, friend.token, deps, { priceCents: DEMO.faceCents + 1 })).toMatchObject({ outcome: 'refused', reason: 'outside_mandate', used: 0 });
    expect((await store.get<Ticket>(`ticket/${ticketId}`))?.holderPassId).toBe(maria.pass.passId);
    expect(await readUsed(store, friend.ck)).toBe(0);
    expect(await transfer(ticketId, maria.token, friend.token, deps, { priceCents: 3000 })).toMatchObject({ outcome: 'allowed', used: 1 });
  });

  it('refuses a bad token on either side with bad_pass', async () => {
    const { store, deps, maria, friend, ticketId } = await mariaAndFriend();
    expect(await transfer(ticketId, 'not-a-token', friend.token, deps)).toEqual({ outcome: 'refused', reason: 'bad_pass', pseudonym: '', used: 0, cap: 2 });
    expect(await transfer(ticketId, maria.token, 'not-a-token', deps)).toMatchObject({ outcome: 'refused', reason: 'bad_pass', pseudonym: '' });
    expect((await store.get<Ticket>(`ticket/${ticketId}`))?.holderPassId).toBe(maria.pass.passId);
  });

  it('refuses a ticket the giver does not hold, an unknown ticket and a transfer to oneself', async () => {
    const { deps, maria, friend, ticketId } = await mariaAndFriend();
    expect(await transfer(ticketId, friend.token, maria.token, deps)).toMatchObject({ outcome: 'refused', reason: 'bad_pass' });
    expect(await transfer('tkt_missing', maria.token, friend.token, deps)).toMatchObject({ outcome: 'refused', reason: 'bad_pass' });
    expect(await transfer(ticketId, maria.token, maria.token, deps)).toMatchObject({ outcome: 'refused', reason: 'bad_pass' });
  });

  it('adds exactly one audit event per call, with the friend pseudonym and no name', async () => {
    const { store, deps, maria, friend, ticketId } = await mariaAndFriend();
    const before = (await listAudit(store)).length;
    await transfer(ticketId, maria.token, friend.token, deps);
    const items = await listAudit(store);
    expect(items).toHaveLength(before + 1);
    expect(items.at(-1)).toEqual({ at: now.toISOString(), pseudonym: friend.ps, merchant: DEMO.merchant, event: DEMO.event, actor: 'person', outcome: 'allowed', reason: 'ok', kind: 'transfer' });
    await transfer(ticketId, 'bad', friend.token, deps);
    expect(await listAudit(store)).toHaveLength(before + 2);
    expect(JSON.stringify(await listAudit(store))).not.toContain(friend.pass.passId);
  });
});

/** Gives the friend's Pass a software key and returns a signer for that key. */
async function friendKey(store: Store, pass: Pass) {
  const pair = (await crypto.subtle.generateKey(ECDSA_P256, true, ['sign', 'verify'])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const withKey: Pass = { ...pass, credential: softwareCredential(jwk) };
  await store.set(`pass/${pass.passId}`, withKey);
  return async (m: ReturnType<typeof acceptMandate>): Promise<SignedMandate> => ({ mandate: m, assertion: await softwareSign(pair.privateKey, m), kind: 'software' });
}

describe('transfer with the friend\'s acceptance', () => {
  it('moves the ticket when the friend signed an acceptance for it', async () => {
    const { store, deps, maria, friend, ticketId } = await mariaAndFriend();
    const sign = await friendKey(store, friend.pass);
    const accept = await sign(acceptMandate(ticketId, friend.pass.passId, DEMO.event, DEMO.faceCents, now));
    const d = await transfer(ticketId, maria.token, friend.token, deps, { accept });
    expect(d.outcome).toBe('allowed');
    expect((await store.get<Ticket>(`ticket/${ticketId}`))?.holderPassId).toBe(friend.pass.passId);
  });

  it('refuses with bad_signature an acceptance for another ticket, a lower price, a tampered one or an expired one', async () => {
    const { store, deps, maria, friend, ticketId } = await mariaAndFriend();
    const sign = await friendKey(store, friend.pass);
    const other = await sign(acceptMandate('tkt_other', friend.pass.passId, DEMO.event, DEMO.faceCents, now));
    const cheap = await sign(acceptMandate(ticketId, friend.pass.passId, DEMO.event, DEMO.faceCents - 100, now));
    const good = await sign(acceptMandate(ticketId, friend.pass.passId, DEMO.event, DEMO.faceCents, now));
    const tampered: SignedMandate = { ...good, mandate: { ...good.mandate, maxPriceCents: DEMO.faceCents * 2 } };
    const old = await sign(acceptMandate(ticketId, friend.pass.passId, DEMO.event, DEMO.faceCents, new Date(now.getTime() - 3600_000)));
    for (const accept of [other, cheap, tampered, old]) {
      const d = await transfer(ticketId, maria.token, friend.token, deps, { accept });
      expect(d).toMatchObject({ outcome: 'refused', reason: 'bad_signature' });
    }
    expect((await store.get<Ticket>(`ticket/${ticketId}`))?.holderPassId).toBe(maria.pass.passId);
  });

  it('tags its audit events as transfers', async () => {
    const { store, deps, maria, friend, ticketId } = await mariaAndFriend();
    await transfer(ticketId, maria.token, friend.token, deps);
    const items = await listAudit(store);
    expect(items.map((e) => e.kind)).toEqual(['purchase', 'transfer']);
  });
});
