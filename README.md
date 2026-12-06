<p align="center">
  <img src="public/assets/logo/cosign-wordmark-blue.png" alt="cosign" width="320">
</p>

<p align="center">
  Say goodbye to AI scalpers and hello to agentic shopping signed by a real person
</p>

<p align="center">
  <a href="https://cosign-demo.netlify.app">Live demo</a> &nbsp;|&nbsp;
  <a href="#the-demo-in-seven-steps">Seven steps</a> &nbsp;|&nbsp;
  <a href="#how-verification-works">How verification works</a> &nbsp;|&nbsp;
  <a href="#for-shops-the-fair-share-api">For shops</a> &nbsp;|&nbsp;
  <a href="#how-cosign-makes-money">Business model</a> &nbsp;|&nbsp;
  <a href="#for-reviewers-and-ai-agents">For reviewers</a>
</p>

<p align="center">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-0A5DFE?logo=react&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-0A5DFE?logo=typescript&logoColor=white">
  <img alt="Vite 8" src="https://img.shields.io/badge/Vite-8-0A5DFE?logo=vite&logoColor=white">
  <img alt="Tailwind CSS 4" src="https://img.shields.io/badge/Tailwind_CSS-4-0A5DFE?logo=tailwindcss&logoColor=white">
  <img alt="Netlify Functions and Blobs" src="https://img.shields.io/badge/Netlify-Functions_and_Blobs-0A5DFE?logo=netlify&logoColor=white">
  <img alt="Stripe test mode" src="https://img.shields.io/badge/Stripe-test_mode-0A5DFE?logo=stripe&logoColor=white">
  <img alt="WebAuthn passkeys" src="https://img.shields.io/badge/WebAuthn-passkeys-0A5DFE?logo=webauthn&logoColor=white">
  <img alt="OpenID Connect" src="https://img.shields.io/badge/OpenID_Connect-PKCE_and_ES256-0A5DFE?logo=openid&logoColor=white">
  <img alt="Claude agent" src="https://img.shields.io/badge/Claude-agent-0A5DFE?logo=anthropic&logoColor=white">
  <img alt="Vitest" src="https://img.shields.io/badge/tests-Vitest-0A5DFE?logo=vitest&logoColor=white">
</p>

---

Cosign is a checkout check that binds every ticket purchase to one verified person, even when an AI agent does the buying.

A person passes one bank check and gets a **Human Pass**. From then on every shop sees a code instead of their name and holds them to **2 tickets per match across every account, shop and agent** they use. Their agent buys only within a limit they signed with a passkey. Anything above it comes back to them for approval.

One scalper with 34 accounts used to empty a section of 68 seats. With Cosign he ends with 2.

Built for Hack The Transaction in Milan on 5 December 2026.

## Why it matters

| Today | With Cosign |
| --- | --- |
| A shop counts accounts, so 34 accounts buy 34 times the limit | The limit counts people, so 34 accounts of one person share 2 tickets |
| A CAPTCHA stops the scalper's bots and the fan's own AI agent alike | A fan's agent buys within a limit the fan signed, while a bot without a Pass never reaches the card |
| An ID upload hands every shop a copy of the fan's document | The bank checks the person once and shops only ever see a code |
| One card behind dozens of accounts goes unnoticed | A card shared by several Passes is flagged and the rest must prove who they are |

## How verification works

Verification happens in three moments, each one simple for the person.

```mermaid
sequenceDiagram
    autonumber
    actor Maria
    participant Bank as Open Bank Project sandbox
    participant Cosign
    participant Agent as Her AI agent
    participant Shop as Ticket shop
    participant Stripe as Stripe test mode

    rect rgb(240, 245, 255)
    Note over Maria,Cosign: Once, she proves she is a real person
    Maria->>Cosign: Starts the bank check
    Cosign->>Bank: DirectLogin as Maria at her bank
    Cosign->>Bank: GET /my/accounts, her own account at the bank
    Bank-->>Cosign: The account holder is real
    Cosign-->>Maria: A Human Pass and a passkey on her phone, with no name stored
    end

    rect rgb(240, 245, 255)
    Note over Maria,Agent: When she delegates, she signs a limit
    Maria->>Cosign: Signs up to €80 for 1 ticket within 1 hour with Touch ID
    Cosign-->>Agent: A mandate only Maria could have signed
    end

    rect rgb(240, 245, 255)
    Note over Agent,Stripe: At every checkout, three checks run before any card is charged
    Agent->>Shop: Buy 1 derby seat at €60
    Shop->>Cosign: Check this purchase
    Cosign->>Stripe: Read the card fingerprint from the PaymentMethod
    Cosign->>Cosign: A real person? Within the signed limit? Within 2 per person? A card shared by many Passes?
    Cosign->>Stripe: PaymentIntent, confirmed only after every check passes
    Stripe-->>Cosign: Paid €60
    Cosign-->>Shop: Allowed and paid, or Maria decides, or Refused
    end
```

