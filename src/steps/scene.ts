import { useEffect, useState } from 'react';
import type { Claims, Mandate, Outcome, Reason, SignedMandate } from '../../shared/types';
import { DEMO } from '../../shared/types';
import { api, type ApiResult } from '../lib/api';
import { hasPasskeySupport, registerCredential, signMandate, softwarePublicKey } from '../lib/passkey';

/** What the reset function answers for a scene. Pass tokens only, never a person key. */
export type ScenePerson = { passToken: string; passId: string; pseudonym: string; used: number; cap: number; ticketIds: string[]; claims: Claims; credential?: 'passkey' | 'software' };
export type ScalperSummary = { off?: number; on?: number; flagged?: number; at: string };
export type Scene = { scene: number; maria?: ScenePerson; friend?: ScenePerson; mariaBought?: number; scalper?: ScalperSummary | null; decisions: number };

/** Maria's demo document (made up, as the event rules ask) and her friend's first name. */
export const MARIA_DOC = { name: 'Maria Rossi', country: 'IT', docType: 'id', docNumber: 'CA12345AB', birthDate: '1994-03-12' } as const;
export const FRIEND_NAME = 'Luca';
export const PURCHASE = { merchant: DEMO.merchant, event: DEMO.event, qty: 1 } as const;
export const MARIA_PAYS = { cardToken: 'tok_mastercard', deviceId: 'dev_maria' } as const;

export const euros = (cents: number) => `€${Math.round(cents / 100)}`;

// One reset per scene in flight: React's double mount in development and a quick second visit share it.
const inflight = new Map<number, Promise<ApiResult<Scene>>>();

function resetScene(n: number): Promise<ApiResult<Scene>> {
  let p = inflight.get(n);
  if (!p) {
    p = api<Scene>('/api/reset', { method: 'POST', body: JSON.stringify({ scene: n }) });
    inflight.set(n, p);
    p.finally(() => inflight.delete(n)).catch(() => undefined);
  }
  return p;
}

export type SceneState = { phase: 'loading' } | { phase: 'ready'; scene: Scene; seed: boolean; replayed: boolean } | { phase: 'failed'; message: string };

/** Resets the store to the state this step starts from, once per visit. */
export function useScene(n: number): SceneState {
  const [state, setState] = useState<SceneState>({ phase: 'loading' });
  useEffect(() => {
    let live = true;
    resetScene(n).then(
      (r) => live && setState({ phase: 'ready', scene: r.data, seed: r.seed, replayed: r.replayed }),
      (e: unknown) => live && setState({ phase: 'failed', message: e instanceof Error ? e.message : String(e) }),
    );
    return () => { live = false; };
  }, [n]);
  return state;
}

export const post = <T,>(path: string, body: unknown) => api<T>(path, { method: 'POST', body: JSON.stringify(body) });

type SavedPasskey = { id: string; publicKey: string };
const SAVED_PASSKEY = 'cosign.demo-passkey';
const savedPasskey = (): SavedPasskey | null => {
  try { const v = JSON.parse(localStorage.getItem(SAVED_PASSKEY) ?? 'null'); return v && typeof v.id === 'string' && typeof v.publicKey === 'string' ? v : null; } catch { return null; }
};
const savePasskey = (c: SavedPasskey | null) => {
  try { if (c) localStorage.setItem(SAVED_PASSKEY, JSON.stringify({ id: c.id, publicKey: c.publicKey })); else localStorage.removeItem(SAVED_PASSKEY); } catch { /* storage refused */ }
};

export type CredentialUse = { kind: 'passkey' | 'software'; credentialId?: string };

/**
 * Puts a credential on Maria's Pass: a passkey where this browser has one (Touch ID on the demo laptop),
 * else a software key, which the screen marks Simulated (review focus 4). Every step builds a fresh Pass,
 * so the passkey registered once is brought back instead of making a new one on each visit.
 */
export async function ensureCredential(passToken: string, passId: string): Promise<CredentialUse> {
  if (await hasPasskeySupport()) {
    const saved = savedPasskey();
    if (saved) {
      try {
        await post('/api/pass', { action: 'attach-passkey', passToken, credential: saved });
        return { kind: 'passkey', credentialId: saved.id };
      } catch { savePasskey(null); }
    }
    try {
      const { data } = await post<{ options: Parameters<typeof registerCredential>[0] }>('/api/pass', { action: 'register-options', passToken });
      const response = await registerCredential(data.options, passId);
      const { data: done } = await post<{ pass: { credential?: SavedPasskey } }>('/api/pass', { action: 'register', passToken, response });
      if (done.pass.credential) savePasskey(done.pass.credential);
      return { kind: 'passkey', credentialId: done.pass.credential?.id ?? response.id };
    } catch {
      // A cancelled prompt or a host the passkey does not fit: the software key keeps the step running.
    }
  }
  return softwareCredentialFor(passToken, passId);
}

