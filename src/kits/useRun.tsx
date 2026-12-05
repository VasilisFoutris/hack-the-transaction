import { useCallback, useState } from 'react';
import type { ApiResult } from '../lib/api';

export type RunState<T> =
  | { phase: 'idle' }
  | { phase: 'running' }
  | { phase: 'done'; data: T; replayed: boolean; seed: boolean }
  | { phase: 'failed'; message: string };

/** One button, one call: idle, running, then the answer or the reason it failed. */
export function useRun<T>(call: () => Promise<ApiResult<T>>): [RunState<T>, () => void] {
  const [state, setState] = useState<RunState<T>>({ phase: 'idle' });
  const run = useCallback(() => {
    setState({ phase: 'running' });
    call().then(
      ({ data, replayed, seed }) => setState({ phase: 'done', data, replayed, seed }),
      (error: unknown) => setState({ phase: 'failed', message: error instanceof Error ? error.message : String(error) }),
    );
  }, [call]);
  return [state, run];
}

export function Failure({ message }: { message: string }) {
  return (
    <p role="alert" className="rounded-md border border-red-700 bg-red-50 px-4 py-3 text-lg text-red-900">
      {message}
    </p>
  );
}