### The checkout decision at a glance

```mermaid
flowchart LR
    R[A purchase request<br/>from a person or an agent] --> H{A real person<br/>with a Human Pass?}
    H -- no --> X[Refused<br/>the card is never touched]
    H -- yes --> L{Within the limit<br/>the person signed?}
    L -- no --> Q[Maria decides<br/>approve or decline with a passkey]
    L -- yes --> C{Within 2 tickets<br/>per person?}
    C -- no --> X
    C -- yes --> OK[Allowed<br/>only now is the card charged]
```

A seat above her limit, such as one at €120, gives **Maria decides**. She gets a notification and approves or declines with her passkey. Nothing is charged until she does.

## The demo in seven steps

Every step is its own page and sets up the state it needs, so any step runs on its own. The arrow keys move between steps.

| Step | Page | What happens |
| --- | --- | --- |
| 1 | `/problem` | Without Cosign one scalper with 34 accounts buys all 68 derby tickets |
| 2 | `/pass` | Maria passes one bank check, gets her Human Pass and buys a ticket while the shop sees a code instead of her name |
| 3 | `/agent` | Maria signs a limit with her passkey and her agent buys her second ticket within it |
| 4 | `/approval` | A €120 seat is over her limit, so the agent has to ask Maria first |
| 5 | `/scalper` | With Cosign on, the 34 accounts stop at 2 tickets and the shared card is flagged |
| 6 | `/transfer` | Maria gives Luca a ticket at face value and it counts against his cap |
| 7 | `/result` | The scalper ends with 2 tickets instead of 68 and every decision is in the audit log |

The landing page at `/` tells the same story in a minute. A section of 68 seats empties as the scalper buys, then fills again with fans once Cosign is on. A live checkout runs the three checks for four buyers. Maria's phone asks her to approve a seat over her limit. A ring shows the ticket sellers and shop platforms Cosign is built to plug into. Those integrations are planned rather than built, as the page says.

Shops can also offer **Sign in with Cosign**, an OpenID Connect provider that gives each shop a different subject for the same person.

## For shops: the fair-share API

A shop's server calls Cosign before and after it charges the card. The shop keeps its own payment provider. Every call carries the shop's client ID and secret. Every answer is allowed, ask or refused with a reason, never the person's name, count or cap.

```mermaid
sequenceDiagram
    participant Shop as Shop server
    participant Cosign
    participant PSP as Shop's payment provider

    Shop->>Cosign: reserve 1 ticket at €60 with an ID token or a signed mandate
    Cosign-->>Shop: allowed, the ticket is held for 10 minutes
    Shop->>PSP: charge the card
    alt the payment goes through
        Shop->>Cosign: confirm
        Cosign-->>Shop: confirmed, one audit event with quantity and face value
    else the payment fails
        Shop->>Cosign: release
        Cosign-->>Shop: released, the ticket goes back to the cap
    end
```

Two shops that reserve for the same person at the same moment cannot both pass the cap. Holds live in one record per person and event, written only if nobody else wrote in between. The person-facing checkout counts those holds too. The calls, with an example of each, are in [`docs/hack/fair-share-api.md`](docs/hack/fair-share-api.md).

## How Cosign makes money

The event organiser pays a small fee for every ticket sold through a Cosign check. Fans and shops pay nothing.

```mermaid
flowchart LR
    A[Every checkout decision<br/>in the audit log] --> B{A completed sale?}
    B -- yes --> C[Billed<br/>€0.30 a ticket or 1% of face value,<br/>whichever is more]
    B -- "no: refused, asked or transferred" --> D[Never billed<br/>shown as attempts blocked]
    C --> E[One bill after the event]
    E --> S[Stripe test mode<br/>one off-session PaymentIntent<br/>on the card saved with a SetupIntent]
```

A €60 ticket costs the organiser €0.60. The demo page `/organiser`, linked from step 7, registers a demo organiser with a Stripe test card, closes the derby and shows the bill. Closing it again shows the same bill and charges nothing more.

