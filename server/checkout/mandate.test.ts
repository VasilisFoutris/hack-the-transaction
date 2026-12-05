import { describe, expect, it } from 'vitest';
import type { Mandate } from '../../shared/types';
import { withinMandate } from './mandate';

const now = new Date('2026-12-05T12:00:00.000Z');
const mandate: Mandate = {
  mandateId: 'm_1', passId: 'pass_1', merchant: 'inter-tickets', event: 'derby-2026-12-13',
  maxQty: 2, maxPriceCents: 8000, currency: 'eur', expiresAt: '2026-12-05T18:00:00.000Z',
};
const req = { merchant: 'inter-tickets', event: 'derby-2026-12-13', qty: 1, priceCents: 6000 };

describe('withinMandate', () => {
  it('lets a €60 ticket through an €80 limit', () => {
    expect(withinMandate(mandate, req, 0, now)).toEqual({ ok: true });
  });
  it('stops a €120 ticket', () => {
    expect(withinMandate(mandate, { ...req, priceCents: 12000 }, 0, now)).toEqual({ ok: false, reason: 'outside_mandate' });
  });
  it('stops another event and another merchant', () => {
    expect(withinMandate(mandate, { ...req, event: 'derby-2027-04-20' }, 0, now)).toEqual({ ok: false, reason: 'outside_mandate' });
    expect(withinMandate(mandate, { ...req, merchant: 'milan-tickets' }, 0, now)).toEqual({ ok: false, reason: 'outside_mandate' });
  });
  it('says expired once the mandate has run out', () => {
    expect(withinMandate({ ...mandate, expiresAt: '2026-12-05T11:59:59.000Z' }, req, 0, now)).toEqual({ ok: false, reason: 'expired' });
    expect(withinMandate({ ...mandate, expiresAt: 'not a date' }, req, 0, now)).toEqual({ ok: false, reason: 'expired' });
  });
  it('never buys more than its quantity, counting what it already bought (review focus 3)', () => {
    const one = { ...mandate, maxQty: 1 };
    expect(withinMandate(one, req, 0, now)).toEqual({ ok: true });
    expect(withinMandate(one, req, 1, now)).toEqual({ ok: false, reason: 'outside_mandate' });
    expect(withinMandate(mandate, { ...req, qty: 2 }, 1, now)).toEqual({ ok: false, reason: 'outside_mandate' });
  });
  it('stops a quantity that is not a whole number of at least one', () => {
    expect(withinMandate(mandate, { ...req, qty: 0 }, 0, now)).toEqual({ ok: false, reason: 'outside_mandate' });
    expect(withinMandate(mandate, { ...req, qty: -1 }, 0, now)).toEqual({ ok: false, reason: 'outside_mandate' });
    expect(withinMandate(mandate, { ...req, qty: 1.5 }, 0, now)).toEqual({ ok: false, reason: 'outside_mandate' });
  });
});
