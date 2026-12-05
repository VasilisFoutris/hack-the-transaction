export type ApiResult<T> = { data: T; replayed: boolean; seed: boolean };

/**
 * Calls a function under /api. The answer carries `replayed` when the server answered from a
 * recording and `seed` when that recording was written by hand.
 */
export async function api<T>(path: string, init?: RequestInit): Promise<ApiResult<T>> {
  const res = await fetch(path, {
    ...init,
    headers: { ...(init?.body ? { 'content-type': 'application/json' } : {}), ...init?.headers },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof body?.error === 'string' ? body.error : `${path} answered ${res.status}`);
  const { replayed, seed, ...data } = body as { replayed?: boolean; seed?: boolean };
  return { data: data as T, replayed: replayed === true, seed: seed === true };
}
