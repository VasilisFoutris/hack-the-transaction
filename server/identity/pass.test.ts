import { describe, expect, it } from 'vitest';
import { memoryStore } from '../store';
import { issuePass, personKey, signPassToken, verifyPassToken } from './pass';

const claims = { unique: true as const, over18: true, country: 'IT' };

describe('personKey', () => {
  it('ignores case, spaces and dashes in the document (review focus 2)', () => {
    const a = personKey({ country: 'IT', docType: 'id', docNumber: 'ca 12345 ab' }, 's');
    expect(personKey({ country: 'it', docType: 'ID', docNumber: 'CA12345AB' }, 's')).toBe(a);
    expect(personKey({ country: 'IT', docType: 'ID', docNumber: 'CA-12345-AB' }, 's')).toBe(a);
  });
  it('differs by document and by secret', () => {
    const a = personKey({ country: 'IT', docType: 'id', docNumber: 'CA12345AB' }, 's');
    expect(personKey({ country: 'IT', docType: 'id', docNumber: 'CA12345AC' }, 's')).not.toBe(a);
    expect(personKey({ country: 'IT', docType: 'id', docNumber: 'CA12345AB' }, 't')).not.toBe(a);
  });
});

describe('issuePass and tokens', () => {
  it('keeps one active Pass per person', async () => {
    const store = memoryStore();
    const first = await issuePass(store, 'k1', claims);
    const second = await issuePass(store, 'k1', claims);
    const passes = await Promise.all((await store.list('pass/')).map((k) => store.get<{ status: string; passId: string }>(k)));
    expect(passes.filter((p) => p?.status === 'active').map((p) => p?.passId)).toEqual([second.passId]);
    expect(passes.find((p) => p?.passId === first.passId)?.status).toBe('revoked');
  });
  it('round-trips a token to the active Pass, carrying no person key', async () => {
    const store = memoryStore();
    const pass = await issuePass(store, 'k1', claims);
    const token = await signPassToken(pass, 'secret');
    // Decode the claims: the raw token is base64 and can contain any two letters by chance.
    const claims_ = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    expect(JSON.stringify(claims_)).not.toContain('k1');
    expect(JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString())).not.toHaveProperty('personKey');
    expect((await verifyPassToken(token, 'secret', store)).passId).toBe(pass.passId);
  });
  it('rejects another secret and a revoked Pass', async () => {
    const store = memoryStore();
    const pass = await issuePass(store, 'k1', claims);
    const token = await signPassToken(pass, 'secret');
    await expect(verifyPassToken(token, 'other', store)).rejects.toThrow('bad_pass');
    await issuePass(store, 'k1', claims);
    await expect(verifyPassToken(token, 'secret', store)).rejects.toThrow('bad_pass');
  });
});
