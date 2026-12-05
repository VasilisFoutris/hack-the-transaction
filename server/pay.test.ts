import { afterEach, describe, expect, it, vi } from 'vitest';
import { cardFingerprint, chargeTicket, createPayment, readPayment } from './pay';

afterEach(() => vi.unstubAllEnvs());

describe('the pay guard', () => {
  it('refuses a key that does not start with sk_test_ and creates no client', async () => {
    const makeClient = vi.fn();
    await expect(createPayment({ amount: 1999, currency: 'eur', description: 'x' }, { secretKey: 'sk_live_x', makeClient })).rejects.toThrow('test mode keys only');
    await expect(readPayment('pi_1', { secretKey: 'rk_live_x', makeClient })).rejects.toThrow('test mode keys only');
    expect(makeClient).not.toHaveBeenCalled();
  });

  it('says so when no key is set', async () => {
    await expect(createPayment({ amount: 1999, currency: 'eur', description: 'x' }, { secretKey: undefined, makeClient: vi.fn() })).rejects.toThrow('STRIPE_SECRET_KEY is not set');
  });

  it('creates and confirms a test card payment', async () => {
    const create = vi.fn(async (params: Record<string, unknown>) => ({ id: 'pi_test_1', status: 'succeeded', amount: params.amount as number, currency: params.currency as string }));
    const out = await createPayment({ amount: 1999, currency: 'eur', description: 'Demo order' }, { secretKey: 'sk_test_x', makeClient: () => ({ paymentIntents: { create, retrieve: vi.fn() } }) });
    expect(out).toEqual({ id: 'pi_test_1', status: 'succeeded', amount: 1999, currency: 'eur' });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      amount: 1999, currency: 'eur', description: 'Demo order', confirm: true, payment_method: 'pm_card_visa',
      automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
    }));
  });
});

describe('the card fingerprint and the ticket charge', () => {
  const fakeClient = (fingerprint = 'fp_visa_1') => {
    const methods = { create: vi.fn(async (params: Record<string, unknown>) => ({ id: 'pm_test_1', card: { fingerprint, token: (params.card as { token: string }).token } })) };
    const intents = {
      create: vi.fn(async (params: Record<string, unknown>) => ({ id: 'pi_test_2', status: 'succeeded', amount: params.amount as number, currency: params.currency as string })),
      retrieve: vi.fn(),
    };
    return { methods, intents, makeClient: vi.fn(() => ({ paymentIntents: intents, paymentMethods: methods })) };
  };

  it('cardFingerprint makes a card PaymentMethod from the token and returns its fingerprint', async () => {
    const { methods, makeClient } = fakeClient('fp_visa_1');
    await expect(cardFingerprint('tok_visa', { secretKey: 'sk_test_x', makeClient })).resolves.toBe('fp_visa_1');
    expect(methods.create).toHaveBeenCalledWith({ type: 'card', card: { token: 'tok_visa' } });
  });

  it('chargeTicket confirms a euro PaymentIntent on the PaymentMethod it made', async () => {
    const { methods, intents, makeClient } = fakeClient('fp_mc_1');
    const out = await chargeTicket({ cardToken: 'tok_mastercard', amountCents: 6000, description: 'One derby ticket' }, { secretKey: 'sk_test_x', makeClient });
    expect(out).toEqual({ paymentId: 'pi_test_2', status: 'succeeded', fingerprint: 'fp_mc_1' });
    expect(methods.create).toHaveBeenCalledWith({ type: 'card', card: { token: 'tok_mastercard' } });
    expect(intents.create).toHaveBeenCalledWith(expect.objectContaining({
      amount: 6000, currency: 'eur', description: 'One derby ticket', payment_method: 'pm_test_1', confirm: true,
      automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
    }));
  });

  it('refuses a key without sk_test_ before any call', async () => {
    const { makeClient } = fakeClient();
    await expect(cardFingerprint('tok_visa', { secretKey: 'sk_live_x', makeClient })).rejects.toThrow('test mode keys only');
    await expect(chargeTicket({ cardToken: 'tok_visa', amountCents: 6000, description: 'x' }, { secretKey: 'pk_test_x', makeClient })).rejects.toThrow('test mode keys only');
    expect(makeClient).not.toHaveBeenCalled();
  });

  it('says so when Stripe gives a card with no fingerprint', async () => {
    const makeClient = () => ({ paymentIntents: { create: vi.fn(), retrieve: vi.fn() }, paymentMethods: { create: vi.fn(async () => ({ id: 'pm_1', card: null })) } });
    await expect(cardFingerprint('tok_visa', { secretKey: 'sk_test_x', makeClient })).rejects.toThrow('no card fingerprint');
  });
});
