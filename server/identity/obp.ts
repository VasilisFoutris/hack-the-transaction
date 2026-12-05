import { keyOf, withFallback } from '../fallback';
import type { Store } from '../store';

/**
 * The Open Bank Project side of enrolment: the person logs in to their bank and the bank shows
 * that they hold an account there. A sandbox user needs no role for this: it opens its own account
 * at an existing bank the first time and finds it after that. Endpoints are in docs/hack/obp-notes.md.
 */

/** The STABLE version on the sandbox on 5 December 2026. v6.0.0 is DRAFT. */
export const OBP_VERSION = 'v5.1.0';
export const DEFAULT_BASE_URL = 'https://apisandbox.openbankproject.com';
/** A bank that exists on the sandbox. Any bank works: a user opens its own account without a role. */
export const DEFAULT_BANK_ID = 'test-bank';

/** The recording names, in call order. Each recording is demo/recordings/<name>.<obpKey>.json. */
export const OBP_CALLS = ['obp-login', 'obp-account', 'obp-account-check'] as const;

export type ObpInput = {
  name: string;
  country: string;
  docType: string;
  docNumber: string;
  /** YYYY-MM-DD */
  birthDate: string;
};

export type ObpEnv = {
  baseUrl: string;
  consumerKey: string;
  username: string;
  password: string;
  bankId?: string;
  fetch?: typeof fetch;
  /** With personKey: a document already seen skips OBP and answers the stored result. */
  store?: Store;
  personKey?: string;
  /** Recordings folder, default demo/recordings. */
  dir?: string;
  /** Per call. Default 5000, so a hung sandbox still answers inside a function's time limit. */
  timeoutMs?: number;
  now?: () => Date;
};

export type ObpResult = {
  /** The person's account at the bank, opened by Cosign's first enrolment and found after that. */
  accountId: string;
  bankId: string;
  status: 'verified' | 'not_verified';
  /** At least one call answered from a recording. */
  replayed: boolean;
  /** At least one of those recordings was written by hand. */
  seed: boolean;
  /** Answered from the store: this document was verified before and OBP was not called. */
  cached: boolean;
};

/** Reads the OBP settings from the environment. Values are never logged. */
export function obpEnvFrom(e: Record<string, string | undefined> = process.env): ObpEnv {
  return {
    baseUrl: e.OBP_BASE_URL || DEFAULT_BASE_URL,
    consumerKey: e.OBP_CONSUMER_KEY ?? '',
    username: e.OBP_USERNAME ?? '',
    password: e.OBP_PASSWORD ?? '',
    bankId: e.OBP_BANK_ID || DEFAULT_BANK_ID,
  };
}

const norm = (s: string) => s.trim().toUpperCase();

/**
 * The recording key of a document: keyOf over country, type and number, normalised like
 * personKey (upper case, spaces and dashes removed). It needs no secret, so the same seed file is
 * found on every machine and on the site. Maria's document gives 8715aba5.
 */
export function obpKey(input: { country: string; docType: string; docNumber: string }): string {
  return keyOf({ country: norm(input.country), docType: norm(input.docType), docNumber: norm(input.docNumber).replace(/[\s-]+/g, '') });
}

function baseOf(url: string): string {
  return url.trim().replace(/\/+$/, '').replace(/\/obp\/v\d+(\.\d+)*$/, '');
}

type Json = Record<string, unknown>;

