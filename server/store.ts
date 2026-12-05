import { getStore as getBlobStore } from '@netlify/blobs';

/** Cosign's state. Netlify Blobs on the site (functions keep no memory between calls), a Map in dev and tests. */
export type Store = {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  list(prefix: string): Promise<string[]>;
  /** Deletes every key: used by the reset function and by tests. */
  clear(): Promise<void>;
  /** The value and its version tag (null when the key is missing). */
  getVersioned<T>(key: string): Promise<{ value: T | null; etag: string | null }>;
  /**
   * Writes only when the key is still at etag (null: only when the key does not exist yet).
   * False when another write got there first. Blobs: onlyIfMatch / onlyIfNew.
   */
  setIf(key: string, value: unknown, etag: string | null): Promise<boolean>;
};

export function memoryStore(map = new Map<string, string>()): Store {
  // The version tag of a value is its JSON: check and write happen in one synchronous step.
  return {
    async getVersioned<T>(key: string) { const raw = map.get(key); return raw === undefined ? { value: null, etag: null } : { value: JSON.parse(raw) as T, etag: raw }; },
    async setIf(key, value, etag) {
      const raw = map.get(key);
      if ((etag === null && raw !== undefined) || (etag !== null && raw !== etag)) return false;
      map.set(key, JSON.stringify(value));
      return true;
    },
    async get<T>(key: string) { const raw = map.get(key); return raw === undefined ? null : (JSON.parse(raw) as T); },
    async set(key, value) { map.set(key, JSON.stringify(value)); },
    async list(prefix) { return [...map.keys()].filter((k) => k.startsWith(prefix)).sort(); },
    async clear() { map.clear(); },
  };
}

function blobStore(): Store {
  const blobs = getBlobStore({ name: 'cosign', consistency: 'strong' });
  return {
    async getVersioned<T>(key: string) {
      const r = await blobs.getWithMetadata(key, { type: 'json' });
      return r ? { value: (r.data as T) ?? null, etag: r.etag ?? null } : { value: null, etag: null };
    },
    async setIf(key, value, etag) {
      const r = etag === null ? await blobs.setJSON(key, value, { onlyIfNew: true }) : await blobs.setJSON(key, value, { onlyIfMatch: etag });
      return r.modified;
    },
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
