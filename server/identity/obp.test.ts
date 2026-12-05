import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryStore } from '../store';
import { OBP_CALLS, obpKey, obpVerify, type ObpEnv } from './obp';

const maria = { name: 'Maria Rossi', country: 'IT', docType: 'id', docNumber: 'CA12345AB', birthDate: '1994-03-12' };
const BASE = 'https://obp.example.test';
const TOKEN = 'tok-secret-123';

type Seen = { url: string; method: string; headers: Record<string, string>; body: unknown };

/** A fake OBP that answers the five calls like the sandbox does and remembers what it was asked. */
function fakeObp(over: { failOn?: string; status?: number; message?: string } = {}) {
  const seen: Seen[] = [];
  const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    seen.push({ url, method: init?.method ?? 'GET', headers, body });
    const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
    if (over.failOn && url.includes(over.failOn)) return json(over.status ?? 403, { code: over.status ?? 403, message: over.message ?? 'OBP-20006: User is missing one or more roles: CanAddKycDocument' });
    if (url.endsWith('/my/logins/direct')) return json(201, { token: TOKEN });
    if (url.endsWith('/customers')) return json(201, { bank_id: 'test-bank', customer_id: 'cust-1', customer_number: '5987953', legal_name: 'Maria Rossi', kyc_status: false });
    if (url.includes('/kyc_documents/')) return json(201, { bank_id: 'test-bank', customer_id: 'cust-1', id: 'doc-1', customer_number: '5987953', type: 'identity_card', number: 'CA12345AB' });
    if (url.includes('/kyc_check/')) return json(201, { bank_id: 'test-bank', customer_id: 'cust-1', id: 'check-1', customer_number: '5987953', satisfied: true });
    if (url.endsWith('/kyc_statuses')) return json(201, { customer_id: 'cust-1', customer_number: '5987953', ok: true, date: '2026-12-05T00:00:00Z' });
    return json(404, { code: 404, message: 'OBP-10404: not found' });
  });
  return { fetchFn: fetchFn as unknown as typeof fetch, seen, calls: () => fetchFn.mock.calls.length };
}

const down = () => vi.fn(async () => { throw new Error('getaddrinfo ENOTFOUND'); }) as unknown as typeof fetch;

let dir: string;
const env = (over: Partial<ObpEnv> = {}): ObpEnv => ({
  baseUrl: BASE, consumerKey: 'ck-1', username: 'cosign-dev', password: 'pw-1', bankId: 'test-bank', dir, ...over,
});

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'obp-'));
  vi.stubEnv('DEMO_RECORD', '');
  vi.stubEnv('DEMO_FORCE_REPLAY', '');
});
afterEach(() => vi.unstubAllEnvs());

describe('obpKey', () => {
  it('gives one recording key for one document however it is typed (review focus 2)', () => {
    const a = obpKey(maria);
    expect(obpKey({ country: 'it', docType: 'ID', docNumber: 'ca 12345 ab' })).toBe(a);
    expect(obpKey({ country: 'IT', docType: 'id', docNumber: 'CA-12345-AB' })).toBe(a);
    expect(obpKey({ country: 'IT', docType: 'id', docNumber: 'CA12345AC' })).not.toBe(a);
    expect(a).toMatch(/^[0-9a-f]{8}$/);
  });
  it("keeps Maria's key at 8715aba5, the name of her seed recordings", () => {
    expect(obpKey(maria)).toBe('8715aba5');
  });
});

