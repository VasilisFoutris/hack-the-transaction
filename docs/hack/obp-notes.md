# Open Bank Project notes (task 3)

## Change on 5 December, 11:00

The organisers gave no roles: teams work with what a plain sandbox user can do. Such a user cannot create customers or KYC records, but it can open its own account at an existing bank. So the bank check is now three calls, all live on `test-bank`:

1. `POST /my/logins/direct`
2. `GET /obp/v5.1.0/my/accounts`, then the account labelled `Cosign <obpKey>`. The first time, `GET /obp/v5.1.0/users/current` and `POST /obp/v5.1.0/banks/test-bank/accounts` open it.
3. `GET /obp/v5.1.0/my/banks/test-bank/accounts/ACCOUNT_ID/account` reads it back.

The recordings are `obp-login`, `obp-account` and `obp-account-check`. The sections below describe the KYC route we planned first.

Researched on 5 December 2026 from the sandbox itself: the resource docs (`GET /obp/v5.1.0/resource-docs/v5.1.0/obp` and the v6.0.0 ones), the glossary (`GET /obp/v5.1.0/api/glossary`) and the DirectLogin source in `OpenBankProject/OBP-API`. Every path below was probed on the sandbox with a bogus token and answered "not logged in", not 404.

Code: `server/identity/obp.ts`, tests in `server/identity/obp.test.ts`, seeds in `demo/recordings/obp-*.8715aba5.json`.

## Which version

- The sandbox runs v5.1.0 as `STABLE` and v6.0.0 as `DRAFT` (`GET /obp/v5.1.0/root`, `GET /obp/v6.0.0/root`). We call v5.1.0.
- The four calls we need are older endpoints served under every newer version: createCustomer is the v5.0.0 implementation, the three KYC calls are the v2.0.0 ones. So `/obp/v5.1.0/...` is the newest stable path for all four.
- v6.0.0 has its own createCustomer that wants `date_of_birth` as `YYYY-MM-DD` instead of a full timestamp. Not needed.

## The calls, in order

Base URL: `https://apisandbox.openbankproject.com` (this is `OBP_BASE_URL`). Every request carries `Content-Type: application/json`; OBP answers 404 to a POST or PUT without it.

### 1. DirectLogin

```
POST /my/logins/direct
DirectLogin: username="USER", password="PASS", consumer_key="KEY"
(empty body)
-> 201 {"token": "eyJ..."}
```

- Use the unversioned path. `POST /obp/v5.1.0/my/logins/direct` answers **404**. `/obp/v6.0.0/my/logins/direct` also works.
- The header may also be sent as `Authorization: DirectLogin username=...`; the docs prefer the `DirectLogin` header. Quotes around values are optional: the parser strips them.
- The parser splits on commas, so a password with a comma in it cannot log in. Pick one without.
- Errors: `OBP-20008 Invalid Consumer Key`, `OBP-20004 Invalid login credentials`, `OBP-20012 Invalid direct login parameters`.

Every later call carries `DirectLogin: token="eyJ..."`.

### 2. Create customer: role `CanCreateCustomer` at BANK_ID (or `CanCreateCustomerAtAnyBank`)

```
POST /obp/v5.1.0/banks/BANK_ID/customers
{"legal_name": "Maria Rossi", "mobile_phone_number": "+39 000 0000000",
 "date_of_birth": "1994-03-12T00:00:00Z", "kyc_status": false}
-> 201 {"bank_id", "customer_id", "customer_number", "legal_name", ..., "kyc_status": false}
```

- Only `legal_name` and `mobile_phone_number` are required (case class `PostCustomerJsonV500`). Cosign never asks for a phone, so it sends the placeholder above.
- Leave `customer_number` out: OBP generates one. A number already taken gives `OBP-30006`.
- Dates are `yyyy-MM-ddTHH:mm:ssZ`, no milliseconds (`OBP-10005` otherwise).

### 3. Add KYC document: role `CanAddKycDocument` at BANK_ID

```
PUT /obp/v5.1.0/banks/BANK_ID/customers/CUSTOMER_ID/kyc_documents/KYC_DOCUMENT_ID
{"customer_number": "8419573", "type": "identity_card", "number": "CA12345AB",
 "issue_date": "2020-01-01T00:00:00Z", "issue_place": "IT", "expiry_date": "2030-01-01T00:00:00Z"}
-> 201 {"bank_id", "customer_id", "id", "customer_number", "type", "number", "issue_date", "issue_place", "expiry_date"}
```

- All six body fields are required. The demo form has no issue or expiry date, so the code sends 2020-01-01 and 2030-01-01 (overridable through `issueDate` and `expiryDate`).
- We choose KYC_DOCUMENT_ID: `cosign-doc-<obpKey>`.

### 4. Add KYC check: role `CanAddKycCheck` at BANK_ID

