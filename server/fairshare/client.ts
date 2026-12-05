import { createHmac, timingSafeEqual } from 'node:crypto';
import { OIDC_CLIENTS } from '../../shared/types';

/**
 * Fair-share API client auth (issue #3, AC10.1). Each shop has a client id (its OIDC client id) and a
 * client secret. The secret is not stored anywhere: it is HMAC-SHA256 of fair-share-client|<clientId>
 * with PASS_TOKEN_SECRET, so no new environment variable is needed and a demo shop's server code can
 * compute its own with fairShareClientSecret. Never return or log a secret.
 */
export function fairShareClientSecret(clientId: string, serverSecret: string): string {
  if (!serverSecret) throw new Error('PASS_TOKEN_SECRET is not set');
  return createHmac('sha256', serverSecret).update(`fair-share-client|${clientId}`).digest('base64url');
}

/** The Basic authorization header a shop sends: client_secret_basic, as in OAuth. */
export function basicAuth(clientId: string, secret: string): string {
  return `Basic ${Buffer.from(`${clientId}:${secret}`).toString('base64')}`;
}

/** The calling shop's client id when the Basic header carries a known id and its right secret, else null. */
export function authenticateClient(authorization: string | null, serverSecret: string): string | null {
  if (!authorization || !serverSecret) return null;
  const m = /^Basic\s+(.+)$/i.exec(authorization.trim());
  if (!m) return null;
  const decoded = Buffer.from(m[1], 'base64').toString('utf8');
  const colon = decoded.indexOf(':');
  if (colon < 1) return null;
  const clientId = decoded.slice(0, colon);
  const given = Buffer.from(decoded.slice(colon + 1));
  if (!Object.hasOwn(OIDC_CLIENTS, clientId)) return null;
  const expected = Buffer.from(fairShareClientSecret(clientId, serverSecret));
  return given.length === expected.length && timingSafeEqual(given, expected) ? clientId : null;
}
