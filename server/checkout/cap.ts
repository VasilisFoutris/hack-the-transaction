import { CAP_PER_EVENT } from '../../shared/types';
import type { Store } from '../store';

const usedKey = (pseudonym: string) => `used/${pseudonym}`;

/** Tickets this pseudonym (one person at one merchant for one event) already bought. */
export async function readUsed(store: Store, pseudonym: string): Promise<number> {
  return (await store.get<number>(usedKey(pseudonym))) ?? 0;
}

/** True when qty more tickets stay inside the cap. */
export function fitsCap(used: number, qty: number, cap = CAP_PER_EVENT): boolean {
  return used + qty <= cap;
}

/** Counts tickets that were paid for. Called only after a successful charge. */
export async function addUsed(store: Store, pseudonym: string, qty: number): Promise<number> {
  const used = (await readUsed(store, pseudonym)) + qty;
  await store.set(usedKey(pseudonym), used);
  return used;
}
