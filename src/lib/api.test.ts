import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from './api';

afterEach(() => vi.unstubAllGlobals());

const answer = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }));

describe('api', () => {
  it('passes replayed and seed on and keeps them out of the data', async () => {
    vi.stubGlobal('fetch', answer({ reply: 'canned', replayed: true, seed: true }));
    expect(await api('/api/agent')).toEqual({ data: { reply: 'canned' }, replayed: true, seed: true });
  });

  it('reads a live answer as neither replayed nor seed', async () => {
    vi.stubGlobal('fetch', answer({ ok: true }));
    expect(await api('/api/health')).toEqual({ data: { ok: true }, replayed: false, seed: false });
  });
});
