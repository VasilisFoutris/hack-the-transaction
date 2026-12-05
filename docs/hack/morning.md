# Good morning: Cosign state on 5 December

All seven demo steps work, locally and on Netlify. Everything is in `~/Projects/cosign`, uncommitted. Nothing was pushed and the team repository holds no code yet.

## What works

- 114 tests pass. Typecheck and build are clean.
- The demo flow passes 7 of 7 at 1440, on `npm run dev` and on a Netlify draft deploy with Blobs (34 seconds for the whole flow).
- A draft deploy takes 19 seconds. The account is on the Pro plan.
- Every step sets up its own state, so any step runs on its own. The arrow keys move between steps.

## Real and simulated tonight

| Part | Tonight | What makes it real |
| --- | --- | --- |
| Pass, cap, pseudonym, checkout rules, audit log | Real | Nothing |
| Mandate signature | Real with a software key. Touch ID on the live site | Register once with Touch ID on https://cosign-demo.netlify.app |
| Stripe charge and card fingerprint | Seeds, badge `Simulated` | A new test key (the CLI key had expired) |
| Open Bank Project check | Seeds, badge `Simulated` | Credentials and roles, see below |
| Agent | Scripted, but the decision is real. Badge `Simulated` | An Anthropic API key |
| Tout | Always simulated, by design | Nothing |

## Your list, in order

1. **Stripe key (5 min).** Create a test secret key at dashboard.stripe.com/test/apikeys. Put it in `.env` as `STRIPE_SECRET_KEY`. Then run `netlify env:set STRIPE_SECRET_KEY <key> --secret` from `~/Projects/cosign`. Then run `DEMO_RECORD=1 node --env-file=.env --experimental-strip-types docs/hack/live-stripe.ts` to record real answers over the seeds.
2. **Open Bank Project (5 min, then the organisers).** Register at apisandbox-portal.openbankproject.com and create a consumer. Fill `OBP_CONSUMER_KEY`, `OBP_USERNAME` and `OBP_PASSWORD` in `.env`. At 09:00 ask the organisers for `CanCreateEntitlementAtOneBank` at one bank. Ask for that bank's id too (`OBP_BANK_ID`). Just in Time entitlements then grant the four KYC roles. The curl sequence is in `docs/hack/obp-notes.md`.
3. **Anthropic key (optional).** `ANTHROPIC_API_KEY` in `.env` and on Netlify makes the agent live.
4. **Ask the organisers at 09:00** whether code written before the day is allowed. The answer picks path A or B below.
5. **Invite the team** to `hack-the-transaction` with Write access. They can push to `development` but not to `master`.
6. **Netlify trigger.** The first push to `master` shows whether Netlify builds on its own. If it does not, open the Netlify site's build settings and link the repository again.
7. **Touch ID.** After the first `master` deploy, open https://cosign-demo.netlify.app/agent on the demo laptop and sign once.

## Joining the team repository

Path A, prepared code allowed:

    cd ~/Projects/cosign
    git remote add origin https://github.com/VasilisFoutris/hack-the-transaction.git
    git fetch origin
    git reset --soft origin/development
    git checkout -B development && git branch -u origin/development
    git add -A && git commit -m "prep: Cosign as prepared before the event"
    git push origin development

Add a line under "Simulated in this demo" or a new "Prepared before the event" section in the README to say so.

Path B, not allowed: run `git stash -u -m "overnight prep"` first, then the same commands. Only the starter goes in. The prep stays in the stash for reference (`git stash show -p`).

I rehearsed both paths on a scratch copy. The push fast-forwards `development`.

`.env` and `.netlify/` are ignored by git. The brief `docs/team-pack.html` and the plan live in `hack-the-transaction/docs`, untracked. Copy them over only if you want them public.

## Going live

`daedalus.yml` now sets `hack.deploy` to `bash scripts/release-master.sh` and `hack.live_url` to https://cosign-demo.netlify.app. At each checkpoint it moves `master` to the tag and waits for Netlify. Only your account can do that, so run checkpoints on your laptop. To merge by hand instead, set `hack.deploy: null`.

Credits: a production deploy on your plan costs about 15 credits from the pool eCoach shares. Every site pauses at zero. Each release to `master` is one such deploy. To spend less, set `hack.deploy_every: 3` so only every third tag goes live. I could not read the balance through the API. Check it in the Netlify billing page before 11:45.

## Gaps closed at 02:15

- Step 6 now has the QR. Luca signs an acceptance of the ticket with his own key first. The server refuses a transfer without it. The QR appears only after the move.
- The audit log tags each event as a purchase or a transfer. Step 7 shows a transfer as "Transfer".
- Touch ID registers once per laptop. The browser keeps the passkey's public key. Every later step attaches it to the fresh Pass.
- Step 2 says how the bank answered: "KYC verified (simulated)" while OBP runs on seeds.
- 114 tests pass. The flow passes 7 of 7 locally and on a new draft deploy (18 seconds).

Still open: `master` on GitHub has only the empty commit. The first Netlify build of it failed, as expected.

## Files

- State log: `docs/hack/overnight.md`. OBP research: `docs/hack/obp-notes.md`. Plan: `docs/hack/plan.md`.
- The step 5 sentence now reads "One card behind ten Passes is flagged", because 7 of the 10 Passes are stopped and 3 pay first.
