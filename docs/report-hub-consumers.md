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

→ `202 { jobId, status: "queued", deadlineAt, … }`

- **Every call queues a fresh pull.** To show what's already stored without a new pull, use `GET /api/hub/v1/reports?provider=autocheck&vin=…`.
- **Reuse the same `Idempotency-Key` when retrying a network failure.** That prevents duplicate pulls.
- **Pulls only run when someone tells Claude on the Mac to process the queue.** Show "AutoCheck pending" in the UI, never a spinner that blocks check-in.

## 3. Get the result
- **Webhook (preferred):** `report.ready`, `report_job.failed`, `report_job.expired` or `report_job.cancelled`.
  - The payload carries only ids. Fetch the data with your key from `GET /api/hub/v1/reports/{reportId}`.
  - Deduplicate by event `id`.
  - Answer 2xx within 8 seconds. Failed deliveries are retried at 1 min, 5 min, 30 min, 2 h, 6 h and 12 h.
- **Polling (fallback):** `GET /api/hub/v1/report-jobs/{jobId}`.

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
- `data`: VIN, vehicle, and `inspections[]` (`{date:"YYYY-MM-DD", odometer|null, result:"pass"|"fail"|"other"}`), plus draft `sections` until the AutoCheck schema is locked.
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
