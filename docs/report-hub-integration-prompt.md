# Task: integrate the Gomez Report Hub (AutoCheck vehicle history) into this app

You are working in this repo. Add a server-side integration with the Gomez Report Hub so the app can request an AutoCheck vehicle-history report for a VIN and show the result. Follow this repo's own conventions (state management, API layer, types, tests, env handling). Read the repo's agent/contributor instructions first and obey them.

## What the hub is

- A REST API at `https://www.go-mez.com/api/hub/v1`. You send a VIN, the hub queues a job, an agent pulls the AutoCheck report in a real browser, and the hub stores the structured result.
- It is asynchronous: the POST answers in milliseconds; the report takes **about 1–4 minutes** (more if jobs are queued ahead). Never block the user. Show "pending" with an ETA.
- If the AutoCheck account is logged out or the agent's Mac is off, the job **waits** (it is not failed) up to a 24 h deadline. Treat a long wait as "pending", not an error.

## Secrets and config (server side only)

Add to the server env (and to `.env.example` with empty values; never commit real values, never expose to the browser):

```
GOMEZ_HUB_URL=https://www.go-mez.com
GOMEZ_HUB_API_KEY=            # gmzk_test_… for now; gmzk_live_… in production
GOMEZ_HUB_WEBHOOK_SECRET=     # only if you implement the webhook (optional)
```

All hub calls must go through this app's backend. The browser calls our own backend endpoints, never go-mez.com directly.

## API contract

Auth on every call: `Authorization: Bearer ${GOMEZ_HUB_API_KEY}`. Every error body is `{ error: string, code: string }`.

### 1. Request a report

```http
POST /api/hub/v1/report-jobs
Authorization: Bearer gmzk_…
Idempotency-Key: <8–120 chars: letters, digits, . _ : ->   (required)
Content-Type: application/json

{
  "provider": "autocheck",
  "kind": "vehicle_history",
  "vin": "2T3BF4DV1BW085448",
  "externalRef": "<our own id, e.g. vehicle:123>",   // optional, ≤ our record id
  "currentOdometer": 196000,                          // optional, enables odometer signals
  "maxAgeHours": 24,                                  // optional 1–720: reuse a recent pull of this VIN instantly
  "priority": 5                                       // optional 1 (highest)–10, default 5
}
```

- `202` → `{ jobId, status: "queued", queuePosition, etaSeconds, merged, reused, deadlineAt, ... }`
- `200` with `{ status: "completed", reused: true, reportId }` when `maxAgeHours` found a recent pull. Go straight to step 3.
- `merged: true` means the same VIN was already being pulled; you share that job.
- Idempotency: build the key from our own request id (e.g. `vehicle-123-autocheck-<requestUuid>`). **Reuse the same key when retrying after a network error** so no duplicate job is created. Same key + different body → `409 idempotency_conflict`.

### 2. Wait for the job

```http
GET /api/hub/v1/report-jobs/{jobId}?wait=25
```

Holds up to 25 s and returns as soon as the job changes. Response: `{ jobId, status, attempts, errorCode, errorMessage, reportId, queuePosition, etaSeconds, requestedAt, claimedAt, completedAt, deadlineAt, ... }`.

`status` values:
- `queued`, `claimed`: still running. Call again.
- `completed`: `reportId` is set. Go to step 3.
- `failed` / `expired` / `cancelled`: final. Show `errorCode` (list below).

Do the long-poll from the backend (a background job/worker, or an endpoint the UI polls every ~5–10 s that itself does one `?wait=25` call). Do not hold a user HTTP request open for minutes. Persist `jobId` and status in our DB so a page reload resumes.

Optional instead of polling: webhook (`report.ready`, `report_job.failed`, `report_job.expired`, `report_job.cancelled`). The payload only has ids; fetch the report with the key. Verify the `x-gomez-signature` header (`t=<unix>,v1=<hex>`): HMAC-SHA256 of `${t}.${rawBody}` with the webhook secret, timing-safe compare, 300 s tolerance, raw body only. Answer 2xx within 8 s and dedupe by event `id`. Only build this if the repo already has a webhook pattern; polling is enough to start.

### 3. Fetch the report

```http
GET /api/hub/v1/reports/{reportId}
```