/** One HTTP call to OBP. A non 2xx answer throws with OBP's own message, never with a header. */
async function call(fetchFn: typeof fetch, what: string, url: string, method: string, auth: string, body?: unknown): Promise<Json> {
  const res = await fetchFn(url, {
    method,
    headers: { 'Content-Type': 'application/json', DirectLogin: auth },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: Json = {};
  try { json = text ? (JSON.parse(text) as Json) : {}; } catch { /* not JSON, keep the status */ }
  if (!res.ok) {
    const message = typeof json.message === 'string' ? json.message : text.slice(0, 200);
    throw new Error(`OBP ${what} answered ${res.status}: ${message}`);
  }
  return json;
}

const str = (v: unknown, what: string): string => {
  if (typeof v !== 'string' || !v) throw new Error(`OBP answer has no ${what}`);
  return v;
};

/** The label of the person's account: one per document, so a second enrolment finds the first. */
export const accountLabel = (key: string) => `Cosign ${key}`;

/**
 * Verifies a person at the bank: DirectLogin, then find or open the person's own account at the
 * bank, then read that account back as the logged in user. Each call runs through
 * withFallback('obp-<call>', ..., { key: obpKey(input) }). Once one call answers from a recording,
 * the calls after it answer from theirs without calling OBP, so an account id from a recording
 * never meets a live check. With no recording to fall back on, the first error is thrown.
 */
export async function obpVerify(input: ObpInput, env: ObpEnv): Promise<ObpResult> {
  const cacheKey = env.store && env.personKey ? `obp-account/${env.personKey}` : null;
  if (cacheKey) {
    const seen = await env.store!.get<Omit<ObpResult, 'cached'>>(cacheKey);
    if (seen) return { ...seen, cached: true };
  }

  const fetchFn = env.fetch ?? fetch;
  const base = baseOf(env.baseUrl || DEFAULT_BASE_URL);
  const bankId = env.bankId || DEFAULT_BANK_ID;
  const bank = encodeURIComponent(bankId);
  const key = obpKey(input);
  const label = accountLabel(key);
  const opts = { key, dir: env.dir, timeoutMs: env.timeoutMs ?? 5000 };
  const v = `${base}/obp/${OBP_VERSION}`;

  let replayed = false;
  let seed = false;
  let firstError: unknown = null;
  async function step<T>(name: (typeof OBP_CALLS)[number], run: () => Promise<T>): Promise<T> {
    const out = await withFallback<T>(name, async () => {
      if (firstError) throw firstError;
      try { return await run(); } catch (error) { firstError = error; throw error; }
    }, opts);
    if (out.replayed) { replayed = true; firstError ??= new Error(`OBP ${name} did not answer`); }
    if (out.seed) seed = true;
    return out.data;
  }

  // The token stays in this closure: the login recording says only that the login worked.
  let token = '';
  await step('obp-login', async () => {
    if (!env.consumerKey || !env.username || !env.password) throw new Error('OBP credentials are not set');
    const auth = `username="${env.username}", password="${env.password}", consumer_key="${env.consumerKey}"`;
    const res = await call(fetchFn, 'login', `${base}/my/logins/direct`, 'POST', auth);
    token = str(res.token, 'token');
    return { loggedIn: true };
  });
  const bearer = () => `token="${token}"`;

  // Only the account id, bank and label are kept: the user's own id never reaches a recording.
  const account = await step('obp-account', async () => {
    const mine = await call(fetchFn, 'list my accounts', `${v}/my/accounts`, 'GET', bearer());
    const list = Array.isArray(mine.accounts) ? (mine.accounts as Json[]) : [];
    const found = list.find((a) => a.bank_id === bankId && a.label === label);
    if (found) return { account_id: str(found.id, 'account id'), bank_id: bankId, label, opened: false };
    const me = await call(fetchFn, 'current user', `${v}/users/current`, 'GET', bearer());
    const made = await call(fetchFn, 'open account', `${v}/banks/${bank}/accounts`, 'POST', bearer(), {
      user_id: str(me.user_id, 'user_id'),
      label,
      product_code: '1',
      balance: { currency: 'EUR', amount: '0' },
      branch_id: '',
      account_routings: [],
    });
    return { account_id: str(made.account_id, 'account_id'), bank_id: bankId, label, opened: true };
  });
  const accountId = str(account.account_id, 'account_id');

  const check = await step('obp-account-check', async () => {
    const got = await call(fetchFn, 'read account', `${v}/my/banks/${bank}/accounts/${encodeURIComponent(accountId)}/account`, 'GET', bearer());
    return { id: got.id, bank_id: got.bank_id, label: got.label };
  });

  const status = check.id === accountId && check.bank_id === bankId ? 'verified' as const : 'not_verified' as const;
  const result = { accountId, bankId, status, replayed, seed };
  if (cacheKey) await env.store!.set(cacheKey, result);
  return { ...result, cached: false };
}
