import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Outcome, PurchaseRequest } from '../../shared/types';
import { DEMO, TEST_CARDS } from '../../shared/types';
import { decide, type CheckoutDeps } from '../checkout/decide';
import { keyOf } from '../fallback';
import { issuePass, personKey, signPassToken } from '../identity/pass';
import type { PayClient } from '../pay';
import { memoryStore, type Store } from '../store';

/** The scalper's accounts, as the demo tells it. */
export const SCALPER_ACCOUNTS = 34 as const;
/** Tickets each account tries to buy. */
export const TICKETS_PER_ACCOUNT = 2;
/** Without Cosign the shop's only rule: at most 2 tickets per account. */
export const SHOP_LIMIT_PER_ACCOUNT = 2;
/** Passes made from made up documents, all paying with the scalper's card. */
export const RING_PASSES = 10;

/** The ten Pass card scenario: how many Passes tried, how many bought, how many were asked for a step-up. */
export type CardRing = { passes: number; bought: number; flagged: number };
export type ScalperRun = { tickets: number; accounts: typeof SCALPER_ACCOUNTS; flagged: number; cardRing?: CardRing };
/** The last runs, kept on the real store so step 7 can show "68 to 2". */
export type ScalperSummary = { off?: number; on?: number; flagged?: number; at: string };
export const SCALPER_LAST_KEY = 'scalper/last';

/** The last summary written by runScalper, or null before any run. */
export async function lastScalper(store: Store): Promise<ScalperSummary | null> {
  return store.get<ScalperSummary>(SCALPER_LAST_KEY);
}

const randomSecret = () => randomBytes(32).toString('hex');

/** A Stripe stand in that answers at once: one fingerprint per card token, every charge succeeds. No network. */
function simulatedStripe(): PayClient {
  let n = 0;
  return {
    paymentMethods: {
      async create(p) {
        const token = String((p.card as { token?: unknown } | undefined)?.token ?? 'unknown');
        return { id: `pm_sim_${++n}`, card: { fingerprint: `fp_sim_${token}` } };
      },
    },
    paymentIntents: {
      async create(p) { return { id: `pi_sim_${++n}`, status: 'succeeded', amount: Number(p.amount), currency: String(p.currency) }; },
      async retrieve(id) { return { id, status: 'succeeded', amount: 0, currency: 'eur' }; },
    },
  };
}

/**
 * Seed recordings for the simulated card, in a private folder. decide reads and writes its Stripe
 * recordings there, so DEMO_FORCE_REPLAY still answers and DEMO_RECORD never writes simulated
 * payments over the real recordings in demo/recordings.
 */
function simulationRecordings(): string {
  const dir = mkdtempSync(join(tmpdir(), 'cosign-scalper-'));
  const card = TEST_CARDS.scalper;
  writeFileSync(join(dir, `pay-fingerprint.${keyOf(card)}.json`), JSON.stringify({ seed: true, fingerprint: `fp_sim_${card}` }));
  writeFileSync(
    join(dir, `pay-charge.${keyOf({ cardToken: card, amountCents: DEMO.faceCents })}.json`),
    JSON.stringify({ seed: true, paymentId: 'pi_sim_seed', status: 'succeeded', fingerprint: `fp_sim_${card}` }),
  );
  return dir;
}

/** Deps for one simulation: a fresh Map store, the simulated Stripe and the private recordings folder. */
function simulationDeps(deps: CheckoutDeps, recordingsDir: string): CheckoutDeps {
  return {
    store: memoryStore(),
    secrets: { pass: deps.secrets.pass || randomSecret(), pseudonym: deps.secrets.pseudonym || randomSecret() },
    pay: { secretKey: 'sk_test_simulated', makeClient: simulatedStripe },
    now: deps.now,
    recordingsDir,
  };
}

