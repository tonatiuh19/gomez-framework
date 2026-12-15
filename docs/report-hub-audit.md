# Report Hub: audit and API proposal (v1, AutoCheck first)

Date: 2026-12-15. Sources:
- a deep audit of `gomez-framework` (this repo)
- the earlier audits of `starkeeper` (AutoCheck sandbox) and `optimum-credit` (OFG: CRC, MFSN, SmartCredit)

**Goal:** gomez-framework becomes the **master hub** for third-party reports that have no API: AutoCheck first, then MyFreeScoreNow, SmartCredit and CRC.

How it works:
- **Producer:** Claude on the always-on Mac. It is already logged into those sites in Chrome. It pulls each report from the web page and pushes it into the hub.
- **Consumers:** the other apps (StarKeeper, OFG and others). They request reports and fetch them from the hub over a stable REST API. They never touch the provider sites.

---

## Decisions (2026-12-15)

| # | Topic | Choice |
|---|---|---|
| 1 | How the Mac learns about work | **Only on request.** Someone tells Claude to process the queue. There is no recurring loop. `report_jobs_list` and `report_jobs_claim` stay the same. |
| 2 | Field extraction | **Claude on the Mac** sends the PDF + `autocheck.v1` fields. The hub validates them with zod and enforces the VIN match. |
| 3 | Consumer auth | **One API key per app** (`gmzk_live_…`, hashed, scoped), with HMAC-signed webhooks. |
| 4 | VIN reuse | **Always fresh.** `POST /report-jobs` always queues a new pull. There is no `freshnessDays` and no `force`. |
| 5 | Sharing between apps | **Yes.** `GET /api/hub/v1/reports?vin=` returns stored reports to any consumer allowed for the provider. `report_access_grants` is dropped, and access is decided per provider. |
| 6 | Retention | **Each app chooses.** `hub_consumers.retention_days` is set per app, and a report is purged when the longest retention among the apps that requested it ends. |
| 7 | Waiting | **Queue, expire after 24 h.** `deadline_at = requested_at + 24h`, then a `report_job.expired` webhook. |
| 8 | Schema | The schema will be **built from a real AutoCheck report** the user will share. §5 is only a placeholder. |

---

## 0. TL;DR

```
StarKeeper / OFG / …          gomez-framework (hub)                   Mac (Claude + Chrome)
───────────────────           ─────────────────────                   ─────────────────────
POST /api/hub/v1/report-jobs ─► report_jobs (queued)
   (API key, VIN, callback)                         ◄── MCP report_jobs_claim (lease)
                                                         opens autocheck.com, finds the VIN,
                                                         saves the report as a PDF, extracts its fields
                                                    ◄── MCP report_upload_begin → private Blob upload
                                                    ◄── MCP report_jobs_complete (JSON + blob path)
                              reports (encrypted file + normalized JSON)
webhook (HMAC-signed) ◄────── report.ready
GET /api/hub/v1/reports/:id ─► normalized JSON
GET /api/hub/v1/reports/:id/file ─► PDF bytes (streamed by the hub, never a public URL)
```

- **What we can reuse:** the MCP server with OAuth, the audit log, Blob storage, the cron and housekeep setup, the confirm-before-write pattern, and the Vitest/supertest harness.
- **What we need to build:**
  - consumer API keys
  - the job queue and leases
  - the report store
  - private, encrypted file storage
  - signed webhooks
  - the provider schemas (the AutoCheck schema first)
  - a version-1 REST surface
  - 6 to 8 MCP tools
  - swagger and tests

---

## 1. What already exists here (and whether it can carry the hub)

