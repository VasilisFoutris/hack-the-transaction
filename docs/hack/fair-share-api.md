# Fair-share API

A shop's server calls Cosign before and after it charges a card, so that one person never buys more than their share of tickets for an event. The cap holds across every shop. Cosign never takes the payment.

Every call from a shop carries its client ID and client secret as HTTP Basic auth. The secret is not stored anywhere. The server derives it from its own secret and the client ID. A demo shop's server code gets it from `fairShareClientSecret` in `server/fairshare/client.ts`. A call with a missing or wrong secret gets 401.

Every answer is `allowed`, `ask` or `refused` with a reason. It never carries the person's count, their cap, their name or the pseudonym another shop sees.

## Reserve

Before the payment the shop asks for a hold. The proof is a Sign in with Cosign ID token issued for this shop less than 10 minutes ago, or a mandate the person signed with their passkey.

```http
POST /api/fair-share/reserve
Authorization: Basic aW50ZXItdGlja2V0czou...

{ "event": "derby-2026-12-13", "qty": 1, "faceCents": 6000, "proof": { "idToken": "eyJhbGciOiJFUzI1NiIs..." } }
```

```json
{ "outcome": "allowed", "reservationId": "res_7Qm2...", "expiresAt": "2026-12-05T15:10:00.000Z", "status": "held" }
```

The hold keeps the tickets against the person's cap for 10 minutes. If the purchase goes beyond the person's mandate, the answer is `ask` with an `approvalId` and an `approvalUrl` on Cosign's own site. If it does not fit, the answer is `refused` with `cap_full`.

## Confirm

After the payment goes through, the shop confirms. The hold turns into bought tickets and Cosign writes one audit event with the quantity and the face value. A second confirm changes nothing and gives the same answer.

```http
POST /api/fair-share/confirm

{ "reservationId": "res_7Qm2...", "ticketIds": ["tk_101"] }
```

```json
{ "outcome": "allowed", "reservationId": "res_7Qm2...", "expiresAt": "2026-12-05T15:10:00.000Z", "status": "confirmed" }
```

## Release

If the payment fails, the shop releases the hold and the tickets go back to the cap. A hold that is neither confirmed nor released ends by itself after 10 minutes.

```http
POST /api/fair-share/release

{ "reservationId": "res_7Qm2..." }
```

```json
{ "outcome": "allowed", "reservationId": "res_7Qm2...", "expiresAt": "2026-12-05T15:10:00.000Z", "status": "released" }
```

## Approval status

After an `ask`, the shop reads the approval until the person decides. The status is `pending`, `approved`, `declined` or `expired`. Once it is approved, the answer carries a `reservationId` and the shop goes on with payment and confirm.

```http
GET /api/fair-share/approval/apr_X4c9...
```

```json
{ "approvalId": "apr_X4c9...", "status": "approved", "reservationId": "res_Lp0a...", "expiresAt": "2026-12-05T15:20:00.000Z" }
```

The person approves with a passkey signature on a mandate that names exactly this purchase, sent to `POST /api/fair-share/approval/:id/decide` with their pass token. The approval page in step 4 of the demo does not send it yet.
