# Cosign implementation plan

For Hack The Transaction, Milan, Saturday 5 December 2026. Written on 4 December from brief v3 and the Daedalus hackathon rules. The day runs with `/hack`: this plan is what `/hack start` copies into `docs/hack/brief.md` at 10:30.

**Goal:** at 15:45 a live URL shows seven demo steps, each one real or wearing its badge, with a backup video and a pitch rehearsed twice.

**Architecture:** one Vite and React page with Netlify functions behind it, from the Daedalus hackathon starter. Every external call (Open Bank Project, Stripe, Claude) goes through `withFallback`, which records good answers and replays them when a call fails. The checkout logic is plain TypeScript under `server/`, tested with Vitest and called by the functions and by the agent's tool.

**Tech stack:** Vite, React, TypeScript, Netlify Functions v2, Netlify Blobs for state on the live site, `jose` for tokens, Node `crypto` HMAC, `@simplewebauthn/browser` and `@simplewebauthn/server` for passkeys, Stripe test mode, the Anthropic SDK in the starter's agent kit, Vitest, the Daedalus browser flow.

**Spec:** `docs/team-pack.html` (Cosign brief v3).

## Global constraints

- Test mode only. `STRIPE_SECRET_KEY` starts with `sk_test_`. No real customer data, as the event rules ask. OBP sandbox users and documents are made up.
- Keys live in `.env` and on the Netlify site, never in a recording or a commit. The checkpoint scans every commit.
- Every call to OBP, Stripe or Claude goes through `withFallback(name, call, { key })` from `server/fallback.ts`.
- A step that did not answer live wears the `Simulated` badge and is listed under "Simulated in this demo" in the brief, the README and the pitch.
- Cap per person per event: `CAP_PER_EVENT = 2`.
- Card flag: one card fingerprint on 3 or more Passes is `shared_card`. One device id on 3 or more Passes is `shared_device`. Both ask for a step-up.
- Demo event: merchant `inter-tickets`, event `derby-2026-12-13`, face value €60.
- Branches: everyone pushes to `development`. Only Vasilis can update `master` (a GitHub ruleset). The live site `https://cosign-demo.netlify.app` builds only from `master`. At a checkpoint, `scripts/release-master.sh` moves `master` to the tag and waits for the Netlify deploy.
- Copy style: no em or en dashes, no comma before "and". Every text goes through the copy editor.

## Review focus

The failure modes the brief implies but no step shows on stage, each pinned by a test in the task that owns it:

