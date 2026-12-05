import { describe, expect, it } from 'vitest';
import { memoryStore } from './store';

describe('memoryStore', () => {
  it('reads back what it stored', async () => {
    const s = memoryStore();
    await s.set('a', 1);
    expect(await s.get<number>('a')).toBe(1);
    expect(await s.get('missing')).toBeNull();
  });
  it('lists only keys with the prefix, sorted', async () => {
    const s = memoryStore();
    await s.set('pass/2', {}); await s.set('pass/1', {}); await s.set('person/x', 'p1');
    expect(await s.list('pass/')).toEqual(['pass/1', 'pass/2']);
  });
  it('returns copies, so a caller cannot change stored state by mutation', async () => {
    const s = memoryStore();
    const v = { n: 1 }; await s.set('k', v); v.n = 2;
    expect(await s.get<{ n: number }>('k')).toEqual({ n: 1 });
  });
  it('clears everything', async () => {
    const s = memoryStore(); await s.set('a', 1); await s.clear();
    expect(await s.list('')).toEqual([]);
  });
});
