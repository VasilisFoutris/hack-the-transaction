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

/** Billing (issue #2): the organiser pays a fee per ticket sold through an allowed Cosign check. Fans and shops pay nothing. */
export type FeeTerms = { fixedCents: number; pct: number };
export type SavedCard = { brand: string; last4: string };
export type Organiser = { organiserId: string; name: string; terms: FeeTerms; stripeCustomerId?: string; paymentMethodId?: string; card?: SavedCard; registeredAt?: string };
export type EventRecord = { eventId: string; organiserId: string; faceCents: number; endsAt: string; cap: number; shops: readonly string[] };
export type BillLine = { faceCents: number; tickets: number; feeCents: number };
/** Counts and amounts only: no pseudonyms, no Passes, no ticket holders. */
export type Bill = {
  event: string;
  organiserId: string;
  organiserName: string;
  tickets: number;
  /** One line per face value: the fee per ticket follows from it. */
  lines: BillLine[];
  /** The fee per ticket when every ticket had the same face value, otherwise null. */
  feePerTicketCents: number | null;
  totalCents: number;
  /** Refused decisions in the audit log for this event. Never billed. */
  blocked: number;
  period: { from: string; to: string };
  status: 'charged' | 'not_charged_yet' | 'nothing_due';
  paymentId?: string;
  card?: SavedCard;
  replayed: boolean;
  closedAt: string;
};

/**
 * The demo organiser: a made up company, not a real club, that owns the derby. Both demo shops sell
 * its tickets and it alone is billed for them, whichever shop sold them.
 */
export const DEMO_ORGANISER = { organiserId: 'org_derby_events', name: 'Derby Events Milano', terms: { fixedCents: 30, pct: 1 } } as const satisfies Organiser;
export const DEMO_EVENT_RECORD: EventRecord = {
  eventId: DEMO.event,
  organiserId: DEMO_ORGANISER.organiserId,
  faceCents: DEMO.faceCents,
  endsAt: '2026-12-13T22:00:00.000Z',
  cap: CAP_PER_EVENT,
  shops: [DEMO.merchant, SECOND_SHOP],
};