1. Enrolling again must not reset the cap. The pseudonym comes from the person key, never from the Pass. Test in task 4.
2. A document number typed with spaces or lower case must give the same person key. Test in task 3.
3. One mandate used twice must not buy more than its quantity. Test in task 5.
4. A browser with no passkey (the headless flow, the judge's laptop) must still run steps 3 and 4, with a software key and the `Simulated` badge. Test in task 6.
5. OBP or Stripe down on stage must replay the recording and show `Replayed`, never an error. Test in tasks 3 and 7.

---

## The day at a glance

| Time | Phase | What happens |
| --- | --- | --- |
| 09:00 | Arrival | Note the scoring rubric. Ask the organisers two things: OBP roles to create customers and KYC records, and whether starter code made before the day is allowed. |
| 10:30 | SCOPE | `/hack start "<challenge>" --until 15:45`. Copy this plan into `docs/hack/brief.md`, write `demo/flow.json` with the seven steps, all simulated. |
| 11:00 | SKELETON | One slice builds every step with seeded data, the seams and the badges. |
| 11:45 | demo-1 | First checkpoint, tag `demo-1`, `master` moved to it, live on the site. |
| 11:45 | BUILD | Three waves of 45 minutes. Each slice makes one step real. |
| 14:15 | POLISH | The demo judge walks the live URL once. Its findings, at most five, are fixed in order. |
| 15:00 | FREEZE | `hack.mjs freeze`: last checkpoint, backup video, tag `final`. Then README, pitch and two timed rehearsals. No code after this. |
| 15:45 | Submit | Live URL, repository link, video. |
| 16:00 | Demos | 7 minutes on stage. Live URL, then local run, then the video. |

The rules page says hacking opens at 09:30 and the deck says 10:30. If the organisers confirm 09:30, start with `--from 09:30` and every phase moves an hour earlier.

## Who does what

Vasilis runs `/hack` in one Claude Code session on his laptop: he keeps the brief, reads the clock, opens slices, merges and runs every checkpoint. Teammates own slices by hand or with their own Claude session, inside the slice's paths only.

| Who | Skeleton | Wave 1, 11:45 to 12:30 | Wave 2, 12:30 to 13:15 | Wave 3, 13:15 to 14:00 |
| --- | --- | --- | --- | --- |
| Yigit | Screens of the seven steps with the conductor | Step screens polished | Result screen | Slides and pitch |
| Ali | Checkout core with tests, outside the repo | `checkout` | `tout` | `transfer` |
| Φάμπιαν | OBP calls by hand with curl, outside the repo | `identity` | `passkey` | Recordings and flow checks |
| Vasilis | Conducts the skeleton, deploys demo-1 | `pay` | `agent` | Checkpoints and deploy |

A teammate works on a branch named `slice/<name>`, touches only the slice's paths and pushes before the wave ends. The conductor merges every branch of the wave, then runs the checkpoint. Red means `extend` once or `rollback`, never a half merge. Lunch is eaten in turns, so no wave stops.

## Tonight, 4 December (prep)

Each line is PASS, FAIL or the owner's action. Nothing here is product code.

- [x] Repository: `hack-the-transaction` stays public, the owner's ruling on 4 December. Our rule asks for a private one, so no key, no recording with personal data and no note we would not show the judges ever goes into it.
- [ ] Starter: `bash ~/Projects/daedalus/hack-init.sh ~/Projects/cosign --name cosign`, then point `origin` at the team repository. Depends on the organisers' answer about code made before the day. If it is not allowed, run it at 10:30 instead (2 minutes).
- [x] Netlify: site `cosign-demo`, built from `master` only (no branch deploys, no previews), secrets set, `hack.live_url` and `hack.deploy` in `daedalus.yml`.
- [ ] Round trip: build, local flow, one draft deploy (a unique URL, not the live site), flow on it. Write the deploy time in `docs/hack/prep.md`.
- [ ] Hosting cost: credit cost of a production deploy from `master`. If each costs credits, set `hack.deploy_every: 3`.
- [ ] Stripe: a test mode secret key in `.env` and on the site.
- [ ] OBP: a consumer key from `apisandbox-portal.openbankproject.com/consumers/register` and a sandbox user. Try DirectLogin once with curl.
- [ ] Claude: without an API key the agent step stays simulated. A Claude subscription has no API key. Owner decides whether to create one with a small limit.
- [ ] Secrets: `PERSON_KEY_SECRET`, `PSEUDONYM_SECRET`, `PASS_TOKEN_SECRET`, each 32 random bytes, in `.env` and on the site.
- [ ] Load forecast: one short rehearsal of `/hack` on the starter, then `usage.mjs` against the weekly limit left.
- [ ] Bring: chargers, a phone hotspot, a display adapter, Touch ID enrolled on the demo laptop.

## The demo script

Seven steps in three minutes. Each starts with a `goto` to its own route and reaches earlier state from seeded data, so it runs alone.

| Id | Route | What the judge sees | Criterion |
| --- | --- | --- | --- |
| 1 | `/problem` | Without Cosign, one tout with 34 accounts buys 68 derby tickets. | Relevance |
| 2 | `/pass` | Maria passes the bank check once, gets one Human Pass and buys one ticket. The shop sees only a pseudonym. | Security and trust |
| 3 | `/agent` | Maria signs a mandate with her passkey. Her agent buys one more ticket inside it. Her cap shows 2 of 2. | Technical execution |
| 4 | `/approval` | The agent tries a €120 ticket. That is over the mandate, so Maria gets an approval request. | Security and trust |
| 5 | `/tout` | The same tout with Cosign on: 34 accounts stop at 2 tickets. One card behind ten Passes is flagged. | Impact and originality |
| 6 | `/transfer` | Maria passes a ticket to a friend at face value. The friend's cap counts it. | Security and trust |
| 7 | `/result` | The result in numbers: tout 68 to 2, Maria 2 of 2, every decision in the audit log. | Demo clarity |

Flow expectations use headings and `data-testid` values, never model text or times:

- Step 1: `[data-testid=tickets-total]` contains `68`.
- Step 2: `[data-testid=pass-status]` contains `Active`, `[data-testid=merchant-view]` contains `Pseudonym`.
- Step 3: `[data-testid=cap]` contains `2 of 2`.
- Step 4: `[data-testid=decision]` contains `Approval requested`.
- Step 5: `[data-testid=tout-tickets]` contains `2`, `[data-testid=card-flag]` contains `Flagged`.
- Step 6: `[data-testid=friend-cap]` contains `1 of 2`.
- Step 7: `[data-testid=result-tout]` contains `68`.

## Seams

Built once by the skeleton. Slices read them and do not change them.

**Routes:** `src/steps/<id>/Step.tsx` for ids 1 to 7, wired in `src/App.tsx`.

**Shared types** in `shared/types.ts`:

```ts
export type Claims = { unique: true; over18: boolean; country: string };
export type Pass = { passId: string; personKey: string; claims: Claims; status: 'active' | 'revoked'; issuedAt: string; credential?: { id: string; publicKey: string; kind: 'passkey' | 'software' } };
export type Mandate = { mandateId: string; passId: string; merchant: string; event: string; maxQty: number; maxPriceCents: number; currency: 'eur'; expiresAt: string };
export type SignedMandate = { mandate: Mandate; assertion: string; kind: 'passkey' | 'software' };
export type Actor = 'person' | 'agent';
export type PurchaseRequest = { passToken: string; merchant: string; event: string; qty: number; priceCents: number; actor: Actor; signed?: SignedMandate; cardToken: string; deviceId: string };
export type Outcome = 'allowed' | 'ask' | 'refused' | 'step_up';
export type Reason = 'ok' | 'bad_pass' | 'bad_signature' | 'expired' | 'outside_mandate' | 'cap_full' | 'shared_card' | 'shared_device';
export type Decision = { outcome: Outcome; reason: Reason; pseudonym: string; used: number; cap: number; paymentId?: string; ticketId?: string };
export type Ticket = { ticketId: string; event: string; holderPassId: string; faceCents: number };
export type AuditEvent = { at: string; pseudonym: string; merchant: string; event: string; actor: Actor; mandateId?: string; outcome: Outcome; reason: Reason };
export type Answer<T> = T & { replayed: boolean; seed: boolean };
```

**Functions** under `netlify/functions/`, each ending in `export const config = { path: '/api/<name>' }`:

| Function | Request | Answer |
| --- | --- | --- |
| `pass` | `POST { name, country, docType, docNumber, birthDate }` | `Answer<{ pass: Pass; passToken: string; obp: { customerId: string; kycStatus: string } }>` |
| `mandate` | `POST SignedMandate` | `Answer<{ valid: boolean; reason: Reason }>` |
| `checkout` | `POST PurchaseRequest` | `Answer<Decision>` |
| `agent` | `POST { prompt, passToken, signed }` | `Answer<{ reply: string; decision?: Decision }>` |
| `tout` | `POST { cosign: boolean }` | `Answer<{ tickets: number; accounts: 34; flagged: number }>` |
| `transfer` | `POST { ticketId, fromPassToken, toPassToken }` | `Answer<Decision>` |
| `audit` | `GET` | `{ items: AuditEvent[] }` |
| `reset` | `POST` | `{ ok: true }`, reseeds Maria, the friend and the event |

**Store:** `server/store.ts` exports `type Store = { get<T>(key: string): Promise<T | null>; set(key: string, value: unknown): Promise<void>; list(prefix: string): Promise<string[]> }` and `getStore(): Store`. Netlify Blobs on the site (`@netlify/blobs`, store `cosign`), a `Map` in `npm run dev` and in tests. Keys: `pass/<passId>`, `person/<personKey>` (the active passId), `used/<pseudonym>`, `mandate-used/<mandateId>`, `card/<fingerprint>` (passIds), `device/<deviceId>` (passIds), `ticket/<ticketId>`, `audit/<iso time>-<n>`.

---

## Task 1: Skeleton (slice `skeleton`, 11:00 to 11:45, conductor with Yigit)

**Files:**
- Create: `shared/types.ts`, `server/store.ts`, `src/steps/1/Step.tsx` to `src/steps/7/Step.tsx`, one function file per row of the table above, `demo/recordings/<name>.seed.json` for each
- Modify: `src/App.tsx` (seven routes, the name Cosign in `Shell`), `index.html` (title), `demo/flow.json` (seven steps, all `"simulated": true`)
- Delete: the transactions kit (`src/kits/TransactionsCard.tsx`, `netlify/functions/transactions.ts`, `server/transactions/`)
- Test: `server/store.test.ts`

**Interfaces:**
- Produces: the types, routes, function names and answer shapes in Seams; `getStore()`.

- [ ] Step 1: `server/store.test.ts`: `set('a', 1)` then `get('a')` returns `1`; `list('pass/')` returns only keys with that prefix. Run `npm test`, expect FAIL.
- [ ] Step 2: implement `server/store.ts` with the `Map` backend and the Blobs backend chosen by `process.env.NETLIFY`. Run `npm test`, expect PASS.
- [ ] Step 3: each function answers its seed recording through `withFallback` with `DEMO_FORCE_REPLAY` semantics, so every step shows data and the `Simulated` badge.
- [ ] Step 4: each step screen shows its sentence as the heading, the data the flow expects and the badge. Yigit's layout: one column at 1440, numbers in 48 px, the badge top right.
- [ ] Step 5: `node .daedalus/scripts/hack.mjs checkpoint`. Expect PASS, tag `demo-1`, live on `cosign-demo.netlify.app` from `master`.

## Task 2: Payments with the card fingerprint (slice `pay`, wave 1, Vasilis)

**Files:**
- Modify: `server/pay.ts`
- Test: `server/pay.test.ts`

**Interfaces:**
- Consumes: `assertTestKey`, `withFallback` from the starter.
- Produces: `cardFingerprint(cardToken: string, deps: PayDeps): Promise<string>` and `chargeTicket(input: { cardToken: string; amountCents: number; description: string }, deps: PayDeps): Promise<{ paymentId: string; status: string; fingerprint: string }>`.

- [ ] Step 1: tests with a fake client: `cardFingerprint('tok_visa')` returns the fake card's fingerprint; `chargeTicket` creates a PaymentIntent with `confirm: true` on the PaymentMethod it made and returns `status: 'succeeded'`; a key without `sk_test_` throws `test mode keys only` before any call. Run, expect FAIL.
- [ ] Step 2: `cardFingerprint` calls `paymentMethods.create({ type: 'card', card: { token } })` and returns `card.fingerprint`. `chargeTicket` reuses that PaymentMethod. Test tokens: Maria `tok_mastercard`, the friend `tok_amex`, the tout `tok_visa` on every Pass.
- [ ] Step 3: run `npm test`, expect PASS. Run one live charge in `npm run dev` so the recording is written.
- [ ] Step 4: hand back to the conductor: steps touched none, recording `pay.<key>.json` written.

## Task 3: Identity and the Human Pass (slice `identity`, wave 1, Φάμπιαν)

**Files:**
- Create: `server/identity/obp.ts`, `server/identity/pass.ts`
- Modify: `netlify/functions/pass.ts`, `src/steps/2/Step.tsx`
- Test: `server/identity/pass.test.ts`, `server/identity/obp.test.ts`

**Interfaces:**
- Consumes: `Store`, `withFallback`.
- Produces: `personKey(input: { country: string; docType: string; docNumber: string }, secret: string): string`; `issuePass(store: Store, key: string, claims: Claims): Promise<Pass>`; `signPassToken(pass: Pass, secret: string): Promise<string>`; `verifyPassToken(token: string, secret: string): Promise<Pass>`; `obpVerify(input, env): Promise<{ customerId: string; kycStatus: string }>`.

- [ ] Step 1: tests. `personKey({ country: 'IT', docType: 'id', docNumber: 'ca 12345 ab' })` equals `personKey({ country: 'it', docType: 'ID', docNumber: 'CA12345AB' })` (review focus 2). `issuePass` twice with one key leaves one `active` Pass and one `revoked`. `verifyPassToken` rejects a token signed with another secret and a revoked Pass. With the OBP call throwing and a recording present, `obpVerify` answers with `replayed: true` (review focus 5). Run, expect FAIL.
- [ ] Step 2: `personKey` is HMAC-SHA256 over `country|docType|docNumber`, upper case, spaces and dashes removed, hex output.
- [ ] Step 3: `obpVerify` runs, in order: `POST /my/logins/direct` with the header `DirectLogin: username=…,password=…,consumer_key=…`; `POST /obp/v5.1.0/banks/BANK_ID/customers`; `PUT …/customers/CUSTOMER_ID/kyc_documents/ID`; `PUT …/kyc_check/ID`; `PUT …/kyc_statuses`. Each through `withFallback('obp-<call>', …, { key })`. A document already seen skips OBP and returns the stored result, which is also what the issuer would do for the tout's 33 repeats.
- [ ] Step 4: `signPassToken` uses `jose` HS256 with a 2 hour expiry. The token carries `passId` only, never the person key.
- [ ] Step 5: the step 2 screen enrols Maria from seeded data, then calls `checkout` for one ticket. It shows the Pass as `Active`, the claims and a "merchant view" box with the pseudonym only.
- [ ] Step 6: run `npm test`, expect PASS. Run step 2 live once so the OBP recordings are written. If the organisers gave no roles, the step stays simulated and the ruling says why.

## Task 4: The checkout (slice `checkout`, wave 1, Ali)

**Files:**
- Create: `server/checkout/pseudonym.ts`, `server/checkout/cap.ts`, `server/checkout/risk.ts`, `server/checkout/decide.ts`, `server/checkout/audit.ts`
- Modify: `netlify/functions/checkout.ts`, `netlify/functions/audit.ts`
- Test: `server/checkout/decide.test.ts`

**Interfaces:**
- Consumes: `verifyPassToken`, `chargeTicket`, `cardFingerprint`, `verifyMandate` (task 6; until it lands, a stub that accepts `kind: 'software'`).
- Produces: `pseudonym(personKey: string, merchant: string, event: string, secret: string): string`; `decide(req: PurchaseRequest, deps: CheckoutDeps): Promise<Decision>` where `CheckoutDeps = { store: Store; secrets: { pass: string; pseudonym: string }; pay: PayDeps; now: () => Date }`.

- [ ] Step 1: tests, each on a fresh `Map` store:
  - two pseudonyms for one person differ between `inter-tickets` and `milan-tickets`;
  - Maria buys 1, her agent buys 1, a third purchase returns `{ outcome: 'refused', reason: 'cap_full', used: 2, cap: 2 }`;
  - Maria enrols again after buying 2 and still gets `cap_full` (review focus 1);
  - a fourth Pass paying with `tok_visa` after three others did returns `{ outcome: 'step_up', reason: 'shared_card' }`;
  - every call, allowed or not, adds one `AuditEvent` with the pseudonym and no name.
  Run, expect FAIL.
- [ ] Step 2: `pseudonym` is HMAC-SHA256 of `personKey|merchant|event` with `PSEUDONYM_SECRET`, first 16 hex characters, shown as `ps_<hex>`.
- [ ] Step 3: `decide` checks in this order and stops at the first failure: pass token, mandate signature and expiry (agent only), quantity and price inside the mandate (`ask` with `outside_mandate`), cap, card and device risk, then `chargeTicket`, then the ticket, then the audit event. Nothing is charged before every check passes.
- [ ] Step 4: run `npm test`, expect PASS. Hand back.

## Task 5: Mandate rules (part of slice `checkout`)

**Files:**
- Create: `server/checkout/mandate.ts`
- Test: `server/checkout/mandate.test.ts`

**Interfaces:**
- Produces: `withinMandate(m: Mandate, req: Pick<PurchaseRequest, 'merchant' | 'event' | 'qty' | 'priceCents'>, usedQty: number): { ok: true } | { ok: false; reason: 'outside_mandate' | 'expired' }`.

- [ ] Step 1: tests: €80 limit with €60 is `ok`; €120 is `outside_mandate`; another event is `outside_mandate`; an expired mandate is `expired`; `maxQty: 1` with `usedQty: 1` is `outside_mandate` (review focus 3). Run, expect FAIL.
- [ ] Step 2: implement. `decide` reads and bumps `mandate-used/<mandateId>`.
- [ ] Step 3: run, expect PASS.

## Task 6: Passkey signing (slice `passkey`, wave 2, Φάμπιαν)

**Files:**
- Create: `server/checkout/signature.ts`, `src/lib/passkey.ts`
- Modify: `netlify/functions/mandate.ts`, `netlify/functions/pass.ts` (register the credential), `src/steps/3/Step.tsx`, `src/steps/4/Step.tsx`
- Test: `server/checkout/signature.test.ts`

**Interfaces:**
- Produces: `challengeOf(m: Mandate): string` (base64url SHA-256 of the mandate's keys in a fixed order); `verifyMandate(s: SignedMandate, pass: Pass, rpID: string, origin: string): Promise<{ ok: boolean; reason?: 'bad_signature' }>`; in the browser `signMandate(m: Mandate): Promise<SignedMandate>`.

- [ ] Step 1: tests: a software key signs a mandate and `verifyMandate` accepts it; the same assertion on a mandate with a higher price is `bad_signature`; a mandate signed by another key is `bad_signature`. Run, expect FAIL.
- [ ] Step 2: with a passkey, `signMandate` calls `startAuthentication` with `challengeOf(m)`; the server verifies with `verifyAuthenticationResponse`, `rpID` from the request host. With no `PublicKeyCredential` (headless flow, a judge's laptop) it signs with an ECDSA P-256 key from WebCrypto kept in `localStorage`. The screen then shows `Simulated` next to "passkey" (review focus 4).
- [ ] Step 3: run, expect PASS. On the demo laptop sign once with Touch ID on the live URL.

## Task 7: The agent (slice `agent`, wave 2, Vasilis)

**Files:**
- Modify: `server/agent/tools.ts` (replace `find_product` with `buy_ticket`), `netlify/functions/agent.ts`, `src/steps/3/Step.tsx` (agent panel only)
- Test: `server/agent/tools.test.ts`

**Interfaces:**
- Consumes: `decide`.
- Produces: tool `buy_ticket { event: string; qty: number; maxPriceCents: number }` that calls `decide` with `actor: 'agent'` and the signed mandate from the request.

- [ ] Step 1: tests: the tool on €60 returns `allowed`; on €120 returns `ask` with `outside_mandate`; with no mandate returns `refused` with `bad_signature`. Run, expect FAIL.
- [ ] Step 2: implement. The prompt on screen is Maria's sentence: "one more ticket for the derby, up to €80".
- [ ] Step 3: with `ANTHROPIC_API_KEY` set, run step 3 once live so the recording is written. Without a key the step answers from its seed and stays simulated.

## Task 8: The tout (slice `tout`, wave 2, Ali)

**Files:**
- Create: `server/tout/run.ts`
- Modify: `netlify/functions/tout.ts`, `src/steps/1/Step.tsx`, `src/steps/5/Step.tsx`
- Test: `server/tout/run.test.ts`

**Interfaces:**
- Produces: `runTout(deps: CheckoutDeps, opts: { cosign: boolean }): Promise<{ tickets: number; accounts: 34; flagged: number }>`.

- [ ] Step 1: tests: `cosign: false` gives `tickets: 68` (2 per account, no person check); `cosign: true` gives `tickets: 2` (34 accounts, one document, one person) and `flagged >= 1` for ten Passes made from ten made up documents all paying with `tok_visa`. Run, expect FAIL.
- [ ] Step 2: with Cosign off the script skips `decide` and counts a plain per account limit. With it on, each account enrols through `issuePass` (OBP skipped for a known document) and buys through `decide`. 500 IPs are a label: Cosign never reads the IP.
- [ ] Step 3: the screens show a counter that climbs to 68 (step 1) or stops at 2 (step 5). Step 5 also shows the flag.
- [ ] Step 4: run, expect PASS.

## Task 9: Result and audit (slice `result`, wave 3, Yigit with a hacker)

**Files:**
- Modify: `src/steps/7/Step.tsx`, `netlify/functions/audit.ts`

- [ ] Step 1: three numbers in 64 px: tout 68 to 2, Maria 2 of 2, decisions logged. Below, the audit table: time, pseudonym, actor, outcome, reason. No names anywhere.
- [ ] Step 2: the flow for step 7 passes on the dev server.

## Task 10: Transfer (slice `transfer`, wave 3, Ali, first on the cut list)

**Files:**
- Create: `server/checkout/transfer.ts`
- Modify: `netlify/functions/transfer.ts`, `src/steps/6/Step.tsx`
- Test: `server/checkout/transfer.test.ts`

**Interfaces:**
- Produces: `transfer(ticketId: string, fromToken: string, toToken: string, deps: CheckoutDeps): Promise<Decision>`.

- [ ] Step 1: tests: a ticket moves at face value and the friend's `used` goes to 1; a friend at 2 of 2 gets `cap_full` and the ticket stays with Maria; a price above face value is refused. Run, expect FAIL.
- [ ] Step 2: implement. The QR shows only after `signMandate` succeeds on the friend's side.
- [ ] Step 3: run, expect PASS. If wave 3 runs late, the step becomes a static screen with the badge and the pitch says it in one sentence.

## Cut list, in order

1. Transfer (step 6): the demo loses the answer to "what about resale". The pitch keeps one sentence on it.
2. Device signal: the card flag alone shows bought identities.
3. Live agent: without a key the agent answers from its seed with the badge.
4. Live OBP: without roles, step 2 answers from recordings with the badge.

## Simulated in this demo (expected, rebuilt from `demo/flow.json` at the freeze)

- The tout's accounts, IPs and documents are made up. Cosign never reads IPs.
- Payments run on Stripe test mode. No money moves.
- The agent, unless an API key is set on the day.
- The passkey on any browser without one, where a software key signs.
- OBP, if the organisers give no roles to create customers and KYC records.

## Rulings made tonight

- Stack: the Daedalus hackathon starter, not Next.js. It already has the fallback, the badges, the Stripe and agent kits and the deploy loop.
- State: Netlify Blobs, because functions keep no memory between calls. A `Map` in development and tests.
- Pseudonym from the person key, not the Pass, so a new Pass never resets a cap.
- Seven steps, not five: the brief's demos plus the problem (step 1) and the result (step 7), as our demo rule asks.
- Separate test cards per person, because Stripe gives one test card number one fingerprint.
- One conductor and one checkpoint, so four people never tag a half built tree.
- The repository stays public (owner, 4 December). The secrets scan at every checkpoint matters twice as much.
- Branches `master` and `development` (owner, 5 December): everyone pushes to `development` and only the owner updates `master`. The live site builds only from `master`.

## Estimate: time, cost and what can be ready before the day

Times are focused hours for one person working with Claude Code, measured against this evening's session (about 5 hours of Opus document work cost about $15 at API prices). Code with tests runs about twice that rate.

| Task | Time | Can be prepared tonight | External risk it removes |
| --- | --- | --- | --- |
| 1 Skeleton: types, store, seeds | 20 min (screens: 60 min, Yigit) | Types, store and seeds yes. Screens wait for Yigit's design. | None |
| 2 Stripe fingerprint and charge | 30 min | Yes, with a test key | How Stripe test fingerprints behave |
| 3 Person key, Pass, token | 30 min | Yes, pure code | None |
| 3 OBP client and KYC calls | 45 to 60 min | Yes, against the sandbox | The biggest one: roles, auth and response shapes |
| 4 and 5 Checkout and mandate rules | 60 to 75 min | Yes, pure code | None, but it is the heart of the demo |
| 6 Passkey and software key | 60 min | Partly: the software key and the verify. Touch ID needs the live URL. | WebAuthn on the live host |
| 7 Agent tool | 20 min | Yes. Live answers need an API key. | None |
| 8 Tout | 30 min | Yes | None |
| 9 Result screen | 30 min | No, it follows the design | None |
| 10 Transfer | 30 min | Yes | None |
| Prep: Netlify site, round trip, deploy time | 30 min | Yes, and our rules ask for it | Deploy and site variables |

All of it is about 7 hours. Tonight leaves about 3, so the order is by risk removed: OBP client (1 hour), Stripe (30 min), checkout core with mandate rules (75 min), person key and Pass (30 min). Passkey, tout, transfer, agent and screens wait for the day, where the waves above have room for them.

**Money:**

- Stripe test mode and the OBP sandbox cost nothing.
- Netlify: the day needs about 10 to 15 draft deploys. The prep round trip measures what one costs in credits.
- Claude API for the live agent: one agent run is about 10,000 input and 1,000 output tokens, a few cents on Opus and less on Sonnet or Haiku. A $10 spend limit covers the day many times over.
- Claude Code: tonight's 3 hours of code are about $25 to $35 at API prices. The day, with up to three hackers for 7 hours, is several times that. The load forecast in prep gives the real number against the weekly limit.

**Code written before the day.** Keeping it uncommitted does not change whether it was written before the event. If the rules forbid it, tonight's code is a spike: we learn the OBP and Stripe calls, keep the notes and write the code again on the day, which then takes half the time. If the rules allow it or say nothing, we use it and say so in the README under "Prepared before the event". The organisers' answer at 09:00 decides which.
