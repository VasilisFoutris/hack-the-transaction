// The login mandate of "Sign in with Cosign", shared by the consent page and the authorize endpoint.
// Plain JS only: no node: imports, so Vite can bundle this file for the page.
import type { Mandate } from '../../shared/types';

export const LOGIN_EVENT = 'sign-in';

/** What the person signs to sign in at a shop: no tickets, no money, five minutes. Same shape as a purchase mandate. */
export function loginMandate(passId: string, clientId: string, nonce: string, now: Date): Mandate {
  return {
    mandateId: `login_${nonce}`, passId, merchant: clientId, event: LOGIN_EVENT,
    maxQty: 0, maxPriceCents: 0, currency: 'eur', expiresAt: new Date(now.getTime() + 5 * 60_000).toISOString(),
  };
}