| Area | Today | Reuse? | Gap |
|---|---|---|---|
| **MCP server** | `/api/mcp` (Streamable HTTP, stateless), `MCP_TOOLS` registry (`api/index.ts:5747`), `executeMcpTool`, per-call row in `mcp_audit_logs` | ✅ The Mac connects as an admin through OAuth, the same "Gomez Framework" connector already used in claude.ai | No hub tools. The scope is a single `gomez.crm.read`, so every MCP token can call every tool. |
| **MCP OAuth** | DCR + PKCE, `mcp_oauth_clients/codes/tokens`, revoke, housekeep | ✅ | Tokens can't be limited to a scope. The Mac's token has full CRM write access. |
| **Admin auth** | `requireAdmin` (`:629`) accepts a cookie/JWT or **any MCP bearer** on every `/api/admin/*` route | ⚠️ | An MCP token is effectively a full admin session. That is acceptable for the agent, but the hub's REST routes need a **separate** auth path. |
| **Machine auth for other apps** | Only `CRON_SECRET` (a shared bearer for crons) | ❌ | We need per-consumer API keys (hashed, scoped, revocable, with last-used time and rate limits). |
| **File storage** | `put(..., { access: "public" })` in 3 places (`:2361`, `:4300`, `:5707`) | ⚠️ | Reports **must not** be public URLs. `@vercel/blob@2.8` supports `access: "private"`, with `get()` used to stream the file. Add AES-256-GCM app-level encryption, OFG-style with a `HUB_REPORT_ENCRYPTION_KEY`. |
| **Upload size** | `express.json({ limit: "16mb" })` and MCP `documents_upload` say "max 12MB" in base64 | ❌ | **Vercel's request body limit is 4.5 MB**, so a 12 MB base64 MCP call fails in production. Base64 inflates size by about 33%, so roughly 3.3 MB of PDF is the real ceiling. Large reports need a **Blob client upload** (presigned): the Mac PUTs directly to Blob, then sends only the path to the hub. |
| **Audit** | `mcp_audit_logs` (90-day purge), `sanitizeMcpArgsForLog` strips `contentBase64` | ✅ | Add a `hub_events` log covering consumer API calls, webhook deliveries and lease changes. Make sure the sanitizer also drops the extracted JSON fields from logs. |
| **Crons** | `process-reminders` (hourly), `db-housekeep` (daily) | ✅ | Add `hub-maintenance` every 5 minutes: expire leases, retry webhooks, time out jobs, purge reports past retention. Hobby/Pro cron frequency needs checking for the plan. |
| **Swagger / tests / types** | `api/swagger.yaml`, 16 `api/*.test.ts`, `shared/api.ts` | ✅ | New paths, tags, `securitySchemes.hubApiKey`, and the `Hub*` types. |
| **Function limits** | `maxDuration: 60` | ✅ | Every call is short. The browser work runs on the Mac, never in the serverless function. |
| **Admin UI** | Contacts, Docs, Tasks, MCP consent… | — | A small **Hub** page showing jobs, reports, consumers and keys, and whether the Mac agent is online. It goes in a later phase, through Redux thunks. |

---

## 2. Data model (new migration `YYYYMMDD_HHMMSS_report_hub.sql`)

```sql
hub_consumers          -- one per app (starkeeper, ofg, …)
  id, public_id, name, slug UNIQUE, status ENUM('active','disabled'),
  allowed_providers JSON,            -- ["autocheck"] | ["autocheck","mfsn",…]
  webhook_url VARCHAR(500) NULL, webhook_secret_ciphertext/iv/tag,
  rate_limit_per_hour INT, created_at, updated_at

hub_api_keys           -- several per consumer, rotation without downtime
  id, consumer_id FK, key_prefix CHAR(12) (shown in UI, e.g. gmzk_live_ab12),
  key_hash CHAR(64) UNIQUE (sha256), scopes JSON,   -- reports:request, reports:read, reports:file
  last_used_at, expires_at NULL, revoked_at NULL, created_by_admin_id, created_at

report_jobs            -- the queue the Mac works through
  id, public_id, consumer_id FK, provider ENUM('autocheck','mfsn','smartcredit','crc'),
  subject_type ENUM('vin','consumer'), subject_key VARCHAR(64),     -- VIN, or consumer ref (later)
  external_ref VARCHAR(120) NULL,    -- StarKeeper visit id / OFG client id
  idempotency_key VARCHAR(120) NULL, UNIQUE(consumer_id, idempotency_key)
  status ENUM('queued','claimed','completed','failed','cancelled','expired'),
  priority TINYINT, attempts TINYINT, max_attempts TINYINT DEFAULT 3,
  lease_owner VARCHAR(120) NULL, lease_expires_at DATETIME NULL,
  error_code VARCHAR(64) NULL, error_message VARCHAR(500) NULL,
  report_id FK NULL, requested_at, claimed_at, completed_at, deadline_at

reports                -- one stored pull (cached and reused within freshness window)
  id, public_id, provider, subject_type, subject_key, report_date DATETIME NULL,
  schema_version VARCHAR(16),        -- "autocheck.v1"
  data_json JSON,                    -- normalized fields (validated server-side with zod)
  file_storage_ref VARCHAR(512) NULL, file_sha256 CHAR(64), file_bytes INT, content_type,
  file_iv/tag (AES-GCM), source ENUM('agent_browser','manual_upload','provider_api'),
  captured_by_admin_id, captured_at, expires_at, purged_at NULL, status ENUM('ready','purged')
  INDEX (provider, subject_key, captured_at)

report_access_grants   -- which consumer may read which report (a cached report can serve many jobs)
  report_id, consumer_id, job_id, granted_at   PK(report_id, consumer_id)

hub_webhook_deliveries
  id, consumer_id, job_id, event, payload_json, attempt, next_attempt_at,
  status ENUM('pending','delivered','failed'), last_status_code, last_error, created_at

hub_agent_heartbeats   -- "is the Mac alive?"
  agent_id VARCHAR(120) PK, admin_id, last_seen_at, last_job_id, meta_json (chrome/session status)
```