```
PUT /obp/v5.1.0/banks/BANK_ID/customers/CUSTOMER_ID/kyc_check/KYC_CHECK_ID
{"customer_number": "8419573", "date": "2026-12-05T10:30:00Z", "how": "ONLINE_DOCUMENT_CHECK",
 "staff_user_id": "cosign", "staff_name": "Cosign issuer", "satisfied": true, "comments": "..."}
-> 201 {"bank_id", "customer_id", "id", "customer_number", "date", "how", "staff_user_id", "staff_name", "satisfied", "comments"}
```

- Note the singular `kyc_check` in the PUT path (the GET is `/customers/CUSTOMER_ID/kyc_checks`).
- `how` is free text; the glossary lists FACE_TO_FACE_MEETING, PHONE_INTERVIEW, PEP_SEARCH as examples.
- KYC_CHECK_ID: `cosign-check-<obpKey>`.

### 5. Add KYC status: role `CanAddKycStatus` at BANK_ID

```
PUT /obp/v5.1.0/banks/BANK_ID/customers/CUSTOMER_ID/kyc_statuses
{"customer_number": "8419573", "ok": true, "date": "2026-12-05T10:30:00Z"}
-> 201 {"customer_id", "customer_number", "ok": true, "date"}
```

`obpVerify` answers `kycStatus: "verified"` when this `ok` is true.

## Roles: the open question

All four calls need a **bank level** role at the bank we write to: `CanCreateCustomer`, `CanAddKycDocument`, `CanAddKycCheck`, `CanAddKycStatus`. A new sandbox user has none of them. What the sandbox offers:

1. **Entitlement request (self service, needs approval).** Any logged in user can ask: `POST /obp/v5.1.0/entitlement-requests` with `{"bank_id": "BANK_ID", "role_name": "CanCreateCustomer"}`, one request per role. The API Explorer has a "Request role" button that does the same. An admin (super admin or a holder of `CanCreateEntitlementAtOneBank` at that bank) must then grant it. We did not send any request: the owner or the team does it at 09:00.
2. **Just in Time Entitlements are ENABLED on the sandbox** (glossary). A user who holds `CanCreateEntitlementAtOneBank` at a bank is granted any other role at that bank automatically the first time an endpoint needs it. So one role from the organisers, `CanCreateEntitlementAtOneBank` at our bank, covers all four calls.
3. **Own bank.** `POST /obp/v5.1.0/banks` gives its creator `CanCreateEntitlementAtOneBank` at the new bank, which with point 2 would be enough. But creating a bank needs the system role `CanCreateBank`, which a sandbox user does not have either.
4. Granting directly (`POST /users/USER_ID/entitlements`) is for super admins only.

**Ask the TESOBE organisers at 09:00**, in this order of preference:

- "Can you give our user `CanCreateEntitlementAtOneBank` at a bank we may write customers to? Just in Time Entitlements does the rest." or
- "Can you approve our entitlement requests for `CanCreateCustomer`, `CanAddKycDocument`, `CanAddKycCheck`, `CanAddKycStatus` at bank `BANK_ID`?"

Ask which bank id to use and put it in `.env` as `OBP_BANK_ID` (default in code: `test-bank`, which exists on the sandbox). Check what the user holds with `GET /obp/v5.1.0/my/entitlements` right after login.

## Pitfalls

- **Only the last issued token is valid** for one user and consumer (DirectLogin source). Two enrolments logging in at once invalidate each other's token. A teammate running the curl below logs the demo out. For the stage, one enrolment at a time is fine; do not run curl while the site enrols.
- A new customer per enrolment. The store key `obp/<personKey>` stops repeats inside one store; after `reset` the next enrolment creates another sandbox customer. Harmless in the sandbox.
- A Netlify function has a time limit (10 seconds by default). Five calls in a row on a slow sandbox can pass it, so each call times out after 5 seconds and, once one call replays, the rest replay at once without calling.
- Recordings are written only from a local run with `DEMO_RECORD=1`; the site's disk is read only.
- The repository is public. The login recording holds `{"loggedIn": true}` only: the token never reaches a recording or an error message. Recordings for Maria hold only made up data.

## The code

```ts
obpVerify(input: { name; country; docType; docNumber; birthDate; issueDate?; expiryDate? }, env: ObpEnv)
  : Promise<{ customerId: string; kycStatus: 'verified' | 'not_verified'; replayed: boolean; seed: boolean; cached: boolean }>
obpEnvFrom(process.env): ObpEnv   // OBP_BASE_URL, OBP_CONSUMER_KEY, OBP_USERNAME, OBP_PASSWORD, OBP_BANK_ID
obpKey({ country, docType, docNumber }): string
```

`ObpEnv` also takes `fetch`, `store` with `personKey` (the cache), `dir` (recordings), `timeoutMs` and `now`, for tests.

