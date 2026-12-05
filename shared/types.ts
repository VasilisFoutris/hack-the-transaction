// The seams of Cosign. Built once by the skeleton; slices read them and do not change them.
export type Claims = { unique: true; over18: boolean; country: string };
export type Pass = {
  passId: string;
  personKey: string;
  claims: Claims;
  status: 'active' | 'revoked';
  issuedAt: string;
  credential?: { id: string; publicKey: string; kind: 'passkey' | 'software' };
};
export type Mandate = { mandateId: string; passId: string; merchant: string; event: string; maxQty: number; maxPriceCents: number; currency: 'eur'; expiresAt: string; notBefore?: string };
export type SignedMandate = { mandate: Mandate; assertion: string; kind: 'passkey' | 'software' };
export type Actor = 'person' | 'agent';
/** approves: a person buying what their agent asked for names that mandate, so the purchase uses the tickets it holds. */
export type PurchaseRequest = { passToken: string; merchant: string; event: string; qty: number; priceCents: number; actor: Actor; signed?: SignedMandate; approves?: string; cardToken: string; deviceId: string };
export type Outcome = 'allowed' | 'ask' | 'refused' | 'step_up';
export type Reason = 'ok' | 'bad_pass' | 'bad_signature' | 'expired' | 'outside_mandate' | 'cap_full' | 'shared_card' | 'shared_device' | 'not_yet' | 'cancelled';
export type Decision = { outcome: Outcome; reason: Reason; pseudonym: string; used: number; cap: number; paymentId?: string; ticketId?: string };
export type Ticket = { ticketId: string; event: string; holderPassId: string; faceCents: number };
export type AuditEvent = { at: string; pseudonym: string; merchant: string; event: string; actor: Actor; mandateId?: string; outcome: Outcome; reason: Reason; kind?: 'purchase' | 'transfer'; qty?: number; faceCents?: number; ticketIds?: string[] };
export type Answer<T> = T & { replayed: boolean; seed: boolean };

/** The demo event and the rules every slice shares. */
export const CAP_PER_EVENT = 2;
export const SHARED_THRESHOLD = 3; // one card or device on this many Passes or more asks for a step-up
export const DEMO = { merchant: 'inter-tickets', event: 'derby-2026-12-13', faceCents: 6000 } as const;
/** A second shop selling the same event: the cap holds across both. */
export const SECOND_SHOP = 'milan-store';
export const TEST_CARDS = { maria: 'tok_mastercard', friend: 'tok_amex', scalper: 'tok_visa' } as const;

/**
 * Sign in with Cosign: the shops that may ask for an ID token. Public clients with PKCE, no secret.
 * Redirect URIs are paths on the origin Cosign answers on (localhost in dev, the Netlify host on the site).
 */
export type OidcClient = { clientId: string; name: string; redirectPaths: readonly string[] };
export const OIDC_CLIENTS: Record<string, OidcClient> = {
  'inter-tickets': { clientId: 'inter-tickets', name: 'Inter Tickets', redirectPaths: ['/shop/inter-tickets/callback'] },
  'milan-store': { clientId: 'milan-store', name: 'Milan Store', redirectPaths: ['/shop/milan-store/callback'] },
};
