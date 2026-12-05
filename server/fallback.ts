import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export type FallbackOptions = {
  /** Tells apart the inputs of one call, see keyOf. */
  key?: string;
  /** A call slower than this answers from the recording. Default 8000. */
  timeoutMs?: number;
  /** Where the recordings live. Default: demo/recordings under the working directory. */
  dir?: string;
};

/** The first 8 hex characters of the SHA-256 of the JSON of the input. */
export function keyOf(input: unknown): string {
  return createHash('sha256').update(JSON.stringify(input) ?? 'undefined').digest('hex').slice(0, 8);
}

const recordingPath = (name: string, opts: FallbackOptions) =>
  join(opts.dir ?? resolve(process.cwd(), 'demo/recordings'), opts.key ? `${name}.${opts.key}.json` : `${name}.json`);

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const isSeed = (v: unknown) => isObject(v) && v.seed === true;
const withoutSeed = (v: Record<string, unknown>) => Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'seed'));

/**
 * The recording of a call, or null when it is missing or unreadable. A recording written by hand
 * carries `"seed": true` at its top level: it answers as a seed and the flag stays out of the data.
 */
function readRecording<T>(file: string): { data: T; seed: boolean } | null {
  if (!existsSync(file)) return null;
  let raw: unknown;
  try { raw = JSON.parse(readFileSync(file, 'utf8')); } catch { return null; }
  return isSeed(raw) ? { data: withoutSeed(raw as Record<string, unknown>) as T, seed: true } : { data: raw as T, seed: false };
}

/** Writes a live answer through a temp file. It never carries the seed flag and never costs the answer. */
function writeRecording(file: string, data: unknown): void {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, JSON.stringify(isSeed(data) ? withoutSeed(data as Record<string, unknown>) : data, null, 2) + '\n');
    renameSync(`${file}.tmp`, file);
  } catch { /* a read only or full disk keeps the live answer */ }
}

function timeoutAfter(ms: number): { promise: Promise<never>; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const promise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
  });
  return { promise, cancel: () => clearTimeout(timer) };
}

/**
 * Runs an external call on the demo path. A good answer is recorded when DEMO_RECORD is 1.
 * A call that throws or runs past timeoutMs answers from the recording with replayed: true, and
 * with seed: true when that recording was written by hand. DEMO_FORCE_REPLAY=1 answers from the
 * recording without calling. With no readable recording the original error is thrown.
 */
export async function withFallback<T>(
  name: string,
  call: () => Promise<T>,
  opts: FallbackOptions = {},
): Promise<{ data: T; replayed: boolean; seed: boolean }> {
  const file = recordingPath(name, opts);
  if (process.env.DEMO_FORCE_REPLAY === '1') {
    const recorded = readRecording<T>(file);
    if (!recorded) throw new Error(`DEMO_FORCE_REPLAY is set and ${file} is missing or unreadable`);
    return { data: recorded.data, replayed: true, seed: recorded.seed };
  }
  const timer = timeoutAfter(opts.timeoutMs ?? 8000);
  let data: T;
  try {
    data = await Promise.race([call(), timer.promise]);
  } catch (error) {
    const recorded = readRecording<T>(file);
    if (!recorded) throw error;
    return { data: recorded.data, replayed: true, seed: recorded.seed };
  } finally {
    timer.cancel();
  }
  if (process.env.DEMO_RECORD === '1') writeRecording(file, data);
  return { data, replayed: false, seed: false };
}