- Each call runs through `withFallback(name, ..., { key: obpKey(input) })` with the names `obp-login`, `obp-customer`, `obp-kyc-document`, `obp-kyc-check`, `obp-kyc-status`.
- **The recording key** is `obpKey`: `keyOf` over `{ country, docType, docNumber }`, upper case, spaces and dashes removed from the number, the same normalisation as `personKey`. It needs no secret, so one seed file works on every laptop and on the site. "ca 12345 ab" finds the same file as "CA12345AB". Maria (IT, id, CA12345AB) is **`8715aba5`**: `demo/recordings/obp-<call>.8715aba5.json`. The cost: a public file name carries 8 hex characters of an unsalted hash of a document number. Fine for made up documents only.
- With credentials missing the login throws before any fetch, so the step answers from the seeds with `replayed: true, seed: true`.
- Once a call answers from a recording, the later calls replay without calling, so the answer never mixes a recorded customer with a live KYC call. With no recording the first error is thrown, with OBP's own message (for example `OBP-20006: User is missing one or more roles: CanAddKycDocument`).
- A document already in the store (`obp/<personKey>`) skips OBP and returns the stored answer with `cached: true`, flags as they were. A replayed answer is stored too, so after the organisers grant roles, run `reset` before trying live again.

## Curl sequence for 09:00

From `~/Projects/cosign`, after the owner fills `OBP_CONSUMER_KEY`, `OBP_USERNAME`, `OBP_PASSWORD` (and `OBP_BANK_ID` once known) in `.env`. Nothing here prints a secret; the token stays in a shell variable.

```bash
set -a; . ./.env; set +a
B="${OBP_BASE_URL%/}"; BANK="${OBP_BANK_ID:-test-bank}"; J='Content-Type: application/json'

# 1. login (expect 201)
TOKEN=$(curl -s -X POST "$B/my/logins/direct" -H "$J" \
  -H "DirectLogin: username=\"$OBP_USERNAME\", password=\"$OBP_PASSWORD\", consumer_key=\"$OBP_CONSUMER_KEY\"" | jq -r .token)
[ -n "$TOKEN" ] && [ "$TOKEN" != null ] && echo "login ok" || echo "login FAILED"
A="DirectLogin: token=\"$TOKEN\""

# 2. what roles do we hold?
curl -s "$B/obp/v5.1.0/my/entitlements" -H "$A" | jq '.list[] | {role_name, bank_id}'

# 3. create customer
C=$(curl -s -X POST "$B/obp/v5.1.0/banks/$BANK/customers" -H "$J" -H "$A" \
  -d '{"legal_name":"Maria Rossi","mobile_phone_number":"+39 000 0000000","date_of_birth":"1994-03-12T00:00:00Z","kyc_status":false}')
echo "$C" | jq '{customer_id, customer_number, message}'
CID=$(echo "$C" | jq -r .customer_id); CNO=$(echo "$C" | jq -r .customer_number)

# 4. KYC document, check, status
curl -s -X PUT "$B/obp/v5.1.0/banks/$BANK/customers/$CID/kyc_documents/cosign-doc-8715aba5" -H "$J" -H "$A" \
  -d "{\"customer_number\":\"$CNO\",\"type\":\"identity_card\",\"number\":\"CA12345AB\",\"issue_date\":\"2020-01-01T00:00:00Z\",\"issue_place\":\"IT\",\"expiry_date\":\"2030-01-01T00:00:00Z\"}" | jq '{id, message}'
curl -s -X PUT "$B/obp/v5.1.0/banks/$BANK/customers/$CID/kyc_check/cosign-check-8715aba5" -H "$J" -H "$A" \
  -d "{\"customer_number\":\"$CNO\",\"date\":\"2026-12-05T10:00:00Z\",\"how\":\"ONLINE_DOCUMENT_CHECK\",\"staff_user_id\":\"cosign\",\"staff_name\":\"Cosign issuer\",\"satisfied\":true,\"comments\":\"curl test\"}" | jq '{id, message}'
curl -s -X PUT "$B/obp/v5.1.0/banks/$BANK/customers/$CID/kyc_statuses" -H "$J" -H "$A" \
  -d "{\"customer_number\":\"$CNO\",\"ok\":true,\"date\":\"2026-12-05T10:00:00Z\"}" | jq '{ok, message}'

# If step 3 says OBP-20006 (missing role), ask the organisers (see Roles) or request the roles:
# for R in CanCreateCustomer CanAddKycDocument CanAddKycCheck CanAddKycStatus; do
#   curl -s -X POST "$B/obp/v5.1.0/entitlement-requests" -H "$J" -H "$A" -d "{\"bank_id\":\"$BANK\",\"role_name\":\"$R\"}" | jq '{entitlement_request_id, role_name, message}'
# done
unset TOKEN A
```

Once the curl run works, write the real recordings with the code path (this overwrites the seeds with live answers):

```bash
cd ~/Projects/cosign && DEMO_RECORD=1 node --env-file=.env --experimental-strip-types <script that calls obpVerify for Maria>
```

## Live run on 5 December, overnight

`OBP_BASE_URL` was set in `.env` (the sandbox host); `OBP_CONSUMER_KEY`, `OBP_USERNAME` and `OBP_PASSWORD` were empty, checked at the start and again after the code was done. No live run was possible, so step 2 answers from the seeds and wears the `Simulated` badge. Only anonymous probes ran against the sandbox (bogus credentials and tokens, to confirm paths and error shapes).