**Why separate `reports` from `report_jobs`:** two shops asking about the same VIN in the same week should be served from **one** pull.
- This is controlled by `freshness_days`: a reused report is shared through `report_access_grants`.
- Whether sharing a pull across consumers is allowed is a licensing question (see §7).

---

## 3. REST API for consumers (`/api/hub/v1/*`, API-key auth)

Header: `Authorization: Bearer gmzk_live_…`. Errors are always `{ error: string }`, with these status codes:

| Status | Meaning |
|---|---|
| 401 | bad key |
| 403 | wrong scope or provider |
| 404 | not found or not yours |
| 409 | idempotency conflict |
| 422 | invalid VIN |
| 429 | rate limited |
| 503 | agent offline (only when `requireAgentOnline=true`) |

| Method | Path | Scope | Notes |
|---|---|---|---|
| POST | `/api/hub/v1/report-jobs` | reports:request | Body: `{ provider:"autocheck", vin, externalRef?, freshnessDays?=30, force?=false, callbackUrl? }`, plus an `Idempotency-Key` header. Returns **200** with the report if a fresh cached copy exists, otherwise **202** `{ jobId, status:"queued", estimatedWaitSec }`. |
| GET | `/api/hub/v1/report-jobs/:jobId` | reports:read | Status, attempts, `reportId` once done, and an error code if failed. |
| DELETE | `/api/hub/v1/report-jobs/:jobId` | reports:request | Cancels the job if it is still `queued`. |
| GET | `/api/hub/v1/reports/:reportId` | reports:read | Normalized JSON plus metadata. Only works if this consumer has a grant. |
| GET | `/api/hub/v1/reports/:reportId/file` | reports:file | Streams the decrypted PDF with `Cache-Control: no-store`. Returns 410 after the purge. |
| GET | `/api/hub/v1/reports?provider=autocheck&vin=…` | reports:read | Lookup with no new pull. |
| GET | `/api/hub/v1/status` | any | Agent online/offline, queue depth, and the provider sessions the Mac last reported (AutoCheck: ok/expired). |

**Webhook:** `POST {callbackUrl}` with `X-Gomez-Signature: t=…,v1=HMAC_SHA256(secret, t + "." + body)` and the events `report.ready`, `report_job.failed` and `report_job.expired`.
- Retries back off at 1, 5, 30 minutes, 2 hours and 12 hours.
- Consumers should still poll `GET /report-jobs/:id` as a fallback.

**Admin REST:** `/api/admin/hub/*`, using the `requireAdmin` + Redux path for the UI. It covers:
- consumers CRUD
- create and revoke keys (the key is shown once)
- list jobs and reports
- retry or cancel a job
- view agent heartbeats

---

## 4. MCP tools for the Mac agent (added to `MCP_TOOLS`)

| Tool | R/W | Purpose |
|---|---|---|
| `hub_agent_heartbeat` | W | `{ agentId, sessions:{autocheck:"ok"\|"login_required"} }`. Called every loop tick. It drives `/status` and raises an alert when the AutoCheck session expires. |
| `report_jobs_list` | R | Queued jobs for the given provider(s), in priority and age order. |
| `report_jobs_claim` | W | Leases the oldest job for `leaseSec` (default 600) atomically (`UPDATE … WHERE status='queued' … LIMIT 1`). Returns `{ jobId, provider, vin, instructions, schema }`. |
| `report_upload_begin` | W | Returns a **Blob client-upload token** and path scoped to the job, so a PDF of any size bypasses Vercel's 4.5 MB limit. For small files there is a `contentBase64` fallback under 3 MB. |
| `report_jobs_complete` | W | `{ jobId, blobPath \| contentBase64, data, reportDate }`. The hub checks the `data` field against the zod schema for `autocheck.v1`, **checks that the VIN in `data` matches the job**, hashes, encrypts and re-stores the file, writes the `reports` row, grants access, completes the job and queues the webhook. |
| `report_jobs_fail` | W | `{ jobId, code: "vin_not_found" \| "login_required" \| "captcha" \| "provider_error" \| "no_records", message, retryable }`. |
| `report_jobs_release` | W | Gives a lease back without counting it as an attempt, for example if Chrome crashed. |
| `reports_get` | R | Reads back a stored report, for verification or reuse. |

