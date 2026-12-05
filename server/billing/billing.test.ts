import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { AuditEvent } from '../../shared/types';
import { DEMO, DEMO_ORGANISER } from '../../shared/types';
import { appendAudit } from '../checkout/audit';
import { keyOf } from '../fallback';
import { memoryStore } from '../store';
import { closeEvent, readBill } from './close';
import { feeCents, isBillable } from './fee';
import { registerOrganiser } from './organiser';

const terms = DEMO_ORGANISER.terms;
const base = { at: '2026-12-05T10:00:00.000Z', pseudonym: 'ps_x', merchant: DEMO.merchant, event: DEMO.event, actor: 'person' as const };
const sale = (qty: number, faceCents = 6000): AuditEvent => ({ ...base, outcome: 'allowed', reason: 'ok', kind: 'purchase', qty, faceCents, ticketIds: Array.from({ length: qty }, (_, i) => `tkt_${i}`) });
const refused: AuditEvent = { ...base, outcome: 'refused', reason: 'cap_full', kind: 'purchase' };

describe('the fee', () => {
  it('is the higher of 30 cents and 1 percent of face value', () => {
    expect(feeCents(6000, terms)).toBe(60);
    expect(feeCents(2000, terms)).toBe(30);
    expect(feeCents(12000, terms)).toBe(120);
  });
});

describe('what is billable', () => {
  it('bills only completed sales', () => {
    expect(isBillable(sale(1))).toBe(true);
    expect(isBillable({ ...sale(1), kind: undefined })).toBe(true);
    expect(isBillable({ ...sale(1), actor: 'agent', mandateId: 'mdt_1' })).toBe(true);
    expect(isBillable(refused)).toBe(false);
    expect(isBillable({ ...base, outcome: 'ask', reason: 'outside_mandate', kind: 'purchase' })).toBe(false);
    expect(isBillable({ ...base, outcome: 'step_up', reason: 'shared_card', kind: 'purchase' })).toBe(false);
    expect(isBillable({ ...base, outcome: 'allowed', reason: 'ok', kind: 'transfer' })).toBe(false);
    expect(isBillable({ ...base, outcome: 'allowed', reason: 'ok', kind: 'purchase' })).toBe(false);
  });
});

function fakeStripe(opts: { fail?: boolean } = {}) {
  const charges = vi.fn(async (params: Record<string, unknown>) => {
    if (opts.fail) throw new Error('Stripe is down');
    return { id: 'pi_bill_1', status: 'succeeded', amount: params.amount as number, currency: 'eur' };
  });
  const client = {
    customers: { create: vi.fn(async () => ({ id: 'cus_test_1' })) },
    setupIntents: { create: vi.fn(async () => ({ id: 'seti_1', status: 'succeeded', payment_method: { id: 'pm_saved_1', card: { brand: 'visa', last4: '4242' } } })) },
    paymentIntents: { create: charges, retrieve: vi.fn() },
  };
  return { client, charges };
}

async function setup(opts: { fail?: boolean; dir?: string } = {}) {
  const store = memoryStore();
  const { client, charges } = fakeStripe(opts);
  const deps = { store, pay: { secretKey: 'sk_test_x', makeClient: () => client as never }, now: () => new Date('2026-12-13T23:00:00.000Z'), recordingsDir: opts.dir ?? mkdtempSync(join(tmpdir(), 'bill-')) };
  // 2 allowed tickets, 3 refusals and 1 transfer.
  for (const e of [sale(1), sale(1), refused, refused, refused, { ...base, outcome: 'allowed', reason: 'ok', kind: 'transfer' } as AuditEvent]) await appendAudit(store, e);
  return { store, deps, client, charges };
}

describe('registration', () => {
  it('saves a card and charges nothing', async () => {
    const { deps, client, charges } = await setup();
    const { organiser } = await registerOrganiser('Derby Events Milano', deps);
    expect(organiser.card).toEqual({ brand: 'visa', last4: '4242' });
    expect(client.setupIntents.create).toHaveBeenCalledWith(expect.objectContaining({ usage: 'off_session', confirm: true }));
    expect(charges).not.toHaveBeenCalled();
  });
});

describe('closing the event', () => {
  it('bills the 2 tickets, counts 3 blocked and charges once even when closed twice', async () => {
    const { deps, charges, store } = await setup();
    await registerOrganiser('Derby Events Milano', deps);
    const bill = await closeEvent(DEMO.event, deps);
    expect(bill).toMatchObject({ tickets: 2, feePerTicketCents: 60, totalCents: 120, blocked: 3, status: 'charged', paymentId: 'pi_bill_1', replayed: false });
    expect(charges).toHaveBeenCalledWith(expect.objectContaining({ amount: 120, off_session: true, confirm: true, customer: 'cus_test_1' }), expect.objectContaining({ idempotencyKey: expect.any(String) }));
    const again = await closeEvent(DEMO.event, deps);
    expect(again).toEqual(bill);
    expect(charges).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(await readBill(store))).not.toContain('ps_x');
  });

  it('keeps the bill as not charged yet when Stripe fails with no recording', async () => {
    const { deps } = await setup({ fail: true });
    await registerOrganiser('Derby Events Milano', deps);
    expect((await closeEvent(DEMO.event, deps)).status).toBe('not_charged_yet');
  });

  it('replays the recording when Stripe fails and says so', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bill-'));
    writeFileSync(join(dir, `billing-charge.${keyOf({ amountCents: 120 })}.json`), JSON.stringify({ paymentId: 'pi_recorded', status: 'succeeded' }));
    const { deps } = await setup({ fail: true, dir });
    await registerOrganiser('Derby Events Milano', deps);
    expect(await closeEvent(DEMO.event, deps)).toMatchObject({ status: 'charged', paymentId: 'pi_recorded', replayed: true });
  });
});
