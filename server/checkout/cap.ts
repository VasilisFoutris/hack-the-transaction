import { createHmac } from 'node:crypto';
import { CAP_PER_EVENT } from '../../shared/types';
import type { Store } from '../store';

/**
 * The key the cap counts on: HMAC-SHA256 of cap|personKey|event with PSEUDONYM_SECRET, first 16 hex
 * characters, as ck_<hex>. It has no shop in it, so one person's tickets for one event add up across
 * every shop, account and agent. No shop ever sees it: shops see pseudonyms (see ./pseudonym).
 */
export function capKey(personKey: string, event: string, secret: string): string {
  if (!secret) throw new Error('PSEUDONYM_SECRET is not set');
  return `ck_${createHmac('sha256', secret).update(`cap|${personKey}|${event}`).digest('hex').slice(0, 16)}`;
}

const usedKey = (key: string) => `used/${key}`;

/** Tickets this person already holds for this event, at every shop. key is a capKey. */
export async function readUsed(store: Store, key: string): Promise<number> {
  return (await store.get<number>(usedKey(key))) ?? 0;
}

/** True when qty more tickets stay inside the cap. */
export function fitsCap(used: number, qty: number, cap = CAP_PER_EVENT): boolean {
  return used + qty <= cap;
}

/** Counts tickets that were paid for. Called only after a successful charge. */
export async function addUsed(store: Store, key: string, qty: number): Promise<number> {
  const used = (await readUsed(store, key)) + qty;
  await store.set(usedKey(key), used);
  return used;
}

/** Sets the count directly, never below zero. Used when a ticket leaves its holder. */
export async function setUsed(store: Store, key: string, used: number): Promise<void> {
  await store.set(usedKey(key), Math.max(0, used));
}
