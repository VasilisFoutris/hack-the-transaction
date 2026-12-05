import type { Claims, Mandate, Pass, PurchaseRequest, SignedMandate, Ticket } from '../../shared/types';
import { CAP_PER_EVENT, DEMO, TEST_CARDS } from '../../shared/types';
import { ECDSA_P256, softwareSign } from '../../server/checkout/challenge';
import { checkoutDeps, decideAnswer, type CheckoutDeps } from '../../server/checkout/decide';
import { capKey, readUsed } from '../../server/checkout/cap';
import { pseudonym } from '../../server/checkout/pseudonym';
import { softwareCredential } from '../../server/checkout/signature';
import { transfer } from '../../server/checkout/transfer';
import { issuePass, personKey, signPassToken } from '../../server/identity/pass';
import { getStore, memoryStore, type Store } from '../../server/store';
import { lastScalper, runScalper, type ScalperSummary } from '../../server/scalper/run';

/**
 * Scenes: each demo step runs alone. POST { scene: 1..7 } clears the store and builds the state the
 * step starts from, with the same server functions the steps use (issuePass, decide, transfer, runScalper).
 *
 * The scene is built on a private Map store and then copied to the real store in one parallel write,
 * so a scene costs one round of Blobs calls on the site instead of one per check. Enrolment skips OBP
 * (the issuer has seen these documents) and payments answer from the recordings in demo/recordings
 * without calling Stripe, so a reset is fast and never charges. Those purchases count as seeded.
 */

type Person = { passToken: string; passId: string; pseudonym: string; used: number; cap: number; ticketIds: string[]; claims: Claims; credential?: 'passkey' | 'software' };
type SceneAnswer = {
  scene: number;
  maria?: Person;
  friend?: Person;
  /** Step 7: tickets Maria and her agent bought, read from the audit log (a transfer later lowers her count). */
  mariaBought?: number;
  scalper?: ScalperSummary | null;
  decisions: number;
  replayed: boolean;
  seed: boolean;
};

const MARIA = { country: 'IT', docType: 'id', docNumber: 'CA12345AB', card: TEST_CARDS.maria, device: 'dev_maria' };
const FRIEND = { country: 'IT', docType: 'id', docNumber: 'CB98765CD', card: TEST_CARDS.friend, device: 'dev_luca' };
type Doc = typeof MARIA | typeof FRIEND;

const json = (body: unknown, status = 200) => Response.json(body, { status });

class Scene {
  replayed = false;
  seed = false;
  readonly deps: CheckoutDeps;
  private mandate: SignedMandate | null = null;

  constructor(base: CheckoutDeps, readonly store: Store) {
    // Payments in a scene answer from the recordings: the client refuses, withFallback replays.
    const refuse = () => { throw new Error('scenes answer from recordings'); };
    this.deps = { ...base, store, pay: { secretKey: 'sk_test_scene', makeClient: refuse } };
  }

  async enrol(doc: Doc): Promise<{ pass: Pass; token: string }> {
    const key = personKey(doc, process.env.PERSON_KEY_SECRET ?? '');
    const pass = await issuePass(this.store, key, { unique: true, over18: true, country: doc.country }, this.deps.now);
    return { pass, token: await signPassToken(pass, this.deps.secrets.pass) };
  }

  private request(token: string, doc: Doc, priceCents: number, actor: 'person' | 'agent', signed?: SignedMandate): PurchaseRequest {
    return { passToken: token, merchant: DEMO.merchant, event: DEMO.event, qty: 1, priceCents, actor, cardToken: doc.card, deviceId: doc.device, ...(signed ? { signed } : {}) };
  }

  async buy(token: string, doc: Doc, priceCents: number = DEMO.faceCents, actor: 'person' | 'agent' = 'person', signed?: SignedMandate) {
    const d = await decideAnswer(this.request(token, doc, priceCents, actor, signed), this.deps);
    this.replayed ||= d.replayed;
    this.seed ||= d.seed;
    return d;
  }

