# Report Hub: consumer guide (StarKeeper first)

How another app (StarKeeper, OFG, …) gets AutoCheck data from gomez-framework. The full contract is in `api/swagger.yaml` (tags **Report Hub**).

## 1. Setup (once per app)
1. A platform owner opens **go-mez.com → Admin → Report Hub → New app** (for example slug `starkeeper`, webhook `https://<starkeeper>/api/webhooks/gomez-hub`).
   - The **webhook secret** is shown once. Store it as `GOMEZ_HUB_WEBHOOK_SECRET`.
2. Click **New live key**. Store it as `GOMEZ_HUB_API_KEY`.
   - **New test key** works the same way, but its jobs never reach the Mac agent. Complete them through the admin manual-entry route for end-to-end testing.
3. Set `GOMEZ_HUB_URL=https://www.go-mez.com`.

## 2. Request a pull (server side only, never from the browser)

```http
POST /api/hub/v1/report-jobs
Authorization: Bearer gmzk_live_…
Idempotency-Key: visit-1234-autocheck
Content-Type: application/json

{ "provider": "autocheck", "vin": "2T3BF4DV1BW085448", "externalRef": "visit:1234", "currentOdometer": 196000 }
```

→ `202 { jobId, status: "queued", queuePosition: 2, etaSeconds: 330, merged: false, reused: false, deadlineAt, … }`

The call answers in milliseconds; the report itself takes minutes (Claude pulls it in Chrome on the Mac).

| Situation | Typical wait |
|---|---|
| Queue empty, Mac on, AutoCheck logged in | 1–4 min |
| Jobs ahead | ~2 min more per job ahead (`queuePosition`, `etaSeconds`) |
| Same VIN already queued or being pulled | joins that pull (`merged: true`) — no second pull |
| AutoCheck logged out | job waits (not failed) until someone logs in; `GET /status` shows `session: login_required` |
| Mac off | waits up to the 24 h deadline, then `report_job.expired` |

- **Show progress, never block the user:** "Pulling AutoCheck report, about {etaSeconds/60} min". Update when the webhook arrives.
- **Need it right away?** Send `"maxAgeHours": 24` (1–720). If the hub already pulled this VIN within that window, the call returns `200 { status: "completed", reused: true, reportId }` immediately. Otherwise it queues a fresh pull as usual.
- **Urgent request?** `"priority": 1` (1 = highest, default 5). Bursts from one app are interleaved with other apps' requests, so a batch never blocks someone else's single request.
- **Reuse the same `Idempotency-Key` when retrying a network failure.** That prevents duplicate jobs.
- To show what's already stored without any job, use `GET /api/hub/v1/reports?provider=autocheck&vin=…`.

## 3. Get the result
- **Webhook (preferred):** `report.ready`, `report_job.failed`, `report_job.expired` or `report_job.cancelled`.
  - The payload carries only ids. Fetch the data with your key from `GET /api/hub/v1/reports/{reportId}`.
  - Deduplicate by event `id`.
  - Answer 2xx within 8 seconds. Failed deliveries are retried at 1 min, 5 min, 30 min, 2 h, 6 h and 12 h.
- **Wait mode (no webhook):** `GET /api/hub/v1/report-jobs/{jobId}?wait=25` holds the request up to 25 s and returns as soon as the job finishes. Call it again while `status` is `queued` or `claimed`.

Verifying the webhook (Node):

```ts
import crypto from "node:crypto";
export function verifyGomezHub(secret: string, header: string, rawBody: string, toleranceSec = 300): boolean {
  const parts = Object.fromEntries(header.split(",").map((p) => p.trim().split("=")));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || Math.abs(Date.now() / 1000 - t) > toleranceSec || !parts.v1) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
  const a = Buffer.from(expected, "hex"), b = Buffer.from(String(parts.v1), "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
// header: req.headers["x-gomez-signature"]; use the RAW request body, not re-serialized JSON.
```

## 4. What you get

`GET /api/hub/v1/reports/{id}` returns:
- `schemaVersion`: `autocheck.vehicle_history.v1` (locked 2026-12-16). Reports pulled before that say `v0-draft` and only carry `vin`, `vehicle`, `inspections` and `sections`.
- `data` (text copied exactly as AutoCheck shows it; `null` = not on the page):
  - `vehicle`: year, make, model, `description` (e.g. "SUV 4D (2.5L I4 SEFI Gasoline)"), class, countryOfAssembly, estimatedInService, vehicleUse, lastReportedOdometer. `trim` only when the page has a Trim field.
  - `score` `{value, rangeLow, rangeHigh}`, `glance` (the "at a Glance" rows), `damage`, `odometerChecks`
  - `events[]`: every Detailed Vehicle History row `{date, location, odometer, source, details}`
  - `inspections[]` (`{date:"YYYY-MM-DD", odometer|null, result:"pass"|"fail"|"other"}`), and leftover `sections`.
- `flags`: yes/no answers the hub derives from that text (`null` = not shown): `score`, `scoreRange`, `titleBrandClean`, `lienReported`, `rentalUse`, `accidentReported`, `structuralDamage`, `airbagDeployed`, `openRecall`, `odometerIssue`, `buybackEligible`. Also in `summary.flags`.
- `signals`: flags the hub computes from that data:
  - `recentFail`, `unresolvedFail`
  - `failThenPass[{failDate, passDate, days, miles}]`
  - `odometerRollback[]`
  - `avgMilesPerYear`, `maxGapMilesPerYear`
  - `milesSinceLastTest` and `currentOdometerBelowLastTest`, when you sent `currentOdometer`
  - the `thresholds` that were used

You get the raw rows as well (decision A2), so your app can apply its own rules.

## 5. Errors
Every error is `{ error, code }`.

| Status | Code |
|---|---|
| 400 | `invalid_request`, `idempotency_key_required` |
| 401 | bad or revoked key |
| 403 | `provider_not_allowed`, `insufficient_scope` |
| 404 | not yours or not found |
| 409 | `idempotency_conflict`, `not_cancellable` |
| 410 | `purged` (past retention) |
| 422 | `invalid_vin` (check digit) |
| 429 | `rate_limited` (see `Retry-After`) |
| 503 | `hub_not_configured` |

**Job `errorCode` values:**
- `vin_not_found`, `no_records`
- `login_required`, `mfa_required`, `captcha`, `session_expired`: someone needs to sign in to AutoCheck on the Mac.
- `layout_changed`, `provider_error`, `provider_timeout`
- `identity_mismatch`, `schema_invalid`, `lease_expired`
- `deadline_exceeded`: not run within 24 hours.
- `cancelled`