- The `confirm` handling for writes should **not** apply to these tools. The agent runs unattended and the leases are designed to be repeatable.
- The audit log has to strip `data` and `contentBase64`.
- When the hub queues a job, it can also kick the agent through a Claude scheduled task or `/loop` on the Mac, which polls about every 2–5 minutes. No inbound connection to the Mac is needed.

---

## 5. AutoCheck v1 normalized schema (`autocheck.v1`)

This schema is a draft. It needs to be confirmed against a real report the Mac pulls.

```ts
{
  vin: string;                 // 17 chars, must equal job VIN
  reportDate: string;          // ISO
  vehicle: { year?: number; make?: string; model?: string; trim?: string; body?: string; engine?: string; };
  score?: { value: number; rangeLow: number; rangeHigh: number };   // AutoCheck Score + similar-vehicle range
  ownerCount?: number;
  accidents: { date?: string; description: string; severity?: string }[];
  titleBrands: { brand: string; date?: string; state?: string }[];  // salvage, flood, lemon, etc.
  odometer: { lastReading?: number; lastReadingDate?: string; rollbackIndicator?: boolean; events: { date: string; miles: number; source?: string }[] };
  usage: string[];             // fleet, rental, taxi, lease…
  theft?: boolean; recalls?: number; buybackGuarantee?: boolean;
  eventsCount?: number;
  rawSummaryText?: string;     // ≤ 2,000 chars, for audit only
}
```

The shared types go in `shared/api.ts` (`HubAutoCheckReportV1`, `HubReportJob`, `HubReport`, …). The API imports them with `import type`, and the zod validation stays inline in `api/index.ts`.

---

## 6. Rollout (AutoCheck only)

1. **Migration + schema.sql:** the tables in §2.
2. **Hub core (inline in `api/index.ts`):**
   - API-key middleware `requireHubKey(scope)`
   - rate limiting (a DB counter per hour)
   - AES-GCM file helpers
   - private Blob put/get
   - `/api/hub/v1/*`
3. **MCP:** the §4 tools, and their removal from `confirm` gating.
4. **Webhooks + `/api/cron/hub-maintenance`.**
5. **Swagger:** tag `Hub`, security scheme `hubApiKey`, every path and schema.
6. **Tests:**
   - key auth and scope
   - idempotency
   - cache hit vs job
   - claim race (two claims → one wins)
   - lease expiry
   - VIN mismatch rejection
   - file encryption round trip
   - webhook signature
   - 410 after purge
   - cross-consumer isolation (404)
7. **Admin UI:** a Hub page (consumers, keys, jobs, agent status), using a Redux slice + thunks.
8. **Consumer docs:** `docs/report-hub-consumers.md`, written for StarKeeper first. It covers replacing the sandbox branch in `POST /visits/:id/vehicle-reports` with `POST /api/hub/v1/report-jobs` and a webhook route.

**Phase 2:** MFSN, SmartCredit and CRC use the same queue with `subject_type:'consumer'` and a provider schema each. This brings stricter PII handling, because these are consumer credit reports: a shorter retention, a scoped consumer reference instead of names or SSNs in jobs, and a separate encryption key.

---

## 7. Risks to keep visible

- **License and terms:** the reports are pulled under one AutoCheck membership and passed on to other businesses' apps. That may count as resale or redistribution under Experian's member agreement, and the same applies to sharing one cached pull across consumers.
  - StarKeeper's own Experian approval is still pending.
  - The hub keeps a full audit trail of who requested what, which helps either way.
  - Get the Experian rep's view in writing.
- **Single point of failure:** one Mac, one Chrome session. The design shows this through heartbeat, `/status`, job deadlines and failure codes. The Mac should run as a dedicated macOS user with FileVault, and leave no PDFs on disk after upload.
- **Automation fragility:** a site redesign, CAPTCHA, MFA or logout fails the job with a clear code, and the admin is notified. The hub is never silently empty.
- **Prompt injection:** the agent reads third-party pages, so the hub must not trust anything in `data` beyond the schema. It must enforce the VIN match and never let tool arguments change the routing.
