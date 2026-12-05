import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import type { AuditEvent, Mandate, Pass, SignedMandate } from '../../shared/types';
import { DEMO } from '../../shared/types';
import { listAudit } from '../checkout/audit';
import { capKey, readUsed } from '../checkout/cap';
import { softwareSign } from '../checkout/challenge';
import { pairwiseSub } from '../checkout/pseudonym';
import { softwareCredential } from '../checkout/signature';
import { issuerOf, signingKey, subKey } from '../identity/oidc';
import { issuePass } from '../identity/pass';
import { memoryStore } from '../store';
import { authenticateClient, basicAuth, fairShareClientSecret } from './client';
import { approvalStatus, confirm, decideApproval, fairShareHeld, release, reserve, type FairShareDeps } from './fairshare';

const ORIGIN = 'http://localhost:5173';
const T0 = new Date('2026-12-05T10:00:00Z');
const SECRETS = { pass: 'pass-secret', pseudonym: 'ps-secret' };

function makeDeps(at = { t: T0.getTime() }): FairShareDeps & { at: { t: number } } {
  return { store: memoryStore(), secrets: SECRETS, now: () => new Date(at.t), origin: ORIGIN, rpID: 'localhost', at };
}

async function person(deps: FairShareDeps, key = 'pk_maria') {
  const pass = await issuePass(deps.store, key, { unique: true, over18: true, country: 'IT' }, deps.now);
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const withKey: Pass = { ...pass, credential: softwareCredential(await crypto.subtle.exportKey('jwk', pair.publicKey)) };
  await deps.store.set(`pass/${pass.passId}`, withKey);
  return { pass: withKey, privateKey: pair.privateKey };
}

/** An ID token as the OIDC provider signs it, and the sub to Pass link authorize keeps. */
async function idToken(deps: FairShareDeps, who: { pass: Pass }, aud = 'inter-tickets', iat = Math.floor(deps.now().getTime() / 1000)) {
  const key = await signingKey(deps);
  const sub = pairwiseSub(who.pass.personKey, aud, SECRETS.pseudonym);
  await deps.store.set(subKey(aud, sub), who.pass.passId);
  return new SignJWT({ human_verified: true }).setProtectedHeader({ alg: 'ES256', kid: key.kid }).setIssuer(issuerOf(ORIGIN))
    .setAudience(aud).setSubject(sub).setIssuedAt(iat).setExpirationTime(iat + 600).sign(key.privateKey);
}

async function signedMandate(who: { pass: Pass; privateKey: CryptoKey }, over: Partial<Mandate> = {}): Promise<SignedMandate> {
  const mandate: Mandate = {
    mandateId: 'm_1', passId: who.pass.passId, merchant: 'inter-tickets', event: DEMO.event, maxQty: 1, maxPriceCents: 6000,
    currency: 'eur', expiresAt: '2026-12-05T12:00:00Z', ...over,
  };
  return { mandate, assertion: await softwareSign(who.privateKey, mandate), kind: 'software' };
}

const buy = (proof: object, qty = 1, faceCents = 6000) => ({ event: DEMO.event, qty, faceCents, proof });

describe('client auth (AC10.1)', () => {
  it('accepts the derived secret and refuses a wrong, missing or unknown one', () => {
    const secret = fairShareClientSecret('inter-tickets', 'server');
    expect(authenticateClient(basicAuth('inter-tickets', secret), 'server')).toBe('inter-tickets');
    expect(authenticateClient(basicAuth('milan-store', secret), 'server')).toBeNull();
    expect(authenticateClient(basicAuth('inter-tickets', `${secret}x`), 'server')).toBeNull();
    expect(authenticateClient(basicAuth('nobody', fairShareClientSecret('nobody', 'server')), 'server')).toBeNull();
    expect(authenticateClient(null, 'server')).toBeNull();
    expect(authenticateClient(basicAuth('inter-tickets', secret), '')).toBeNull();
  });
});

describe('proof (AC10.3, AC10.4)', () => {
  it('refuses a missing proof, a token for another shop, an old token and a forged one with bad_proof', async () => {
    const deps = makeDeps();
    const maria = await person(deps);
    expect(await reserve('inter-tickets', buy({}), deps)).toEqual({ outcome: 'refused', reason: 'bad_proof' });
    expect(await reserve('inter-tickets', buy({ idToken: await idToken(deps, maria, 'milan-store') }), deps)).toEqual({ outcome: 'refused', reason: 'bad_proof' });
    const old = await idToken(deps, maria, 'inter-tickets', Math.floor(T0.getTime() / 1000) - 11 * 60);
    expect(await reserve('inter-tickets', buy({ idToken: old }), deps)).toEqual({ outcome: 'refused', reason: 'bad_proof' });
    const other = { ...deps, secrets: { ...SECRETS, pass: 'another-secret' } };
    expect(await reserve('inter-tickets', buy({ idToken: await idToken(other, maria) }), deps)).toEqual({ outcome: 'refused', reason: 'bad_proof' });
  });

  it('refuses a shop the organiser did not list (AC10.2)', async () => {
    const deps = makeDeps();
    const maria = await person(deps);
    const answer = await reserve('inter-tickets', { ...buy({ idToken: await idToken(deps, maria) }), event: 'other-event' }, deps);
    expect(answer).toEqual({ outcome: 'refused', reason: 'not_authorised_seller' });
  });
});

