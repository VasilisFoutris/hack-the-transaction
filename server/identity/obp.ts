import { keyOf, withFallback } from '../fallback';
import type { Store } from '../store';

/**
 * The Open Bank Project side of enrolment: the bank creates Maria as a customer and records a KYC
 * document, a KYC check and a KYC status for her. Endpoints, bodies and roles are in
 * docs/hack/obp-notes.md.
 */

/** The STABLE version on the sandbox on 5 December 2026. v6.0.0 is DRAFT. */
export const OBP_VERSION = 'v5.1.0';
export const DEFAULT_BASE_URL = 'https://apisandbox.openbankproject.com';
/** A bank that exists on the sandbox. Set OBP_BANK_ID to the bank where the user holds the roles. */
export const DEFAULT_BANK_ID = 'test-bank';

/** The recording names, in call order. Each recording is demo/recordings/<name>.<obpKey>.json. */
export const OBP_CALLS = ['obp-login', 'obp-customer', 'obp-kyc-document', 'obp-kyc-check', 'obp-kyc-status'] as const;

export type ObpInput = {
  name: string;
  country: string;
  docType: string;
  docNumber: string;
  /** YYYY-MM-DD */
  birthDate: string;
  /** The demo form does not ask for these. Defaults: 2020-01-01 and 2030-01-01. */
  issueDate?: string;
  expiryDate?: string;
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
  customerId: string;
  kycStatus: 'verified' | 'not_verified';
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

/** OBP keeps KYC document types as free text; ours are short codes. */
const DOC_TYPES: Record<string, string> = { ID: 'identity_card', PASSPORT: 'passport', DRIVING_LICENCE: 'driving_licence' };

/** A placeholder: createCustomer requires a mobile number and Cosign never asks for one. */
const NO_PHONE = '+39 000 0000000';

/** OBP v5.x reads dates as yyyy-MM-ddTHH:mm:ssZ, without milliseconds. */
const obpDate = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');
const dayToObp = (day: string) => `${day.trim().slice(0, 10)}T00:00:00Z`;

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

/**
 * Verifies a person at the bank: DirectLogin, create customer, add KYC document, KYC check and
 * KYC status, each through withFallback('obp-<call>', ..., { key: obpKey(input) }). Once one call
 * answers from a recording, the calls after it answer from theirs without calling OBP, so a
 * customer id from a recording never meets a live KYC call. With no recording to fall back on, the
 * first error is thrown.
 */
export async function obpVerify(input: ObpInput, env: ObpEnv): Promise<ObpResult> {
  const cacheKey = env.store && env.personKey ? `obp/${env.personKey}` : null;
  if (cacheKey) {
    const seen = await env.store!.get<Omit<ObpResult, 'cached'>>(cacheKey);
    if (seen) return { ...seen, cached: true };
  }

  const fetchFn = env.fetch ?? fetch;
  const now = env.now ?? (() => new Date());
  const base = baseOf(env.baseUrl || DEFAULT_BASE_URL);
  const bank = encodeURIComponent(env.bankId || DEFAULT_BANK_ID);
  const key = obpKey(input);
  const opts = { key, dir: env.dir, timeoutMs: env.timeoutMs ?? 5000 };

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
  const customers = `${base}/obp/${OBP_VERSION}/banks/${bank}/customers`;

  const customer = await step('obp-customer', () =>
    call(fetchFn, 'create customer', customers, 'POST', bearer(), {
      legal_name: input.name.trim(),
      mobile_phone_number: NO_PHONE,
      date_of_birth: dayToObp(input.birthDate),
      kyc_status: false,
    }),
  );
  const customerId = str(customer.customer_id, 'customer_id');
  const customerNumber = str(customer.customer_number, 'customer_number');
  const at = `${customers}/${encodeURIComponent(customerId)}`;

  await step('obp-kyc-document', () =>
    call(fetchFn, 'add KYC document', `${at}/kyc_documents/cosign-doc-${key}`, 'PUT', bearer(), {
      customer_number: customerNumber,
      type: DOC_TYPES[norm(input.docType)] ?? input.docType.trim().toLowerCase(),
      number: norm(input.docNumber).replace(/[\s-]+/g, ''),
      issue_date: dayToObp(input.issueDate ?? '2020-01-01'),
      issue_place: norm(input.country),
      expiry_date: dayToObp(input.expiryDate ?? '2030-01-01'),
    }),
  );

  await step('obp-kyc-check', () =>
    call(fetchFn, 'add KYC check', `${at}/kyc_check/cosign-check-${key}`, 'PUT', bearer(), {
      customer_number: customerNumber,
      date: obpDate(now()),
      how: 'ONLINE_DOCUMENT_CHECK',
      staff_user_id: 'cosign',
      staff_name: 'Cosign issuer',
      satisfied: true,
      comments: 'Identity document checked at enrolment for a Cosign Human Pass',
    }),
  );

  const status = await step('obp-kyc-status', () =>
    call(fetchFn, 'add KYC status', `${at}/kyc_statuses`, 'PUT', bearer(), {
      customer_number: customerNumber,
      ok: true,
      date: obpDate(now()),
    }),
  );

  const result = { customerId, kycStatus: status.ok === true ? 'verified' as const : 'not_verified' as const, replayed, seed };
  if (cacheKey) await env.store!.set(cacheKey, result);
  return { ...result, cached: false };
}
