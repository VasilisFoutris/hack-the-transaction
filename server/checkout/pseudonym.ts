import { createHmac } from 'node:crypto';

/**
 * What a merchant sees of a person: HMAC-SHA256 of personKey|merchant|event with PSEUDONYM_SECRET,
 * first 16 hex characters, shown as ps_<hex>. It comes from the person key, never from the Pass,
 * so enrolling again gives the same pseudonym and the same cap (review focus 1).
 */
export function pseudonym(personKey: string, merchant: string, event: string, secret: string): string {
  if (!secret) throw new Error('PSEUDONYM_SECRET is not set');
  return `ps_${createHmac('sha256', secret).update(`${personKey}|${merchant}|${event}`).digest('hex').slice(0, 16)}`;
}

/**
 * The OpenID Connect subject a shop sees: HMAC-SHA256 of personKey|clientId with PSEUDONYM_SECRET,
 * first 16 hex characters, shown as ps_<hex>. Pairwise: the same person gets the same value at one
 * shop every time, a new Pass included, and a different value at every other shop.
 */
export function pairwiseSub(personKey: string, clientId: string, secret: string): string {
  if (!secret) throw new Error('PSEUDONYM_SECRET is not set');
  return `ps_${createHmac('sha256', secret).update(`${personKey}|${clientId}`).digest('hex').slice(0, 16)}`;
}
