import { getStore as getBlobStore } from '@netlify/blobs';

/** Cosign's state. Netlify Blobs on the site (functions keep no memory between calls), a Map in dev and tests. */
export type Store = {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  list(prefix: string): Promise<string[]>;
  /** Deletes every key: used by the reset function and by tests. */
  clear(): Promise<void>;
};

export function memoryStore(map = new Map<string, string>()): Store {
  return {
    async get<T>(key: string) { const raw = map.get(key); return raw === undefined ? null : (JSON.parse(raw) as T); },
    async set(key, value) { map.set(key, JSON.stringify(value)); },
    async list(prefix) { return [...map.keys()].filter((k) => k.startsWith(prefix)).sort(); },
    async clear() { map.clear(); },
  };
}

function blobStore(): Store {
  const blobs = getBlobStore({ name: 'cosign', consistency: 'strong' });
  return {
    async get<T>(key: string) { return ((await blobs.get(key, { type: 'json' })) as T | null) ?? null; },
    async set(key, value) { await blobs.setJSON(key, value); },
    async list(prefix) { const { blobs: items } = await blobs.list({ prefix }); return items.map((b) => b.key).sort(); },
    async clear() { const { blobs: items } = await blobs.list(); await Promise.all(items.map((b) => blobs.delete(b.key))); },
  };
}

// One Map for the whole dev server, kept on globalThis so every function module sees the same state.
const g = globalThis as { __cosignStore?: Store };

/** Netlify Blobs when running on Netlify, otherwise one shared in-memory store. */
export function getStore(): Store {
  if (process.env.NETLIFY || process.env.NETLIFY_BLOBS_CONTEXT) return blobStore();
  return (g.__cosignStore ??= memoryStore());
}