describe('hold, confirm, release (AC10.7 to 10.9, AC10.12)', () => {
  it('holds, confirms once with one audit event and answers the same the second time', async () => {
    const deps = makeDeps();
    const maria = await person(deps);
    const held = await reserve('inter-tickets', buy({ idToken: await idToken(deps, maria) }, 2), deps);
    expect(held).toMatchObject({ outcome: 'allowed', status: 'held' });
    if (held.outcome !== 'allowed') throw new Error('not allowed');
    // Never the count, the cap or a name.
    expect(Object.keys(held).sort()).toEqual(['expiresAt', 'outcome', 'reservationId', 'status']);
    // The cap (2) is full while the hold lives, at the other shop too.
    expect(await reserve('milan-store', buy({ idToken: await idToken(deps, maria, 'milan-store') }), deps)).toEqual({ outcome: 'refused', reason: 'cap_full' });

    const first = await confirm('inter-tickets', { reservationId: held.reservationId, ticketIds: ['t1', 't2'] }, deps);
    const second = await confirm('inter-tickets', { reservationId: held.reservationId }, deps);
    expect(first).toMatchObject({ outcome: 'allowed', status: 'confirmed' });
    expect(second).toEqual(first);
    const key = capKey(maria.pass.personKey, DEMO.event, SECRETS.pseudonym);
    expect(await readUsed(deps.store, key)).toBe(2);
    const audit = await listAudit(deps.store);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ merchant: 'inter-tickets', kind: 'purchase', qty: 2, faceCents: 6000, ticketIds: ['t1', 't2'] } satisfies Partial<AuditEvent>);
    expect(await release('inter-tickets', { reservationId: held.reservationId }, deps)).toMatchObject({ status: 'confirmed' });
  });

  it('gives the tickets back on release and after 10 minutes', async () => {
    const deps = makeDeps();
    const maria = await person(deps);
    const a = await reserve('inter-tickets', buy({ idToken: await idToken(deps, maria) }, 2), deps);
    if (a.outcome !== 'allowed') throw new Error('not allowed');
    expect(await release('inter-tickets', { reservationId: a.reservationId }, deps)).toMatchObject({ status: 'released' });
    expect(await confirm('inter-tickets', { reservationId: a.reservationId }, deps)).toEqual({ outcome: 'refused', reason: 'cancelled' });

    const b = await reserve('inter-tickets', buy({ idToken: await idToken(deps, maria) }, 2), deps);
    if (b.outcome !== 'allowed') throw new Error('not allowed');
    deps.at.t += 10 * 60_000 + 1;
    expect(await confirm('inter-tickets', { reservationId: b.reservationId }, deps)).toEqual({ outcome: 'refused', reason: 'expired' });
    expect(await reserve('inter-tickets', buy({ idToken: await idToken(deps, maria) }, 2), deps)).toMatchObject({ outcome: 'allowed' });
  });

  it('lets a shop confirm or release only its own holds (AC10.10)', async () => {
    const deps = makeDeps();
    const maria = await person(deps);
    const a = await reserve('inter-tickets', buy({ idToken: await idToken(deps, maria) }), deps);
    if (a.outcome !== 'allowed') throw new Error('not allowed');
    await expect(confirm('milan-store', { reservationId: a.reservationId }, deps)).rejects.toMatchObject({ status: 404 });
    await expect(release('milan-store', { reservationId: a.reservationId }, deps)).rejects.toMatchObject({ status: 404 });
  });
});

describe('two shops at once (AC10.11)', () => {
  it('allows one and refuses the other with cap_full when only one fits', async () => {
    const deps = makeDeps();
    const maria = await person(deps);
    const [a, b] = await Promise.all([
      reserve('inter-tickets', buy({ idToken: await idToken(deps, maria, 'inter-tickets') }, 2), deps),
      reserve('milan-store', buy({ idToken: await idToken(deps, maria, 'milan-store') }, 2), deps),
    ]);
    const outcomes = [a, b].map((x) => (x.outcome === 'refused' ? x.reason : x.outcome)).sort();
    expect(outcomes).toEqual(['allowed', 'cap_full']);
  });
});

