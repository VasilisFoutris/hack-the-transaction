import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CheckoutDeps } from '../checkout/decide';
import { memoryStore } from '../store';
import { lastScalper, runScalper, SCALPER_LAST_KEY } from './run';

const now = new Date('2026-12-05T12:00:00.000Z');

beforeEach(() => {
  vi.stubEnv('DEMO_RECORD', '');
  vi.stubEnv('DEMO_FORCE_REPLAY', '');
});
afterEach(() => vi.unstubAllEnvs());

function setup() {
  const store = memoryStore();
  const network = vi.fn(async () => { throw new Error('the scalper must never reach Stripe'); });
  const deps: CheckoutDeps = {
    store,
    secrets: { pass: 'pass-token-secret', pseudonym: 'pseudonym-secret' },
    pay: { secretKey: 'sk_test_x', makeClient: () => ({ paymentIntents: { create: network, retrieve: network }, paymentMethods: { create: network } }) },
    now: () => now,
  };
  return { store, deps, network };
}

describe('runScalper', () => {
  it('without Cosign, 34 accounts buy 2 each: 68 tickets', async () => {
    const { deps } = setup();
    expect(await runScalper(deps, { cosign: false })).toEqual({ tickets: 68, accounts: 34, flagged: 0 });
  });

  it('with Cosign, 34 accounts of one person stop at 2 and the ten Pass card ring is flagged from the fourth Pass', async () => {
    const { deps, network } = setup();
    const started = performance.now();
    const out = await runScalper(deps, { cosign: true });
    expect(performance.now() - started).toBeLessThan(1000);
    expect(out.tickets).toBe(2);
    expect(out.accounts).toBe(34);
    expect(out.flagged).toBeGreaterThanOrEqual(1);
    expect(out.cardRing).toEqual({ passes: 10, bought: 3, flagged: 7 });
    expect(out.flagged).toBe(out.cardRing?.flagged);
    expect(network).not.toHaveBeenCalled();
  });

  it('keeps the simulation off the real store and merges the summary under scalper/last', async () => {
    const { store, deps } = setup();
    await runScalper(deps, { cosign: false });
    await runScalper(deps, { cosign: true });
    expect(await store.list('')).toEqual([SCALPER_LAST_KEY]);
    expect(await lastScalper(store)).toEqual({ off: 68, on: 2, flagged: 7, at: now.toISOString() });
  });

  it('runs with empty secrets, since the simulation keeps its tokens to itself', async () => {
    const { deps } = setup();
    deps.secrets = { pass: '', pseudonym: '' };
    expect(await runScalper(deps, { cosign: true })).toMatchObject({ tickets: 2, flagged: 7 });
  });

  it('still answers when DEMO_FORCE_REPLAY is set, from its own simulated recordings', async () => {
    vi.stubEnv('DEMO_FORCE_REPLAY', '1');
    const { deps } = setup();
    expect(await runScalper(deps, { cosign: true })).toMatchObject({ tickets: 2, flagged: 7 });
  });
});
