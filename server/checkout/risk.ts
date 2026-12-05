import { SHARED_THRESHOLD } from '../../shared/types';
import type { Store } from '../store';

export const cardKey = (fingerprint: string) => `card/${fingerprint}`;
export const deviceKey = (deviceId: string) => `device/${deviceId}`;

/** Adds the Pass to the list under key if it is new and returns how many other Passes are on it. */
async function noteAndCountOthers(store: Store, key: string, passId: string): Promise<number> {
  const passes = (await store.get<string[]>(key)) ?? [];
  if (!passes.includes(passId)) await store.set(key, [...passes, passId]);
  return passes.filter((id) => id !== passId).length;
}

/**
 * Card and device signals. Every Pass that reaches this check is written under card/<fingerprint>
 * and device/<deviceId>, whatever the outcome, so the evidence of a shared card keeps growing.
 *
 * Counting rule: a purchase asks for a step-up when SHARED_THRESHOLD (3) or more OTHER Passes are
 * already on the card or device, counted before this Pass is added. So three Passes on one card all
 * pay, and the fourth is asked for a step-up, as the plan's test says. Once four Passes share a card,
 * every one of them is asked from then on. An empty deviceId skips the device signal.
 */
export async function riskCheck(store: Store, input: { passId: string; fingerprint: string; deviceId: string }): Promise<'shared_card' | 'shared_device' | null> {
  const onCard = await noteAndCountOthers(store, cardKey(input.fingerprint), input.passId);
  const onDevice = input.deviceId ? await noteAndCountOthers(store, deviceKey(input.deviceId), input.passId) : 0;
  if (onCard >= SHARED_THRESHOLD) return 'shared_card';
  if (onDevice >= SHARED_THRESHOLD) return 'shared_device';
  return null;
}