describe('mandate proof and ask (AC10.15 to 10.17)', () => {
  it('holds inside the mandate, refuses a mandate for another shop and outside its window', async () => {
    const deps = makeDeps();
    const maria = await person(deps);
    expect(await reserve('inter-tickets', buy({ mandate: await signedMandate(maria) }), deps)).toMatchObject({ outcome: 'allowed' });
    expect(await reserve('milan-store', buy({ mandate: await signedMandate(maria) }), deps)).toEqual({ outcome: 'refused', reason: 'bad_proof' });
    const later = await signedMandate(maria, { mandateId: 'm_2', notBefore: '2026-12-05T11:00:00Z' });
    expect(await reserve('inter-tickets', buy({ mandate: later }), deps)).toEqual({ outcome: 'refused', reason: 'not_yet' });
    const gone = await signedMandate(maria, { mandateId: 'm_3', expiresAt: '2026-12-05T09:00:00Z' });
    expect(await reserve('inter-tickets', buy({ mandate: gone }), deps)).toEqual({ outcome: 'refused', reason: 'expired' });
    const forged = { ...(await signedMandate(maria)), mandate: { ...(await signedMandate(maria)).mandate, maxQty: 2 } };
    expect(await reserve('inter-tickets', buy({ mandate: forged }), deps)).toEqual({ outcome: 'refused', reason: 'bad_proof' });
  });

  it('asks outside the mandate, and an approved approval gives a reservationId', async () => {
    const deps = makeDeps();
    const maria = await person(deps);
    const ask = await reserve('inter-tickets', buy({ mandate: await signedMandate(maria) }, 1, 12000), deps);
    expect(ask).toMatchObject({ outcome: 'ask' });
    if (ask.outcome !== 'ask') throw new Error('no ask');
    expect(ask.approvalUrl.startsWith(`${ORIGIN}/approval?approvalId=`)).toBe(true);
    expect(await approvalStatus('inter-tickets', ask.approvalId, deps)).toEqual({ approvalId: ask.approvalId, status: 'pending' });
    await expect(approvalStatus('milan-store', ask.approvalId, deps)).rejects.toMatchObject({ status: 404 });

    const wrong = await signedMandate(maria, { mandateId: `approve_${ask.approvalId}`, maxPriceCents: 6000 });
    expect(await decideApproval(ask.approvalId, maria.pass, { approve: true, signed: wrong }, deps)).toEqual({ outcome: 'refused', reason: 'bad_proof' });
    const right = await signedMandate(maria, { mandateId: `approve_${ask.approvalId}`, maxPriceCents: 12000 });
    const approved = await decideApproval(ask.approvalId, maria.pass, { approve: true, signed: right }, deps);
    expect(approved).toMatchObject({ status: 'approved' });
    const status = await approvalStatus('inter-tickets', ask.approvalId, deps);
    if (status.status !== 'approved') throw new Error('not approved');
    expect(await confirm('inter-tickets', { reservationId: status.reservationId }, deps)).toMatchObject({ status: 'confirmed' });
  });

  it('a declined or expired approval holds nothing', async () => {
    const deps = makeDeps();
    const maria = await person(deps);
    const a = await reserve('inter-tickets', buy({ mandate: await signedMandate(maria) }, 2), deps);
    const b = await reserve('inter-tickets', buy({ mandate: await signedMandate(maria) }, 2), deps);
    if (a.outcome !== 'ask' || b.outcome !== 'ask') throw new Error('no ask');
    expect(await decideApproval(a.approvalId, maria.pass, { approve: false }, deps)).toEqual({ approvalId: a.approvalId, status: 'declined' });
    expect(await approvalStatus('inter-tickets', a.approvalId, deps)).toMatchObject({ status: 'declined' });
    deps.at.t += 10 * 60_000 + 1;
    expect(await approvalStatus('inter-tickets', b.approvalId, deps)).toMatchObject({ status: 'expired' });
    expect(await readUsed(deps.store, capKey(maria.pass.personKey, DEMO.event, SECRETS.pseudonym))).toBe(0);
  });
});

describe('the person checkout sees shop API holds', () => {
  it('counts held tickets until they are confirmed, released or expired', async () => {
    const deps = makeDeps();
    const maria = await person(deps);
    const ck = capKey(maria.pass.personKey, DEMO.event, SECRETS.pseudonym);
    const r = await reserve('inter-tickets', buy({ idToken: await idToken(deps, maria) }, 2), deps);
    expect(r.outcome).toBe('allowed');
    expect(await fairShareHeld(deps.store, ck, deps.now())).toBe(2);
    if (r.outcome === 'allowed') await release('inter-tickets', { reservationId: r.reservationId }, deps);
    expect(await fairShareHeld(deps.store, ck, deps.now())).toBe(0);
  });
});