Returns the report with:
- `schemaVersion`: `"autocheck.vehicle_history.v1"` (older reports: `"v0-draft"` with only vin/vehicle/inspections/sections; handle both, everything is nullable).
- `data` (text copied exactly as AutoCheck shows it; `null` = not on the page):
  - `vin`, `pulledAt`, `reportDate`, `noRecords`
  - `vehicle`: `year, make, model, trim, description, class, countryOfAssembly, estimatedInService, vehicleUse, lastReportedOdometer`
  - `score`: `{ value, rangeLow, rangeHigh }`
  - `glance`, `damage`, `odometerChecks`: objects of the page's rows
  - `events[]`: `{ date, location, odometer, source, details }` (full history)
  - `inspections[]`: `{ date: "YYYY-MM-DD", odometer | null, result: "pass" | "fail" | "other" }`
  - `sections`: leftover page sections
- `flags` (derived by the hub; each `boolean | null`, `null` = not shown): `score`, `scoreRange {low, high}`, `titleBrandClean`, `lienReported`, `rentalUse`, `accidentReported`, `structuralDamage`, `airbagDeployed`, `openRecall`, `odometerIssue`, `buybackEligible`
- `signals`: `recentFail`, `unresolvedFail`, `failThenPass[]`, `odometerRollback[]`, `avgMilesPerYear`, `maxGapMilesPerYear`, `milesSinceLastTest`, `currentOdometerBelowLastTest`, `thresholds`

Real example of `flags` (2011 Toyota RAV4):
```json
{ "score": 63, "scoreRange": { "low": 61, "high": 79 }, "titleBrandClean": true, "lienReported": true,
  "rentalUse": true, "accidentReported": false, "structuralDamage": null, "airbagDeployed": null,
  "openRecall": false, "odometerIssue": false, "buybackEligible": true }
```

Other useful calls:
- `GET /api/hub/v1/reports?provider=autocheck&vin=<VIN>`: reports already stored for a VIN (no new pull).
- `GET /api/hub/v1/status`: hub health / whether AutoCheck is currently logged in (`session: login_required`).

### Errors

HTTP: `400 invalid_request | idempotency_key_required`, `401` bad key, `403 provider_not_allowed | insufficient_scope`, `404` not found / not ours, `409 idempotency_conflict`, `410 purged`, `422 invalid_vin`, `429 rate_limited` (honor `Retry-After`), `503 hub_not_configured`.

Job `errorCode` → message for the user:
- `vin_not_found`, `no_records` → "AutoCheck has no record for this VIN."
- `login_required`, `mfa_required`, `captcha`, `session_expired` → keep showing pending: "Waiting for the AutoCheck account to be signed in." (the job retries by itself)
- `deadline_exceeded` → "The report could not be pulled within 24 h. Try again."
- `layout_changed`, `provider_error`, `provider_timeout`, `identity_mismatch`, `schema_invalid`, `lease_expired` → "The report could not be pulled. Try again later."
- `cancelled` → "Cancelled."

## What to build

1. **Types** for the request, job and report (all report fields nullable), in this repo's shared types location.
2. **Server client** module wrapping the three calls (timeouts, `Retry-After` on 429, never log the API key).
3. **Our backend endpoints**, e.g. `POST /api/vehicles/:id/autocheck` (validate the 17-char VIN, create the hub job, save `jobId` + status on our record) and `GET /api/vehicles/:id/autocheck` (return stored status; if pending, do one `?wait=25` check and, when completed, fetch and store the report).
4. **Persistence**: store `jobId`, `status`, `errorCode`, `reportId`, `requestedAt`, `completedAt`, and the report JSON (or at least `flags` + `vehicle` + `score`) with a migration, following this repo's DB conventions.
5. **UI**: a "Pull AutoCheck" button, a pending state with ETA, and a result card: score with range, the flags as clear yes/no badges (null = "not shown"), vehicle description and last odometer, and a collapsible event history table. Data fetching follows this repo's pattern (no fetch inside components if the repo forbids it).
6. **Tests**: unit-test the client (mock HTTP: 202 queued, 200 reused, completed → report fetch, failed with each errorCode group, 429 retry) and the endpoints.
7. Update the repo's API docs (e.g. swagger) for the new endpoints.

## Testing against the real hub

- Test VIN: `2T3BF4DV1BW085448` (2011 Toyota RAV4), which returns a full report.
- Use `maxAgeHours: 720` while developing so repeated tests reuse the last pull instantly instead of triggering a new browser pull each time. Drop it (or use a small value) to test the real 1–4 min flow.
- The current key is a test key; jobs are tagged `environment: "test"`. Switch `GOMEZ_HUB_API_KEY` to a live key for production; no code change.
