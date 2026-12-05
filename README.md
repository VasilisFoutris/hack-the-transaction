# Cosign

One person, one fair share of tickets, even when an AI agent buys for them.

Cosign gives each person a Human Pass after one bank identity check. Shops see only a pseudonym, never a name. A cap per person holds across every account, every Pass and every agent the person uses. An agent can buy only within a mandate the person signed with a passkey. Anything outside it comes back to the person for approval.

Built for Hack The Transaction, Milan, 5 December 2026.

## The demo

Seven steps, each with its own page:

1. `/problem`: without Cosign, one scalper with 34 accounts buys 68 derby tickets.
2. `/pass`: Maria passes the bank check once, gets one Human Pass and buys one ticket. The shop sees only a pseudonym.
3. `/agent`: Maria signs a mandate with her passkey. Her agent buys one more ticket within it. Her cap shows 2 of 2.
4. `/approval`: the agent tries a €120 ticket. That is more than her mandate allows, so Maria gets an approval request.
5. `/scalper`: the same scalper with Cosign on. 34 accounts stop at 2 tickets. One card shared by ten Passes is flagged.
6. `/transfer`: Maria passes a ticket to a friend at face value. It now counts against his cap.
7. `/result`: scalper 68 to 2, Maria 2 of 2, every decision in the audit log.

Each page sets up the state it needs, so any step runs on its own. The arrow keys move between steps.

## Run it

    npm install
    npm run dev        # http://localhost:5173, the functions answer under /api
    npm test
    npm run typecheck
    npm run build

Copy `.env.example` to `.env` to add keys. The file is ignored by git. Only test mode keys belong here.

## How it works

- **Human Pass** (`server/identity/`): the bank check runs on the Open Bank Project sandbox. The person logs in to their bank. The bank then shows the account they hold there. The person key is an HMAC of the identity document, so the same person always gets the same key. A new Pass revokes the old one.
- **Checkout** (`server/checkout/decide.ts`): checks the Pass, the agent's signed mandate, the cap per person and event, then card and device risk. Only then does it charge. Every decision goes to the audit log with a pseudonym and no name.
- **Pseudonyms**: an HMAC of the person key, the shop and the event. Two shops never see the same value for one person.
- **Mandates** (`server/checkout/signature.ts`, `src/lib/passkey.ts`): signed with a passkey through WebAuthn. A browser with no passkey signs with a software key and the page says so.
- **Payments** (`server/pay.ts`): Stripe test mode. The card fingerprint flags one card used by many Passes.
- **Agent** (`server/agent/`): a Claude tool loop with one tool, `buy_ticket`, which goes through the same checkout as a person.
- **State**: Netlify Blobs on the site, memory in development and tests.

## Branches

- `development` is where everyone pushes. Work on a branch named `slice/<name>` and merge it into `development`.
- `master` is what the live demo builds from. Only the repository owner can update it.

## Recordings

Every call to the Open Bank Project, Stripe and Claude goes through `server/fallback.ts`. A good answer is saved under `demo/recordings/`. When a call fails or runs long, the page answers from the recording and shows `Replayed`. A recording written by hand shows `Simulated`.

## Simulated in this demo

- The scalper's accounts, IPs and documents are made up. Cosign never reads IPs.
- Payments run on Stripe test mode with test cards. No money moves.
- The agent, unless an Anthropic API key is set.
- The passkey on any browser without one, where a software key signs.
- In the bank check, one Open Bank Project sandbox user stands in for Maria.

## Prepared before the event

This version was built the night before the event, from the plan in `docs/hack/plan.md`. The team builds on it during the day.
