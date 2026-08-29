# D-RNEC ⇄ Rwanda FDA (IRIMS) Integration API

Express.js/Node.js reference implementation of the four APIs described in
**RFDA-Integration-Briefing (Draft v2)**: a bidirectional exchange between
D-RNEC's ethics-review system and Rwanda FDA's clinical-trial system
(IRIMS).

Base path (mirrors the briefing's Base URL, host aside):
`/api/integration/v1`

Built to the briefing's stated pillars: OAuth2 client-credentials,
RFC 7807 error bodies, idempotent writes, and SHA-256 integrity checks.

> This is a **reference / sandbox** implementation: it uses an in-memory
> store (`src/data/store.js`) instead of a real database, and stubs the
> outbound calls to IRIMS's actual endpoints, which aren't yet published
> (see "Open question 1" in the briefing). Swap those two things out and
> the route contracts are ready to go.

## Who hosts what

Per the briefing's direction column, most of API 1/2/3's traffic is
`IRIMS → us` — meaning **this server hosts those endpoints**:

- `POST /oauth/token`
- `POST /applications/consent-request`, `POST /applications/consent-verify` (Flow 1 OTP gate)
- `GET /applications/{reference}`, `GET /applications/{reference}/documents/{id}`
- `GET /certificates/{reference}`
- `POST /applications/{reference}/reports`, `GET .../reports`, `GET .../reports/{id}`
- `POST /webhooks/irims` (inbound HMAC-verified receiver)

API 2's decision/certificate pushes are `us → IRIMS` (outbound calls we
make, not routes we host). Those are implemented as an outbound client
(`src/services/irimsClient.js`) with retry/backoff and an Idempotency-Key
header, triggered by two internal routes that stand in for "the chair
records a decision":

- `POST /internal/ethical-clearance-decisions` (Option A)
- `POST /internal/ethical-clearances` (Option B — decision + certificate)

## Setup

```bash
npm install
cp .env.example .env   # edit secrets as needed
npm start               # or: npm run dev
```

Server listens on `http://localhost:3000`, API mounted under
`/api/integration/v1`.

## Try it end to end

**1. Get a token (API 4 / Flow 0)**

```bash
curl -s -X POST http://localhost:3000/api/integration/v1/oauth/token \
  -H 'Content-Type: application/json' \
  -d '{"grant_type":"client_credentials","client_id":"irims-sandbox","client_secret":"irims-sandbox-secret","scope":"application.read certificate.read postapproval.read postapproval.write"}'
```

**2. Request consent + verify OTP (API 1 / Flow 1)**

The seeded sample application is `RNEC/2026/070` (also reachable via
`RW-CTA-2026-0123`). The OTP is logged to the server console (a real
deployment emails it).

```bash
TOKEN=<access_token from step 1>

curl -s -X POST http://localhost:3000/api/integration/v1/applications/consent-request \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"reference":"RNEC/2026/070"}'
# => { "request_id": "...", "otp_sent_to": "j****@chuk.rw" }

curl -s -X POST http://localhost:3000/api/integration/v1/applications/consent-verify \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"request_id":"<request_id>","otp":"<otp from server console>"}'
# => { "access_grant": "..." }
```

**3. Pull the application (API 1)**

```bash
curl -s "http://localhost:3000/api/integration/v1/applications/RNEC%2F2026%2F070" \
  -H "Authorization: Bearer $TOKEN" -H "X-Access-Grant: <access_grant>"
```

**4. Record + push an ethical-clearance decision (API 2)**

```bash
curl -s -X POST http://localhost:3000/api/integration/v1/internal/ethical-clearance-decisions \
  -H 'Content-Type: application/json' \
  -d '{
    "rnec_reference":"RNEC/2026/070",
    "rfda_reference":"RW-CTA-2026-0123",
    "decision":"approved",
    "decision_version":1,
    "clearance_status":"active",
    "decided_at":"2026-08-01T09:00:00Z",
    "valid_from":"2026-08-01T00:00:00Z",
    "valid_until":"2027-08-01T00:00:00Z"
  }'
```

