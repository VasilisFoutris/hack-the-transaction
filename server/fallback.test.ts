import { mkdtempSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keyOf, withFallback } from './fallback';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'fallback-'));
  vi.stubEnv('DEMO_RECORD', '1');
  vi.stubEnv('DEMO_FORCE_REPLAY', '');
});
afterEach(() => vi.unstubAllEnvs());

describe('withFallback', () => {
  it('returns a good call as live and records it under DEMO_RECORD=1', async () => {
    const out = await withFallback('thing', async () => ({ n: 1 }), { dir });
    expect(out).toEqual({ data: { n: 1 }, replayed: false, seed: false });
    expect(readdirSync(dir)).toEqual(['thing.json']);
    expect(JSON.parse(readFileSync(join(dir, 'thing.json'), 'utf8'))).toEqual({ n: 1 });
  });

  it('does not record when DEMO_RECORD is not 1', async () => {
    vi.stubEnv('DEMO_RECORD', '');
    await withFallback('quiet', async () => 1, { dir });
    expect(existsSync(join(dir, 'quiet.json'))).toBe(false);
  });

  it('puts the key in the recording name', async () => {
    await withFallback('thing', async () => 2, { dir, key: 'abc12345' });
    expect(existsSync(join(dir, 'thing.abc12345.json'))).toBe(true);
  });

  it('answers from the recording when the call throws', async () => {
    await withFallback('thing', async () => ({ n: 1 }), { dir });
    const out = await withFallback('thing', async () => { throw new Error('down'); }, { dir });
    expect(out).toEqual({ data: { n: 1 }, replayed: true, seed: false });
  });

  it('answers from the recording when the call passes timeoutMs', async () => {
    await withFallback('slow', async () => 'recorded', { dir });
    const out = await withFallback('slow', () => new Promise<string>(() => {}), { dir, timeoutMs: 50 });
    expect(out).toEqual({ data: 'recorded', replayed: true, seed: false });
  });

  it('does not call at all under DEMO_FORCE_REPLAY=1', async () => {
    writeFileSync(join(dir, 'forced.json'), JSON.stringify({ ok: true }));
    vi.stubEnv('DEMO_FORCE_REPLAY', '1');
    const call = vi.fn(async () => ({ ok: false }));
    const out = await withFallback('forced', call, { dir });
    expect(call).not.toHaveBeenCalled();
    expect(out).toEqual({ data: { ok: true }, replayed: true, seed: false });
  });

  it('answers a recording written by hand as a seed and keeps the flag out of the data', async () => {
    writeFileSync(join(dir, 'hand.json'), JSON.stringify({ seed: true, reply: 'canned' }));
    const out = await withFallback('hand', async () => { throw new Error('no key'); }, { dir });
    expect(out).toEqual({ data: { reply: 'canned' }, replayed: true, seed: true });
  });

  it('never writes the seed flag into a recording of a live answer', async () => {
    await withFallback('live', async () => ({ seed: true, n: 2 }), { dir });
    expect(JSON.parse(readFileSync(join(dir, 'live.json'), 'utf8'))).toEqual({ n: 2 });
    const out = await withFallback('live', async () => { throw new Error('down'); }, { dir });
    expect(out.seed).toBe(false);
  });

  it('keeps a live answer when its recording cannot be written', async () => {
    const file = join(dir, 'not-a-dir');
    writeFileSync(file, 'x');
    const out = await withFallback('thing', async () => ({ n: 3 }), { dir: join(file, 'sub') });
    expect(out).toEqual({ data: { n: 3 }, replayed: false, seed: false });
  });

  it('throws the original error over a corrupt recording', async () => {
    writeFileSync(join(dir, 'cut.json'), '{ "n": ');
    await expect(withFallback('cut', async () => { throw new Error('original'); }, { dir })).rejects.toThrow('original');
  });

  it('rethrows the original error when there is no recording', async () => {
    await expect(withFallback('none', async () => { throw new Error('original'); }, { dir })).rejects.toThrow('original');
  });
});

describe('keyOf', () => {
  it('is 8 hex characters of the SHA-256 of the JSON and stable', () => {
    expect(keyOf({ a: 1 })).toMatch(/^[0-9a-f]{8}$/);
    expect(keyOf({ a: 1 })).toBe(keyOf({ a: 1 }));
    expect(keyOf({ a: 1 })).not.toBe(keyOf({ a: 2 }));
  });
});