## Architecture

```mermaid
flowchart LR
    subgraph People
      F[Fan with a passkey]
      A[Fan's AI agent]
    end
    subgraph Shops
      S1[Inter Tickets]
      S2[Milan Store]
    end
    subgraph Cosign["cosign on Netlify Functions"]
      P[Human Pass<br/>server/identity]
      O[Sign in with Cosign<br/>/oidc/*]
      C[Checkout check<br/>server/checkout/decide.ts]
      K[(Netlify Blobs<br/>passes, caps, holds, audit)]
    end
    B[Open Bank Project sandbox<br/>DirectLogin, then the account check]
    ST[Stripe test mode<br/>PaymentIntents, card fingerprints,<br/>the organiser's saved card]
    CL[Claude]

    F -- bank check --> P -- DirectLogin and /my/accounts --> B
    F -- signs the limit --> C
    A -- buy_ticket --> C
    A -. tool loop .- CL
    S1 & S2 -- ID token --> O
    S1 & S2 -- reserve and confirm --> FS[Fair-share API<br/>server/fairshare]
    FS --> K
    S1 & S2 -- check before charge --> C
    C --> K
    C -- fingerprint, then charge after Allowed --> ST
    BL[Organiser bill<br/>server/billing] -- SetupIntent, then one off-session charge --> ST
    K --> BL
```

## Tech stack

| Layer | What we use | Why |
| --- | --- | --- |
| App | React 19, TypeScript, Vite 8, Tailwind CSS 4 | One codebase for the landing, the seven steps and the shop pages |
| Server | Netlify Functions and Netlify Blobs | One checkout for people and agents, with no database to run |
| Bank check | Open Bank Project sandbox API v5.1.0, DirectLogin and the account check at the bank, HMAC-SHA256 person keys | The bank vouches for the person and Cosign keeps a key instead of the document |
| Passkeys | WebAuthn through SimpleWebAuthn, verified on the server | Only the person can sign a limit or approve a purchase |
| Sign in with Cosign | OpenID Connect with PKCE, ES256 ID tokens signed with jose, pairwise subjects | Shops log people in without being able to match them across shops |
| Payments | Stripe test mode with PaymentIntents, card fingerprints across Passes and a saved card for the organiser's bill | The charge comes after the checks, and one card behind many Passes stands out |
| Agent | Claude with one tool, `buy_ticket`, and recorded answers offline | The agent goes through the same checkout as a person |
| Quality | 155 Vitest tests, browser flows for every step, copy checked on every screen | The demo runs the same way every time |

## Privacy and security by design

- Cosign's records hold no names. The person key is an HMAC-SHA256 of country, document type and number with a server secret, so the same person always gets the same key while the document itself is never stored (`server/identity/pass.ts`).
- Each shop sees its own code for a person: `ps_` followed by an HMAC of the person key, the shop and the event. Two shops cannot join their records (`server/checkout/pseudonym.ts`).
- The cap counts on an HMAC of the person key and the event with no shop in it, which is why it holds across all shops. No shop ever sees that key (`server/checkout/cap.ts`).
- Enrolling again revokes the old Pass but keeps the same person key, so a new Pass never resets the cap.
- A mandate counts only with the person's passkey signature and only inside its time window and amount (`server/checkout/signature.ts`, `server/checkout/mandate.ts`).
- Stripe is called only after every check passes, so a refused or pending purchase never touches the card (`server/checkout/decide.ts`).
- `assertTestKey` refuses any Stripe key that is not a test key (`server/pay.ts`).
- A shop learns allowed, ask or refused with a reason, never the person's name, count or cap.

## For reviewers and AI agents

Start here to check the claims above. Each one maps to code and a test.

