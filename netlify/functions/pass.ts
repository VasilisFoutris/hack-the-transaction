import type { RegistrationResponseJSON } from '@simplewebauthn/server';
import type { Claims, Pass } from '../../shared/types';
import { relyingParty, registrationOptions, softwareCredential, takeChallenge, verifyRegistration, type Credential } from '../../server/checkout/signature';
import { obpEnvFrom, obpVerify } from '../../server/identity/obp';
import { issuePass, personKey, signPassToken, verifyPassToken } from '../../server/identity/pass';
import { getStore } from '../../server/store';

// The Human Pass: enrolment at the bank (OBP), then the credential that signs mandates.
// The person key never leaves the server: every Pass in an answer goes through publicPass.

const json = (body: unknown, status = 200) => Response.json(body, { status });
const bad = (message: string) => json({ error: message }, 400);

type PublicPass = Omit<Pass, 'personKey'>;
const publicPass = ({ personKey: _key, ...rest }: Pass): PublicPass => rest;

const text = (v: unknown, max = 80) => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null);

/** Whole years between the birth date and today. */
function ageOn(birthDate: string, today: Date): number {
  const [y, m, d] = birthDate.split('-').map(Number);
  let age = today.getUTCFullYear() - y;
  if (today.getUTCMonth() + 1 < m || (today.getUTCMonth() + 1 === m && today.getUTCDate() < d)) age -= 1;
  return age;
}

async function passFrom(token: unknown): Promise<Pass | null> {
  if (typeof token !== 'string' || !token) return null;
  try {
    return await verifyPassToken(token, process.env.PASS_TOKEN_SECRET ?? '', getStore());
  } catch {
    return null;
  }
}

async function saveCredential(pass: Pass, credential: Credential): Promise<PublicPass> {
  const next: Pass = { ...pass, credential };
  await getStore().set(`pass/${pass.passId}`, next);
  return publicPass(next);
}

async function enrol(body: Record<string, unknown>) {
  const name = text(body.name);
  const country = text(body.country, 3);
  const docType = text(body.docType, 30);
  const docNumber = text(body.docNumber, 40);
  const birthDate = text(body.birthDate, 10);
  if (!name || !country || !docType || !docNumber || !birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate))
    return bad('name, country, docType, docNumber and birthDate (YYYY-MM-DD) are required');

  const store = getStore();
  const key = personKey({ country, docType, docNumber }, process.env.PERSON_KEY_SECRET ?? '');
  const obp = await obpVerify({ name, country, docType, docNumber, birthDate }, { ...obpEnvFrom(), store, personKey: key });
  if (obp.status !== 'verified') return bad('the bank did not confirm an account for this person');

  const claims: Claims = { unique: true, over18: ageOn(birthDate, new Date()) >= 18, country: country.toUpperCase() };
  const pass = await issuePass(store, key, claims);
  const passToken = await signPassToken(pass, process.env.PASS_TOKEN_SECRET ?? '');
  return json({ pass: publicPass(pass), passToken, obp: { accountId: obp.accountId, bankId: obp.bankId, status: obp.status }, replayed: obp.replayed, seed: obp.seed });
}

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') return bad('a JSON body is required');
  const action = body.action ?? 'enrol';
  try {
    if (action === 'enrol') return await enrol(body);

    const pass = await passFrom(body.passToken);
    if (!pass) return bad('bad_pass');
    const rp = relyingParty(req);

    if (action === 'register-options') {
      const options = await registrationOptions(pass, rp.rpID, 'Cosign', getStore());
      return json({ options, replayed: false, seed: false });
    }
    if (action === 'register') {
      if (!body.response || typeof body.response !== 'object') return bad('response is required');
      const challenge = await takeChallenge(getStore(), pass.passId);
      if (!challenge) return bad('ask for register-options first');
      let credential: Credential;
      try {
        credential = await verifyRegistration(body.response as RegistrationResponseJSON, challenge, rp.rpID, rp.origin);
      } catch {
        return bad('the passkey did not verify');
      }
      return json({ pass: await saveCredential(pass, credential), replayed: false, seed: false });
    }
    if (action === 'register-software') {
      let credential: Credential;
      try {
        credential = softwareCredential(body.publicKey as string);
      } catch {
        return bad('publicKey must be a P-256 public JWK');
      }
      return json({ pass: await saveCredential(pass, credential), replayed: false, seed: false });
    }
    if (action === 'attach-passkey') {
      // The demo laptop registers Touch ID once. Each step builds a fresh Pass, so the browser brings back
      // the passkey's public key. It is public material: a mandate still needs a real Touch ID signature.
      const c = body.credential as { id?: unknown; publicKey?: unknown } | null;
      const b64url = (v: unknown) => typeof v === 'string' && v.length > 0 && v.length <= 2048 && /^[A-Za-z0-9_-]+$/.test(v);
      if (!c || !b64url(c.id) || !b64url(c.publicKey)) return bad('credential needs id and publicKey in base64url');
      return json({ pass: await saveCredential(pass, { id: c.id as string, publicKey: c.publicKey as string, kind: 'passkey' }), replayed: false, seed: false });
    }
    return bad('action must be enrol, register-options, register, register-software or attach-passkey');
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : String(error) }, 500);
  }
};

export const config = { path: '/api/pass' };