Re-posting the same `decision_version` is idempotent; posting a higher
`decision_version` (e.g. `suspended`) records a new version, matching
RFDA's renewal/amendment semantics (§5.0).

**5. Submit a post-approval report / SAE (API 3)**

```bash
curl -s -X POST "http://localhost:3000/api/integration/v1/applications/RNEC%2F2026%2F070/reports" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{
    "report_id":"rep-001",
    "rnec_reference":"RNEC/2026/070",
    "rfda_reference":"RW-CTA-2026-0123",
    "type":"sae",
    "severity":"serious",
    "reported_at":"2026-08-15T10:00:00Z",
    "reporter":{"name":"Dr. Jane Uwase","role":"principal_investigator"},
    "summary":"Serious adverse event reported."
  }'
```

## Notes tying back to the briefing

- **Idempotency**: decisions are upserted on `(rnec_reference,
  decision_version)`; certificates on `certificate_number` plus the
  `Idempotency-Key` header (see `src/middleware/idempotency.js`); reports
  on `report_id`.
- **SHA-256 integrity**: `GET /applications/{reference}/documents/{id}`
  returns an `X-Content-SHA256` header computed from the served bytes, so
  the caller can verify against the manifest entry.
- **RFC 7807 errors**: every error response is `application/problem+json`
  (`src/utils/rfc7807.js`) — see `src/middleware/errorHandler.js`.
- **Calendar vs. working days**: this reference implementation stores
  report timestamps as-is and does not yet compute CTAC deadline
  countdowns. If you build the reminder engine mentioned in the briefing,
  keep SAE's calendar-day deadlines (7 + 8 days) separate from the
  working-day deadlines used elsewhere in GDL/008 — the briefing flags
  this as a common source of bugs.
- **Reference correlation**: `store.findApplicationByAnyReference()`
  accepts either the `RNEC/YYYY/NNN` or `NNNN/YYYY`-style reference, per
  the briefing's note that every API-1/2/3 call accepts either (Open
  question 2: this reference implementation assumes the link is
  applicant-entered at submission time).

## What's intentionally stubbed / left as a TODO

- **Open question 1 (blocking)**: IRIMS's actual endpoint contracts
  aren't published yet. `src/services/irimsClient.js` calls the *shapes*
  described in the briefing against `IRIMS_BASE_URL`; point it at a real
  sandbox once IRIMS publishes one.
- **Investigational-product block, CRO, trial phase**: flagged `gap` in
  the briefing's field mapping — not modeled here; add to the
  `applications` schema when the inbound-prefill direction is prioritised
  (briefing's open question 7 decides whether that's worth building).
- Persistent storage (swap `src/data/store.js` for a real database),
  outbound webhook *dispatch* to IRIMS (`certificate.issued/.suspended/.expired`,
  `decision.updated`), and mutual-TLS/API-key auth alternatives (open
  question 3) are not implemented — the code is structured so any of
  these can be swapped in without touching the route contracts.

## Project layout

```
src/
  app.js                    Express app + middleware pipeline
  server.js                 Entry point
  config.js                 Env-driven configuration
  data/store.js             In-memory data store (seeded with the briefing's example record)
  middleware/
    auth.js                 Bearer token + scope verification
    idempotency.js           Idempotency-Key replay guard
    errorHandler.js          RFC 7807 problem+json responses
  routes/
    oauth.js                API 4 — POST /oauth/token
    consent.js               API 1 — Flow 1 OTP consent gate
    applications.js           API 1 — application + document retrieval
    certificates.js            API 2 — GET /certificates/{reference}
    reports.js                 API 3 — post-approval reports & SAEs
    internal.js                 API 2 — outbound decision/certificate push triggers
    webhooks.js                 Inbound HMAC webhook receiver
  services/irimsClient.js     Outbound HTTP client (us -> IRIMS) with retry/backoff
  utils/
    rfc7807.js               Problem-details error helpers
    hash.js                   SHA-256 + HMAC helpers
```