const ticketAt = (passToken: string, deviceId: string): PurchaseRequest => ({
  passToken, merchant: DEMO.merchant, event: DEMO.event, qty: 1, priceCents: DEMO.faceCents, actor: 'person', cardToken: TEST_CARDS.scalper, deviceId,
});

const claims = { unique: true as const, over18: true, country: 'IT' };

/** Enrols a made up document on the simulation store and returns a token for its Pass. */
async function enrol(sim: CheckoutDeps, personSecret: string, docNumber: string): Promise<string> {
  const key = personKey({ country: 'IT', docType: 'id', docNumber }, personSecret);
  const pass = await issuePass(sim.store, key, claims, sim.now);
  return signPassToken(pass, sim.secrets.pass);
}

/** Without Cosign: the shop counts a plain limit per account and never asks who is behind it. */
function withoutCosign(): number {
  return SCALPER_ACCOUNTS * Math.min(TICKETS_PER_ACCOUNT, SHOP_LIMIT_PER_ACCOUNT);
}

/** With Cosign: 34 accounts, one real document, so one person and one cap. Every account enrols again and tries 2. */
async function accountsWithCosign(sim: CheckoutDeps, personSecret: string): Promise<number> {
  let tickets = 0;
  for (let account = 1; account <= SCALPER_ACCOUNTS; account++) {
    // The issuer has seen this document before, so OBP is skipped: issuePass only revokes the previous Pass.
    const token = await enrol(sim, personSecret, 'SCALPER-REAL-0001');
    for (let attempt = 0; attempt < TICKETS_PER_ACCOUNT; attempt++) {
      const d = await decide(ticketAt(token, `scalper-account-${account}`), sim);
      if (d.outcome === 'allowed') tickets++;
    }
  }
  return tickets;
}

/** Ten Passes from ten made up documents on one card and one device: from the fourth on, a step-up. */
async function cardRing(sim: CheckoutDeps, personSecret: string): Promise<CardRing> {
  const outcomes: Outcome[] = [];
  for (let i = 1; i <= RING_PASSES; i++) {
    const token = await enrol(sim, personSecret, `RING-${String(i).padStart(4, '0')}`);
    outcomes.push((await decide(ticketAt(token, 'scalper-farm-1'), sim)).outcome);
  }
  return { passes: RING_PASSES, bought: outcomes.filter((o) => o === 'allowed').length, flagged: outcomes.filter((o) => o === 'step_up').length };
}

/**
 * The scalper, run as a simulation. It never touches the real store's Passes, caps or audit log and never
 * calls Stripe or OBP: each scenario runs on its own Map store with a simulated card, so about fifty
 * decisions finish in well under a second even on Netlify, where every Blobs call costs about 50 ms.
 * Only the summary is written to the real store (deps.store) under scalper/last, merged with earlier runs.
 *
 * tickets counts the 34 account scenario only (68 off, 2 on), the number the screens show. The ten Pass
 * card scenario runs only with Cosign on: its Passes flagged are `flagged`, and cardRing carries the detail.
 */
export async function runScalper(deps: CheckoutDeps, opts: { cosign: boolean }): Promise<ScalperRun> {
  let result: ScalperRun;
  if (!opts.cosign) {
    result = { tickets: withoutCosign(), accounts: SCALPER_ACCOUNTS, flagged: 0 };
  } else {
    const dir = simulationRecordings();
    try {
      const personSecret = randomSecret();
      const tickets = await accountsWithCosign(simulationDeps(deps, dir), personSecret);
      const ring = await cardRing(simulationDeps(deps, dir), personSecret);
      result = { tickets, accounts: SCALPER_ACCOUNTS, flagged: ring.flagged, cardRing: ring };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  const previous = await lastScalper(deps.store);
  const summary: ScalperSummary = {
    ...previous,
    ...(opts.cosign ? { on: result.tickets, flagged: result.flagged } : { off: result.tickets }),
    at: deps.now().toISOString(),
  };
  await deps.store.set(SCALPER_LAST_KEY, summary);
  return result;
}
