// Throwaway live check. Prints no key and nothing from .env.
import { keyOf, withFallback } from '../../server/fallback.ts';
import { cardFingerprint, chargeTicket } from '../../server/pay.ts';

const pay = { secretKey: process.env.STRIPE_SECRET_KEY };
console.log('key is test mode:', Boolean(pay.secretKey?.startsWith('sk_test_')));
const out: Record<string, unknown> = {};
for (const [label, token] of [['mastercard', 'tok_mastercard'], ['amex', 'tok_amex'], ['visa #1', 'tok_visa'], ['visa #2', 'tok_visa']]) {
  const r = await withFallback('pay-fingerprint', async () => ({ fingerprint: await cardFingerprint(token, pay) }), { key: keyOf(token) });
  out[label] = r;
  console.log(label, token, '->', r.data.fingerprint, 'replayed:', r.replayed);
}
console.log('visa stable across two calls:', (out['visa #1'] as any).data.fingerprint === (out['visa #2'] as any).data.fingerprint);
const charge = await withFallback('pay-charge', () => chargeTicket({ cardToken: 'tok_mastercard', amountCents: 6000, description: 'Cosign: 1 ticket for derby-2026-12-13 at inter-tickets' }, pay), { key: keyOf({ cardToken: 'tok_mastercard', amountCents: 6000 }) });
console.log('charge:', JSON.stringify(charge));
console.log('charge fingerprint equals mastercard fingerprint:', charge.data.fingerprint === (out['mastercard'] as any).data.fingerprint);
