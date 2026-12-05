# Issue #1, OIDC and the shop's MCP: assessment and plan

Issue: https://github.com/VasilisFoutris/hack-the-transaction/issues/1 (by Fabian, 11:40). Assessed at 12:45 against `development` 9104456. Time left: POLISH 14:15, FREEZE 15:00.

## Status at 13:00

All three slices are built and merged into `development`, with no new env vars needed on Netlify. 138 tests pass. The demo flow passes 7 of 7. The approval path and the sign-in click-through pass too.

- **A, cap across shops:** done. Step 3 shows Maria refused at Milan Store after 2 of 2.
- **B, Sign in with Cosign:** done. On step 2, after the bank check, "Sign in to Inter Tickets with Cosign" runs the whole flow. A second sign-in to Milan Store shows a different code.
- **C, mandates that hold tickets:** done. Signing shows "1 ticket held from her cap". When Maria approves, her purchase uses the held ticket. The sale window and cancel are in the API and the tests, not on screen.

Still to check on the live site: that Netlify sends `/oidc/*` to the function and not to the app.



The direction is right. "Sign in with Cosign" as a standard OpenID Connect provider is the clearest way to tell the jury how a shop adopts Cosign. A different `sub` for each shop is the same idea as OIDC pairwise subject identifiers, so it is easy to defend. The issue is too big for the time left, though: about 35 criteria. Roughly a third of them are already done. We build a slice of it before 14:15 and show the rest as "next".

Reading the code turned up one real gap, which matters more than OIDC: **the cap does not hold across shops today.** The counter key is the pseudonym. The pseudonym is HMAC(person key, shop, event). The same person at a second shop starts again at 0 of 2. That breaks AC4.2 and our own pitch line "a cap per person holds across every account".

## Where each criterion stands

| Group | Done | Missing | Note |
| --- | --- | --- | --- |
| 1. Verify once | 1.2, 1.3, 1.4, 1.5 | 1.1 SPID and CIE | Only the bank (OBP) is real. SPID and CIE have no sandbox we can reach today: show them as `Simulated`. The person key comes from the document, so any method that gives the same document gives the same person (1.2). |
| 2. OpenID Connect | 2.4 (signing on Cosign's page) | 2.1, 2.2, 2.3 | No OIDC endpoint. The pseudonym today changes per shop **and per event**. A stable `sub` needs HMAC(person key, shop). |
| 3. Mandates | 3.1 (no window), 3.4 | 3.2, 3.3, 3.5, 3.6 | A mandate has `expiresAt` only: no `notBefore`, no reservation against the cap, no cancel. |
| 4. Check at purchase | 4.1, 4.3, 4.5, 4.6 | **4.2**, 4.4 in part | 4.2 is the gap above. In 4.4 the approval lives in the page (Maria buys herself after Approve). There is no approval request on the server and no QR for it. |
| 5. Inside Claude | 5.3 in part | 5.1, 5.2 | No MCP server for the shop. A real Claude connector needs a public MCP endpoint and a connector added on the demo laptop. It is the riskiest item on the list. |
| 6. Transfers | 6.1, 6.2, 6.3 | | Done. |
| 7. Audit | 7.1 | 7.2 | There is no total per event for the organiser. The issue still says "tout: 34 accounts". The app now says scalper, and the video says 1,500 accounts. |
| 8. Demo | 8.2, 8.3 | 8.1 steps 2 and 4 | The story runs, except "the second shop refuses" (needs 4.2) and "buys at sale start" (needs 3.5). |

Fabian's must-have list (1.2, 2.2 to 2.3, 3.2, 3.4, 4.2 to 4.4, 5.2 to 5.3) stands like this. Done: 1.2, 3.4 and 4.3. A small fix: 4.2. Doable today: 2.2 to 2.3 and 3.2. Not safe today: 5.2 to 5.3.

## Plan until 14:15

Three slices that do not touch the same files, each on its own `slice/<name>` branch into `development`. The demo flow must stay at 7 of 7 after each merge.

### Slice A: cap across shops (AC4.2), 30 min, first

- `server/checkout/cap.ts`: count on a **cap key**, HMAC(person key, event), which no shop ever sees. The pseudonym a shop sees stays as it is.
- `decide.ts` and `transfer.ts`: read and write the count through the cap key.
- A second demo shop, `milan-store`, in `shared/types.ts`.
- Tests: the same person buys 2 at `inter-tickets`, then 1 at `milan-store`: refused `cap_full`. Two shops still see two different pseudonyms.
- Demo: one line in step 3 or 5, "At a second shop: refused, 2 of 2 already used".
- Release note: `reset.ts` reads `used/<pseudonym>` and must move to the cap key too.

### Slice B: Sign in with Cosign (AC2.1 to 2.3), 75 min

- `netlify/functions/oidc.ts` on `/oidc/*`: `.well-known/openid-configuration`, `jwks`, `authorize` (Cosign's page, one passkey tap, then a code), `token` (code to ID token), with PKCE.
- ID token signed ES256 with `jose` (already a dependency). Claims: `iss`, `aud`, `sub`, `iat`, `exp`, `nonce` and `human_verified: true`. No name and no tax code.
- `sub` = HMAC(person key, client_id): one value per shop, always the same at that shop.
- Two fixed clients: `inter-tickets` and `milan-store`. No client registration.
- The shop side: a "Sign in with Cosign" button on the step 2 page that runs the flow and shows the ID token's claims.
- Tests: no personal data in the token (2.2); same person, same shop, same `sub`; same person, two shops, two `sub` values (2.3); a code works once.
- New secret: `OIDC_SIGNING_KEY` in `.env` and on Netlify. It is a test key, so the owner sets it.

### Slice C: mandates that reserve (AC3.2, 3.3, 3.5, 3.6), 45 min

- `Mandate` gets `notBefore`.
- On signing, the mandate's tickets are reserved on the cap key. A mandate that would go past the cap is refused when it is signed, at any shop.
- The cap check counts used plus reserved. A purchase under a mandate turns its reservation into used.
- An expired or cancelled mandate gives its reservation back. Add `POST /api/mandate/cancel`.
- A purchase before `notBefore` is refused with a new reason, `not_yet`.
- Tests for each of the four.

### Who does what

| Who | What |
| --- | --- |
| Vasilis with Claude | Slice A, then the release and the live check |
| Fabian | Slice B, since he wrote the criteria |
| Ali | Slice C |
| Yigit | The new designs and logo, as planned |

If only one person is free, do A, then B. C is a stretch.

## Later: shown as next steps on the slide

- SPID and CIE as real identity sources (1.1).
- The shop's MCP server inside Claude, with Cosign cards in the chat (5.1, 5.2): after the event, or during it only as a recording.
- An approval request on the server, with a QR on the phone (4.4).
- Totals per event for the organiser (7.2).

## Answer to Fabian's question

Yes, put the brief and the criteria in the repository, at `docs/hack/brief.md`, with a status next to each one (done, today, later) taken from the table above. Change "tout" to "scalper" in it.
