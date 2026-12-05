import type { AuditEvent } from '../../shared/types';
import type { Store } from '../store';

/**
 * Appends one event under audit/<iso time>-<n>, n being the count of events so far, six digits,
 * so keys sort by time and stay apart within one millisecond. An event carries a pseudonym, never
 * a name, a person key or a passId.
 */
export async function appendAudit(store: Store, event: AuditEvent): Promise<string> {
  const n = (await store.list('audit/')).length;
  const key = `audit/${event.at}-${String(n).padStart(6, '0')}`;
  await store.set(key, event);
  return key;
}

/** Every audit event, oldest first. */
export async function listAudit(store: Store): Promise<AuditEvent[]> {
  const keys = await store.list('audit/');
  const items = await Promise.all(keys.map((k) => store.get<AuditEvent>(k)));
  return items.filter((e): e is AuditEvent => e !== null);
}
