import { createHmac, randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import type { Claims, Pass } from '../../shared/types';
import type { Store } from '../store';

const norm = (s: string) => s.trim().toUpperCase();

/**
 * One person, one key: HMAC-SHA256 over country|docType|docNumber, upper case, spaces and dashes
 * removed from the number, hex output. "ca 12345 ab" and "CA-12345-AB" give the same key.
 */
export function personKey(input: { country: string; docType: string; docNumber: string }, secret: string): string {
  if (!secret) throw new Error('PERSON_KEY_SECRET is not set');
  const doc = norm(input.docNumber).replace(/[\s-]+/g, '');
  return createHmac('sha256', secret).update(`${norm(input.country)}|${norm(input.docType)}|${doc}`).digest('hex');
}

/** Issues a new Pass for a person. Their previous Pass, if any, is revoked: one active Pass per person. */
export async function issuePass(store: Store, key: string, claims: Claims, now: () => Date = () => new Date()): Promise<Pass> {
  const previousId = await store.get<string>(`person/${key}`);
  if (previousId) {
    const previous = await store.get<Pass>(`pass/${previousId}`);
    if (previous && previous.status === 'active') await store.set(`pass/${previousId}`, { ...previous, status: 'revoked' });
  }
  const pass: Pass = { passId: `pass_${randomBytes(8).toString('hex')}`, personKey: key, claims, status: 'active', issuedAt: now().toISOString() };
  await store.set(`pass/${pass.passId}`, pass);
  await store.set(`person/${key}`, pass.passId);
  return pass;
}

const keyBytes = (secret: string) => {
  if (!secret) throw new Error('PASS_TOKEN_SECRET is not set');
  return new TextEncoder().encode(secret);
};

/** A 2 hour HS256 token that carries the passId only, never the person key. */
export async function signPassToken(pass: Pass, secret: string): Promise<string> {
  return new SignJWT({ passId: pass.passId }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('2h').sign(keyBytes(secret));
}

/** The active Pass behind a token. Throws `bad_pass` for a bad signature, an expired token, an unknown or revoked Pass. */
export async function verifyPassToken(token: string, secret: string, store: Store): Promise<Pass> {
  let passId: unknown;
  try {
    ({ payload: { passId } } = await jwtVerify(token, keyBytes(secret), { algorithms: ['HS256'] }));
  } catch {
    throw new Error('bad_pass');
  }
  if (typeof passId !== 'string') throw new Error('bad_pass');
  const pass = await store.get<Pass>(`pass/${passId}`);
  if (!pass || pass.status !== 'active') throw new Error('bad_pass');
  return pass;
}
