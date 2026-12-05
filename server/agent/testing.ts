// Shared by the agent tests only. Nothing in the app imports this file.
import { vi } from 'vitest';
import type { Mandate, Pass, SignedMandate } from '../../shared/types';
import { DEMO } from '../../shared/types';
import { softwareSign } from '../checkout/challenge';
import { softwareCredential } from '../checkout/signature';
import { issuePass, personKey, signPassToken } from '../identity/pass';
import type { Store } from '../store';

export const secrets = { pass: 'pass-token-secret', pseudonym: 'pseudonym-secret' };

/** A fake Stripe: every token has the fingerprint fp_<token>, every charge succeeds. */
export function fakeStripe() {
  let n = 0;
  const methods = { create: vi.fn(async (p: Record<string, unknown>) => ({ id: `pm_${++n}`, card: { fingerprint: `fp_${(p.card as { token: string }).token}` } })) };
  const intents = {
    create: vi.fn(async (p: Record<string, unknown>) => ({ id: `pi_${++n}`, status: 'succeeded', amount: p.amount as number, currency: p.currency as string })),
    retrieve: vi.fn(),
  };
  return { methods, intents, makeClient: () => ({ paymentIntents: intents, paymentMethods: methods }) };
}

/** Maria with a software key on her Pass and a mandate she signed with it: one ticket, up to €80. */
export async function mariaWithMandate(store: Store, over: Partial<Mandate> = {}, passSecret = secrets.pass) {
  const key = personKey({ country: 'IT', docType: 'id', docNumber: 'CA12345AB' }, 'person-key-secret');
  const issued = await issuePass(store, key, { unique: true, over18: true, country: 'IT' });
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const pass: Pass = { ...issued, credential: softwareCredential(await crypto.subtle.exportKey('jwk', pair.publicKey)) };
  await store.set(`pass/${pass.passId}`, pass);
  const mandate: Mandate = {
    mandateId: 'm_agent', passId: pass.passId, merchant: DEMO.merchant, event: DEMO.event, maxQty: 1, maxPriceCents: 8000,
    currency: 'eur', expiresAt: '2026-12-05T18:00:00.000Z', ...over,
  };
  const signed: SignedMandate = { mandate, assertion: await softwareSign(pair.privateKey, mandate), kind: 'software' };
  return { pass, token: await signPassToken(pass, passSecret), signed };
}
