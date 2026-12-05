import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SignedMandate } from '../../shared/types';
import { DEMO } from '../../shared/types';
import type { CheckoutDeps } from '../checkout/decide';
import { memoryStore } from '../store';
import { fakeStripe, mariaWithMandate, secrets } from './testing';
import { buyTicketTool, type BuyTicketContext } from './tools';

const now = new Date('2026-12-05T12:00:00.000Z');

let dir: string;
beforeEach(() => {
  vi.stubEnv('DEMO_RECORD', '');
  vi.stubEnv('DEMO_FORCE_REPLAY', '');
  dir = mkdtempSync(join(tmpdir(), 'cosign-tools-'));
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

async function setup(over: Partial<BuyTicketContext> = {}) {
  const store = memoryStore();
  const stripe = fakeStripe();
  const deps: CheckoutDeps = { store, secrets, pay: { secretKey: 'sk_test_x', makeClient: stripe.makeClient }, now: () => now, recordingsDir: dir };
  const maria = await mariaWithMandate(store);
  const ctx: BuyTicketContext = { passToken: maria.token, signed: maria.signed, deps, cardToken: 'tok_mastercard', deviceId: 'device-maria', ...over };
  return { store, stripe, deps, maria, ctx };
}

const request = { event: DEMO.event, qty: 1, maxPriceCents: 8000 };

describe('buy_ticket', () => {
  it('is named buy_ticket and asks for event, qty and maxPriceCents', () => {
    const tool = buyTicketTool({ passToken: '', deps: {} as CheckoutDeps, cardToken: '', deviceId: '' });
    expect(tool.name).toBe('buy_ticket');
    expect(tool.input_schema.required).toEqual(['event', 'qty', 'maxPriceCents']);
  });

  it('buys a €60 ticket inside a real software signed mandate', async () => {
    const { ctx, stripe } = await setup();
    const out = await buyTicketTool(ctx).run(request);
    expect(out).toMatchObject({ outcome: 'allowed', reason: 'ok', used: 1, cap: 2, priceCents: 6000, maxPriceCents: 8000 });
    expect(stripe.intents.create).toHaveBeenCalledWith(expect.objectContaining({ amount: 6000, currency: 'eur' }));
  });

  it('asks Maria when the shop offers a €120 ticket, over her €80 mandate', async () => {
    const { ctx, stripe } = await setup({ priceCents: 12000 });
    const seen = vi.fn();
    const out = await buyTicketTool({ ...ctx, onDecision: seen }).run(request);
    expect(out).toMatchObject({ outcome: 'ask', reason: 'outside_mandate', used: 0, priceCents: 12000 });
    expect(seen).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'ask', replayed: false, seed: false }));
    expect(stripe.methods.create).not.toHaveBeenCalled();
  });

  it('refuses with bad_signature when there is no mandate', async () => {
    const { ctx, stripe } = await setup({ signed: undefined });
    expect(await buyTicketTool(ctx).run(request)).toMatchObject({ outcome: 'refused', reason: 'bad_signature' });
    expect(stripe.methods.create).not.toHaveBeenCalled();
  });

  it('refuses with bad_signature when the mandate was changed after signing', async () => {
    const { ctx } = await setup();
    const forged: SignedMandate = { ...ctx.signed!, mandate: { ...ctx.signed!.mandate, maxPriceCents: 20000 } };
    expect(await buyTicketTool({ ...ctx, signed: forged, priceCents: 12000 }).run(request)).toMatchObject({ outcome: 'refused', reason: 'bad_signature' });
  });
});