| Claim | Code | Test |
| --- | --- | --- |
| One person gets one key, however the document number is spelled | `server/identity/pass.ts` | `server/identity/pass.test.ts` |
| The cap holds across shops, accounts and agents | `server/checkout/cap.ts`, `server/checkout/decide.ts` | `server/checkout/decide.test.ts` |
| An agent cannot go past the signed mandate | `server/checkout/mandate.ts`, `server/checkout/signature.ts` | `server/checkout/mandate.test.ts`, `server/checkout/signature.test.ts` |
| Held tickets count against the cap | `server/checkout/hold.ts` | `server/checkout/hold.test.ts` |
| A transfer moves at face value and counts for the receiver | `server/checkout/transfer.ts` | `server/checkout/transfer.test.ts` |
| Sign in with Cosign issues a subject per shop and requires PKCE | `server/identity/oidc.ts`, `netlify/functions/oidc.ts` | `server/identity/oidc.test.ts` |
| The scalper simulation ends at 2 tickets | `server/scalper/run.ts` | `server/scalper/run.test.ts` |
| Two shops reserving at once cannot both pass the cap, and the person checkout counts their holds | `server/fairshare/fairshare.ts`, `server/store.ts` | `server/fairshare/fairshare.test.ts` |
| Only completed sales are billed and closing twice charges once | `server/billing/fee.ts`, `server/billing/close.ts` | `server/billing/billing.test.ts` |
| A failed external call replays a recording and says so | `server/fallback.ts` | `server/fallback.test.ts` |

### Repository map

| Path | What it holds |
| --- | --- |
| `src/landing/` | The landing page with the live stand, the checkout demo and the platform ring |
| `src/steps/1` to `src/steps/7` | The seven demo steps, one folder each |
| `src/signin/` | The consent screen of Sign in with Cosign |
| `server/identity/` | Bank check, Human Pass and the OpenID Connect provider |
| `server/checkout/` | The decision, caps, holds, mandates, risk, codes per shop, audit log and transfers |
| `server/fairshare/` | The shop API with holds, confirm, release and approvals |
| `server/billing/` | The fee rule, organiser registration and the billing run |
| `src/organiser/` | The organiser's page with the bill |
| `server/agent/` | The Claude tool loop and its one tool |
| `server/scalper/` | The simulated scalper run |
| `server/pay.ts` | Stripe test mode payments and card fingerprints |
| `netlify/functions/` | One function per API route |
| `shared/types.ts` | Types and demo constants shared by the app and the server |
| `demo/flow.json`, `demo/recordings/` | The browser flow of the seven steps and the recorded answers |

### API

| Route | Purpose |
| --- | --- |
| `POST /api/pass` | Bank check and Human Pass |
| `POST /api/mandate`, `POST /api/mandate/cancel` | Sign or cancel a limit for the agent |
| `POST /api/checkout` | The three checks and, only after them, the charge |
| `POST /api/agent` | Ask the agent to buy |
| `POST /api/transfer` | Pass a ticket on at face value |
| `POST /api/scalper` | Run the scalper simulation |
| `GET /api/audit` | The audit log, with codes instead of names |
| `/oidc/*` | Sign in with Cosign discovery, keys, authorize and token |
| `POST /api/fair-share/reserve`, `/confirm`, `/release` | The shop API, a hold before the charge and a confirm or release after it |
| `GET /api/fair-share/approval/:id` | The state of a purchase the person has to approve |
| `GET /api/organiser`, `POST /api/organiser` | Register the organiser, close the event and read the bill |
| `POST /api/reset` | Reset the demo scene |

## Run it

```bash
npm install
npm run dev          # http://localhost:5173, the functions answer under /api
npm test             # Vitest
npm run typecheck
npm run build
```

Copy `.env.example` to `.env` to add keys. Git ignores the file and only test mode keys belong in it. Without keys every external call replays its recording, so the demo still runs.

## Recordings and what is simulated

Every call to the Open Bank Project, Stripe and Claude goes through `server/fallback.ts`. A good answer is saved under `demo/recordings/`. When a call fails or runs long, the page answers from the recording and shows `Replayed`. A recording written by hand shows `Simulated`.

- The scalper's accounts, IPs and documents are made up. Cosign never reads IPs.
- Payments run in Stripe test mode with test cards, so no money moves.
- The Open Bank Project sandbox gives no identity roles, so the bank login proves the account while the demo supplies the document fields a real bank would hold. One sandbox user stands in for Maria.
- The agent uses recorded answers unless an Anthropic API key is set.
- On a browser with no passkey a software key signs and the page says so.

## Branches

- `development` is where everyone pushes. Work on a branch named `slice/<name>` and merge it into `development`.
- `master` is what the live demo builds from. Only the repository owner can update it.

## Prepared before the event

The first version was built the night before the event from the plan in `docs/hack/plan.md`. The team built on it during the day.

## Licence

Copyright (c) 2026 the cosign authors. All rights reserved. No part of this repository may be used, copied or distributed without the authors' written permission. See [LICENSE](LICENSE).