  /** A software key made on the server signs Maria's mandate: one ticket, up to 80 euros, one hour. */
  async signMandate(pass: Pass): Promise<SignedMandate> {
    if (this.mandate) return this.mandate;
    const pair = (await crypto.subtle.generateKey(ECDSA_P256, true, ['sign', 'verify'])) as CryptoKeyPair;
    const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
    await this.store.set(`pass/${pass.passId}`, { ...pass, credential: softwareCredential(jwk) } satisfies Pass);
    const mandate: Mandate = {
      mandateId: `mdt_scene_${pass.passId.slice(5, 13)}`, passId: pass.passId, merchant: DEMO.merchant, event: DEMO.event,
      maxQty: 1, maxPriceCents: 8000, currency: 'eur', expiresAt: new Date(this.deps.now().getTime() + 3600_000).toISOString(),
    };
    this.mandate = { mandate, assertion: await softwareSign(pair.privateKey, mandate), kind: 'software' };
    return this.mandate;
  }

  async person(enrolled: { pass: Pass; token: string }): Promise<Person> {
    const pass = (await this.store.get<Pass>(`pass/${enrolled.pass.passId}`)) ?? enrolled.pass;
    const ps = pseudonym(pass.personKey, DEMO.merchant, DEMO.event, this.deps.secrets.pseudonym);
    const tickets = await Promise.all((await this.store.list('ticket/')).map((k) => this.store.get<Ticket>(k)));
    return {
      passToken: enrolled.token,
      passId: pass.passId,
      pseudonym: ps,
      used: await readUsed(this.store, capKey(pass.personKey, DEMO.event, this.deps.secrets.pseudonym)),
      cap: CAP_PER_EVENT,
      ticketIds: tickets.filter((t): t is Ticket => t?.holderPassId === pass.passId).map((t) => t.ticketId),
      claims: pass.claims,
      ...(pass.credential ? { credential: pass.credential.kind } : {}),
    };
  }
}

async function build(n: number, base: CheckoutDeps): Promise<{ answer: SceneAnswer; store: Store }> {
  const store = memoryStore();
  const s = new Scene(base, store);
  const answer: SceneAnswer = { scene: n, decisions: 0, replayed: false, seed: false };

  if (n === 3 || n === 4 || n === 6 || n === 7) {
    if (n === 7) await runScalper(s.deps, { cosign: false });
    const maria = await s.enrol(MARIA);
    await s.buy(maria.token, MARIA);
    let friend: { pass: Pass; token: string } | null = null;
    if (n === 6 || n === 7) {
      const signed = await s.signMandate(maria.pass);
      await s.buy(maria.token, MARIA, DEMO.faceCents, 'agent', signed);
    }
    if (n === 7) {
      await s.buy(maria.token, MARIA, 12000, 'agent', await s.signMandate(maria.pass));
      await runScalper(s.deps, { cosign: true });
    }
    if (n === 6 || n === 7) friend = await s.enrol(FRIEND);
    if (n === 7 && friend) {
      const ticketId = (await s.person(maria)).ticketIds[0];
      await transfer(ticketId, maria.token, friend.token, s.deps, { priceCents: DEMO.faceCents });
    }
    answer.maria = await s.person(maria);
    if (friend) answer.friend = await s.person(friend);
    if (n === 7) {
      const events = await Promise.all((await store.list('audit/')).map((k) => store.get<{ pseudonym: string; outcome: string; reason: string }>(k)));
      answer.mariaBought = events.filter((e) => e?.pseudonym === answer.maria!.pseudonym && e.outcome === 'allowed').length;
      answer.scalper = await lastScalper(store);
    }
  }

  answer.decisions = (await store.list('audit/')).length;
  answer.replayed = s.replayed;
  answer.seed = s.seed;
  return { answer, store };
}

/** Replaces the real store with the scene, writing every key at once. */
async function install(scene: Store, target: Store): Promise<void> {
  await target.clear();
  const keys = await scene.list('');
  await Promise.all(keys.map(async (k) => target.set(k, await scene.get(k))));
}

// One reset at a time on this instance, so two quick clicks never mix two scenes in the store.
let queue: Promise<unknown> = Promise.resolve();

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const body = (await req.json().catch(() => null)) as { scene?: unknown } | null;
  const n = body?.scene;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 7) return json({ error: 'scene must be a whole number from 1 to 7' }, 400);
  const run = queue.then(async () => {
    const { answer, store } = await build(n, checkoutDeps(req));
    await install(store, getStore());
    return answer;
  });
  queue = run.catch(() => undefined);
  try {
    return json(await run);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : String(error) }, 500);
  }
};

export const config = { path: '/api/reset' };