describe('obpVerify live', () => {
  it('logs in, creates the customer and adds the KYC document, check and status, in that order', async () => {
    const obp = fakeObp();
    const out = await obpVerify(maria, env({ fetch: obp.fetchFn }));
    expect(out).toEqual({ customerId: 'cust-1', kycStatus: 'verified', replayed: false, seed: false, cached: false });

    const v = `${BASE}/obp/v5.1.0/banks/test-bank/customers`;
    const key = obpKey(maria);
    expect(obp.seen.map((s) => `${s.method} ${s.url}`)).toEqual([
      `POST ${BASE}/my/logins/direct`,
      `POST ${v}`,
      `PUT ${v}/cust-1/kyc_documents/cosign-doc-${key}`,
      `PUT ${v}/cust-1/kyc_check/cosign-check-${key}`,
      `PUT ${v}/cust-1/kyc_statuses`,
    ]);

    const [login, ...rest] = obp.seen;
    expect(login.headers.directlogin).toBe('username="cosign-dev", password="pw-1", consumer_key="ck-1"');
    expect(login.headers['content-type']).toBe('application/json');
    for (const s of rest) {
      expect(s.headers.directlogin).toBe(`token="${TOKEN}"`);
      expect(s.headers['content-type']).toBe('application/json');
    }

    const [, customer, doc, check, status] = obp.seen.map((s) => s.body as Record<string, unknown>);
    expect(customer).toMatchObject({ legal_name: 'Maria Rossi', date_of_birth: '1994-03-12T00:00:00Z', kyc_status: false });
    expect(typeof customer.mobile_phone_number).toBe('string');
    expect(doc).toMatchObject({ customer_number: '5987953', type: 'identity_card', number: 'CA12345AB', issue_place: 'IT' });
    expect(check).toMatchObject({ customer_number: '5987953', satisfied: true });
    expect(status).toMatchObject({ customer_number: '5987953', ok: true });
  });

  it('accepts a base URL that carries a trailing slash or the /obp/v… prefix', async () => {
    const obp = fakeObp();
    await obpVerify(maria, env({ fetch: obp.fetchFn, baseUrl: `${BASE}/obp/v5.1.0/` }));
    expect(obp.seen[0].url).toBe(`${BASE}/my/logins/direct`);
    expect(obp.seen[1].url).toBe(`${BASE}/obp/v5.1.0/banks/test-bank/customers`);
  });

  it('records every call under DEMO_RECORD=1 and never writes the token', async () => {
    vi.stubEnv('DEMO_RECORD', '1');
    await obpVerify(maria, env({ fetch: fakeObp().fetchFn }));
    const key = obpKey(maria);
    expect(readdirSync(dir).sort()).toEqual(OBP_CALLS.map((c) => `${c}.${key}.json`).sort());
    for (const f of readdirSync(dir)) expect(readFileSync(join(dir, f), 'utf8')).not.toContain(TOKEN);
  });
});

describe('obpVerify when OBP is down (review focus 5)', () => {
  it('answers from the recordings with replayed: true', async () => {
    vi.stubEnv('DEMO_RECORD', '1');
    await obpVerify(maria, env({ fetch: fakeObp().fetchFn }));
    vi.stubEnv('DEMO_RECORD', '');

    const out = await obpVerify(maria, env({ fetch: down() }));
    expect(out).toEqual({ customerId: 'cust-1', kycStatus: 'verified', replayed: true, seed: false, cached: false });
  });

  it('answers Maria from the hand-made seeds in demo/recordings with seed: true', async () => {
    const out = await obpVerify(maria, env({ fetch: down(), dir: resolve(__dirname, '../../demo/recordings') }));
    expect(out.replayed).toBe(true);
    expect(out.seed).toBe(true);
    expect(out.kycStatus).toBe('verified');
    expect(out.customerId).toMatch(/\S/);
  });

  it('replays the later steps without calling once one step failed, so the answer never mixes', async () => {
    vi.stubEnv('DEMO_RECORD', '1');
    await obpVerify(maria, env({ fetch: fakeObp().fetchFn }));
    vi.stubEnv('DEMO_RECORD', '');

    const obp = fakeObp({ failOn: '/kyc_documents/' });
    const out = await obpVerify(maria, env({ fetch: obp.fetchFn }));
    expect(obp.calls()).toBe(3); // login, customer, the failed document; check and status replay
    expect(out.replayed).toBe(true);
  });

  it('throws the OBP error without the token when there is no recording', async () => {
    const obp = fakeObp({ failOn: '/kyc_documents/' });
    const err = await obpVerify(maria, env({ fetch: obp.fetchFn })).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain('OBP-20006');
    expect((err as Error).message).not.toContain(TOKEN);
    expect((err as Error).message).not.toContain('pw-1');
  });

  it('with no credentials set, does not call and answers from the recording', async () => {
    const fetchFn = down();
    const out = await obpVerify(maria, env({ fetch: fetchFn, consumerKey: '', dir: resolve(__dirname, '../../demo/recordings') }));
    expect(fetchFn).not.toHaveBeenCalled();
    expect(out).toMatchObject({ replayed: true, seed: true });
  });
});

describe('obpVerify for a document already seen', () => {
  it('skips OBP and returns the stored result', async () => {
    const store = memoryStore();
    const first = fakeObp();
    const a = await obpVerify(maria, env({ fetch: first.fetchFn, store, personKey: 'pk-maria' }));
    expect(await store.get('obp/pk-maria')).toMatchObject({ customerId: 'cust-1', kycStatus: 'verified' });

    const second = fakeObp();
    const b = await obpVerify(maria, env({ fetch: second.fetchFn, store, personKey: 'pk-maria' }));
    expect(second.calls()).toBe(0);
    expect(b).toEqual({ ...a, cached: true });
  });
});