/** A software key on a Pass. The friend in step 6 always signs this way: his phone is not on stage. */
export async function softwareCredentialFor(passToken: string, passId: string): Promise<CredentialUse> {
  const publicKey = await softwarePublicKey(passId);
  await post('/api/pass', { action: 'register-software', passToken, publicKey });
  return { kind: 'software' };
}

/** Luca's acceptance of one ticket: this ticket, this event, at most face value, for ten minutes. Same shape the server checks. */
export function acceptMandate(ticketId: string, passId: string, priceCents: number): Mandate {
  return {
    mandateId: `accept_${ticketId}`, passId, merchant: DEMO.merchant, event: DEMO.event,
    maxQty: 1, maxPriceCents: priceCents, currency: 'eur', expiresAt: new Date(Date.now() + 600_000).toISOString(),
  };
}

/** Luca signs his acceptance with a software key on his Pass. */
export async function signAcceptance(passToken: string, passId: string, ticketId: string, priceCents: number): Promise<SignedMandate> {
  await softwareCredentialFor(passToken, passId);
  return signMandate(acceptMandate(ticketId, passId, priceCents), { software: true });
}

/** Maria's mandate for her agent: one ticket for the derby, up to €80, for one hour. */
export function derbyMandate(passId: string): Mandate {
  const id = crypto.getRandomValues(new Uint8Array(8)).reduce((s, b) => s + b.toString(16).padStart(2, '0'), '');
  return {
    mandateId: `mdt_${id}`, passId, merchant: DEMO.merchant, event: DEMO.event,
    maxQty: 1, maxPriceCents: 8000, currency: 'eur', expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  };
}

/** Registers the credential, signs the mandate and checks the signature on the server. */
export async function signForAgent(passToken: string, passId: string): Promise<{ signed: SignedMandate; valid: boolean; holding?: boolean }> {
  const use = await ensureCredential(passToken, passId);
  let signed: SignedMandate;
  try {
    signed = await signMandate(derbyMandate(passId), { software: use.kind === 'software', credentialId: use.credentialId });
  } catch (e) {
    // A saved passkey that is gone from this laptop: forget it, so the next try registers a new one.
    if (use.kind === 'passkey') savePasskey(null);
    throw e;
  }
  const { data } = await post<{ valid: boolean; holding?: boolean }>('/api/mandate', { ...signed, passToken });
  return { signed, valid: data.valid, holding: data.holding };
}

export const OUTCOME_WORDS: Record<Outcome, string> = { allowed: 'Allowed', ask: 'Approval requested', refused: 'Refused', step_up: 'Extra check needed' };
export const REASON_WORDS: Record<Reason, string> = {
  ok: 'Within the cap',
  bad_pass: 'Pass not valid',
  bad_signature: 'Signature not valid',
  expired: 'Mandate expired',
  outside_mandate: 'Outside the mandate',
  cap_full: 'Cap full',
  shared_card: 'Card used by many Passes',
  shared_device: 'Device used by many Passes',
  not_yet: 'Mandate not open yet',
  cancelled: 'Mandate cancelled',
};

/** Why a decision went the way it did, as the end of a sentence ("because the cap is full"). */
export const REASON_BECAUSE: Record<Reason, string> = {
  ok: 'it is within the cap',
  bad_pass: 'the Human Pass is not valid',
  bad_signature: 'the mandate signature is not valid',
  expired: 'the mandate has expired',
  outside_mandate: 'it is outside the mandate',
  cap_full: 'the cap is full',
  shared_card: 'the card is used by many Passes',
  shared_device: 'the device is used by many Passes',
  not_yet: 'the mandate is not open yet',
  cancelled: 'the mandate was cancelled',
};

/** Why a step's purchase did not go through, as one sentence. Never a raw code on screen. */
export const whyNot = (who: string, d: { outcome: Outcome; reason: Reason }) =>
  d.outcome === 'step_up' ? `${who} needs an extra check first because ${REASON_BECAUSE[d.reason]}.`
  : d.outcome === 'ask' ? `${who} needs Maria's approval because ${REASON_BECAUSE[d.reason]}.`
  : `${who} was refused because ${REASON_BECAUSE[d.reason]}.`;

/** A decision in words, for the rare answer a step did not expect. */
export const decisionText = (d: { outcome: Outcome; reason: Reason }) => `${OUTCOME_WORDS[d.outcome]} because ${REASON_BECAUSE[d.reason]}.`;

export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Maria's line to her agent in step 3 and the one in step 4, where the agent goes for a €120 seat. */
export const MARIA_PROMPT = 'One more ticket for the derby, up to €80';
export const UPGRADE_PROMPT = 'Get me the better seat for the derby, the €120 one';
