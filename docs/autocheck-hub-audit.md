# AutoCheck through the Report Hub: focused audit (v1)

Date: 2026-12-15.

**Scope:** AutoCheck only. This document narrows `docs/report-hub-plan.md` for the first build. Where the two disagree on AutoCheck, this one wins.

**Evidence used:**
- a screenshot of Cesar's Claude pulling AutoCheck for the test vehicle;
- StarKeeper's code at `../starkeeper`, commit `cfc9e46`;
- the gomez-framework audit in `docs/report-hub-audit.md`.

---

## Decisions (2026-12-15, AutoCheck round)

| # | Decision |
|---|---|
| A1 | **Data only, no files.** Remove `file_*` handling for AutoCheck and drop `hub_uploads` and `/reports/:id/file` from v1. `contentBase64` is not accepted. |
| A2 | **Flags are computed in both places.** The hub computes the §4 signals and also returns the raw `inspections` rows, so StarKeeper (or any consumer) can show the hub's flags or apply its own rules. The signal thresholds are returned with each signal. |
| A3 | **A `bar` provider is added to the hub, pulled by Claude** from the state BAR smog site by VIN. It sits next to StarKeeper's official BAR API, not instead of it. Schema: `bar.inspection_history.v1` (§3b). |
| A4 | **The scope of the AutoCheck page is pending.** A draft question to Cesar asks for a full-page capture before the schema is frozen. |

---

## 1. What the real sample tells us

**Test vehicle:** a 2011 Toyota RAV4, VIN `2T3BF4DV1BW085448`. The VIN's check digit is valid: position 9 is `1`, which is what the formula gives. Cesar's Claude, logged into AutoCheck, returned this:

| Date | Miles | Result |
|---|---|---|
| 10/07/2026 | 194,826 | Passed |
| 10/02/2026 | 194,730 | **Failed** |
| 09/21/2024 | 189,791 | Passed |
| 06/27/2023 | 187,330 | Passed |
| 06/16/2020 | 132,968 | Passed |
| 10/05/2019 | 128,196 | Passed |
| 10/09/2017 | 107,147 | Passed |

Claude also said: *"AutoCheck only shows the date, the mileage and pass or fail. The full inspection [detail is on the state smog check site,] BAR. I can pull it from there by VIN the same way."*

**Conclusions:**
1. **What StarKeeper needs from AutoCheck is the emissions inspection history with the odometer reading at each test.**
   - It is not the "full vehicle history report" (accidents, owners, title) that the earlier placeholder schema assumed.
   - Those sections may also exist on the AutoCheck page, but nothing proves it yet.
   - The schema must make the inspection rows **required** and every other section **optional**.
2. **AutoCheck's unique value is the odometer reading at each test.**
   - StarKeeper already calls BAR's official API (`fetchBarHistory`, `starkeeper/api/index.ts:451`, DCA endpoint `…/barinspectionhistory/Vehicle/GetTestHistory`, headers `app_id`/`app_key`).
   - BAR returns `{ result, testDate, certificate, referee }` and program info (`starRequired`, `refereeDirected`). It does **not** return mileage.
   - Combining the two gives the complete picture.
3. **Getting BAR data through the browser is unnecessary.** StarKeeper already has an official BAR API route, so we should not have the Mac scrape the BAR site.
   - One check is needed: `BAR_APP_ID` and `BAR_APP_KEY` are not set in the local `.env`. Someone must confirm they are set in Vercel production.
   - Until they are, StarKeeper's BAR lookup returns `configured:false`.
4. **The dates in the sample come as `MM/DD/YYYY` and the miles have thousands separators.** The hub must store ISO dates and integer miles. The agent should send them normalized, and the hub validates and also accepts the US formats and normalizes them itself, so a formatting slip can't fail a job.
5. **The pattern Claude spotted can be computed exactly** ("failed Oct 2, passed five days later"). It should come from the hub's code, not from Claude's wording (§4).

---

## 2. Current state, AutoCheck-relevant only

| Where | What exists | Status |
|---|---|---|
| gomez-framework | The MCP server with OAuth, the tool registry, the audit log, Blob storage, crons and tests | Reusable. There are **no** hub tables, keys, routes or tools yet. |
| gomez-framework | `requireAdmin` accepts any MCP bearer token, and Blob uploads are `access:"public"` | Must not be reused for hub data (see `report-hub-audit.md` §1). |
| StarKeeper | `vehicle_reports` (sandbox HTML, consent, 90-day purge); `POST /api/admin/visits/:id/vehicle-reports` returns **503 in `live` mode** | The integration point: `live` mode calls the hub. |
| StarKeeper | The `fetchAutoCheck()` stub and `lookup_log.provider='autocheck'` | Fake API shape and never called. Replace it with the hub client. |
| StarKeeper | Check-in calls `lookupVin` for `bar` (smog mode) and `vinaudit` in parallel (`client/pages/admin/CheckIn.tsx:302`) | This is where an AutoCheck request would start, and where the flag would show. |
| StarKeeper | `visits` stores the odometer at check-in | Enables the "miles since the last test" check (§4). |
| StarKeeper | No machine auth, no webhook receiver, no MCP | It only needs to **call** the hub and **receive** one webhook. |

---

## 3. Schema `autocheck.vehicle_history.v1` (replaces the placeholder in the plan, §6.1)

```ts
{
  vin: string;                       // 17 chars, must equal job VIN (hard gate)
  pulledAt: string;                  // ISO timestamp when the agent read the page
  vehicle?: { year?: number; make?: string; model?: string; trim?: string };
  inspections: Array<{               // REQUIRED, may be [] (→ result "no_records" if page says none)
    date: string;                    // ISO YYYY-MM-DD (hub also accepts MM/DD/YYYY and normalizes)
    odometer: number | null;         // integer miles (hub strips commas); null if not shown
    result: "pass" | "fail" | "other";   // "Passed"/"Failed" normalized; anything else → other + rawResult
    rawResult?: string;
    type?: "emissions" | "safety" | "unknown";
  }>;
  // Optional sections: only if present on the page. Confirm with a full-page capture (Q1)
  score?: { value: number; rangeLow?: number; rangeHigh?: number };
  ownerCount?: number;
  accidents?: Array<{ date?: string; description: string }>;
  titleBrands?: Array<{ brand: string; date?: string; state?: string }>;
  otherOdometerEvents?: Array<{ date: string; odometer: number; source?: string }>;
  pageSectionsSeen: string[];        // e.g. ["inspections"], so we know what AutoCheck actually showed
}
```

**Validation in the hub** (zod, inline in `api/index.ts`):
- The VIN matches the job, and the check digit is valid.
- Dates parse, are not in the future, and are on or after 1981.
- Each odometer reading is an integer from 0 to 2,000,000.
- No duplicate `(date, result)` rows.
- Rows are sorted newest first, and the hub sorts them itself anyway.
- Any failure returns `schema_invalid` with the failing paths. The job stays claimed so Claude can fix the data and resend.

**(Superseded by A1: data only.)** Earlier note: the file is optional for AutoCheck v1. This is a change from the plan, which required a PDF.
- The screenshot shows Claude reading the data, not printing the page.
- If the agent can print the page to PDF, the hub stores it (encrypted, private).
- Otherwise the job completes with data only.
- This avoids blocking the build on the upload path (G0).

### 3b. Schema `bar.inspection_history.v1` (provider `bar`, subject: vehicle VIN; draft until a sample arrives)

```ts
{
  vin: string; pulledAt: string;
  vehicle?: { year?: number; make?: string; model?: string };
  program?: { starRequired?: boolean; refereeDirected?: boolean; programArea?: string };
  inspections: Array<{
    date: string; result: "pass" | "fail" | "other"; rawResult?: string;
    certificate?: string; referee?: boolean;
    stationName?: string; stationNumber?: string; inspectorLicense?: string;
    odometer?: number | null;
    testType?: string;                 // initial / retest / change of ownership…
    failReasons?: string[];            // e.g. "OBD: catalyst", "Visual: EGR" (the 'full inspection detail' Claude mentioned)
    emissions?: Record<string, string | number>;   // per-gas readings if shown
  }>;
  pageSectionsSeen: string[];
}
```

- **Identity gate:** same as AutoCheck (VIN match plus check digit).
- **Signals:** the same engine runs over the BAR rows. One extra signal compares the two sources: `cross_source_mismatch`, set when an AutoCheck row and a BAR row on the same date disagree on the result.
- **Merged view:** `GET /api/hub/v1/vehicles/:vin/inspection-history` returns the latest AutoCheck and BAR reports combined into one timeline, matched by date. The timeline takes **mileage from AutoCheck** and **fail reasons and certificates from BAR**, and records which source each field came from. The full merged view is in **read scope**.

---

## 4. Signals the hub computes (deterministic code, never from Claude's text)

These are computed from `inspections` plus, optionally, the odometer the consumer sends with the job (`currentOdometer`, which StarKeeper has at check-in):

| Signal | Rule | Sample result |
|---|---|---|
| `last_result` | the newest row's result | `pass` (10/07/2026) |
| `recent_fail` | any `fail` in the last 24 months | **true** (10/02/2026) |
| `fail_then_pass` | a `fail` followed by a `pass` within 30 days, with the gap in days and miles | **true**: 5 days, 96 mi |
| `unresolved_fail` | the newest row is a `fail` | false |
| `odometer_rollback` | a reading lower than an earlier one (with a 50 mi tolerance) | false |
| `avg_miles_per_year` | from the oldest reading to the newest | ~9,500 (107,147 → 194,826 over ~9 years) |
| `max_gap_miles_per_year` | the highest rate between two consecutive tests | ~18,100/yr (2020 → 2023) |
| `miles_since_last_test` | `currentOdometer` minus the newest odometer reading; flagged if negative | needs the check-in value |
| `days_since_last_test` | today minus the newest date | |
| `test_count` | number of rows | 7 |

- **Where they live:** signals are stored in `hub_reports.summary_json`, so they're safe to list and contain no personal data, and returned under `signals` by `GET /reports/:id`.
- **Thresholds** (24 months, 30 days, 50 mi) are constants in the provider registry, and each signal reports the threshold it used.
- **What StarKeeper does with them:** it only renders the flags. It does not recompute them.

---

## 5. AutoCheck-only build scope (gomez-framework)

### In
1. **Migration:** `hub_consumers`, `hub_api_keys`, `hub_subjects` (vehicle only), `hub_jobs`, `hub_reports`, `hub_report_access`, `hub_outbox`, `hub_agents`, `hub_events` and `hub_rate_counters`.
   - `hub_uploads` stays only if the PDF path is confirmed.
   - The consumer-personal-data columns are added now as nullable fields with no logic behind them, so the credit providers later need no second structural change.
2. **Security core:** `requireHubKey(scope)`, keys starting with `gmzk_`, a database rate limit, and an AES-GCM key ring (`HUB_KEYS_JSON`, `HUB_ACTIVE_KEY_ID`).
   - **`requireAdmin` will reject `gmzk_` tokens.**
   - Private Blob storage.
3. **REST `/api/hub/v1`:**
   - `GET /status`
   - `POST /report-jobs` with `{ provider:"autocheck", vin, externalRef?, currentOdometer?, callbackUrl? }` and an `Idempotency-Key` header
   - `GET` and `DELETE /report-jobs/:id`
   - `GET /reports/:id` (data plus signals)
   - `GET /reports/:id/file` (if a file exists)
   - `GET /reports?vin=` (summaries plus signals; sharing allowed per decision D5)
   - `POST /webhooks/test`
4. **MCP tools for the Mac:**
   - `hub_agent_checkin`, `hub_jobs_list`, `hub_jobs_claim`, `hub_jobs_heartbeat`, `hub_jobs_complete` (data only, A1), `hub_jobs_fail` and `hub_jobs_release`.
   - Presigned and chunked uploads are deferred until a PDF is actually needed.
5. **Job state machine** with atomic claim and lease, a 24-hour deadline, `max_attempts=3`, and the error codes from plan §7.4. Codes relevant to AutoCheck: `vin_not_found`, `no_records`, `login_required`, `session_expired`, `captcha`, `layout_changed` and `provider_error`.
6. **Signals engine (§4):** pure functions, also duplicated into `api/hubHelpers.ts` for unit tests only.
7. **Outbox and signed webhooks:** delivered inline after completion. The `/api/cron/hub-maintenance` cron handles retries, expiry, lease expiry and purges.
8. **Admin:** `/api/admin/hub/*` plus a Hub page covering consumers, keys, the queue, reports, the agent's session status, and a manual entry form for when the Mac is down (it uses the same validation).
9. **Agent runbook:** `docs/hub-runner-skill.md`, the AutoCheck steps that Claude on the Mac follows when told "process the hub queue".
10. **Swagger**, `shared/api.ts` types, `.env.example`, and tests (plan §11, AutoCheck cases plus the signals tests with the RAV4 sample as a fixture).
11. **`docs/report-hub-consumers.md`:** how StarKeeper calls the hub.

### Out (later phases)
- Credit providers, personal-data logic and identity matching.
- Presigned and chunked uploads.
- The SDK package.
- ~~BAR through the hub~~. It is now **in** scope (A3).

### StarKeeper follow-up (separate repo, after the hub ships)
- `live` mode replaces the 503 with `POST /api/hub/v1/report-jobs`.
- A new route `POST /api/webhooks/gomez-hub` that verifies the signature, fetches the report and stores it on the visit.
- `vehicle_reports` gains `external_report_id`, `source` and `data_json`.
- The visit sheet shows a "Smog history" panel: a table plus flags.
- Check-in passes `currentOdometer`.
- Delete the `fetchAutoCheck` stub.

---

## 6. Risks specific to AutoCheck

| Risk | Note |
|---|---|
| **Experian approval in progress** | StarKeeper was presented to Experian in *safety inspection* mode (`cfc9e46`), yet the data now being pulled is *smog* inspection history from an AutoCheck dealer login. If Experian reviews how StarKeeper uses AutoCheck, those two stories must agree. Cesar should confirm what the active AutoCheck account allows. |
| **Only one sample seen, and only part of the page** | The screenshot shows the inspection section only. We don't yet know whether AutoCheck also shows title, owner and accident sections for this account. Q1 fixes this. |
| **Reports wait until someone asks Claude (D1)** | A check-in can't show AutoCheck data within seconds. StarKeeper must treat the result as asynchronous: "AutoCheck pending", and the panel fills in when the webhook arrives. |
| **Sharing reports between consumers (D5)** | This is fine for one company's apps, but riskier if other shops become consumers. The hub logs every read. |
| **Session or layout changes** | These fail with a clear code, the Hub page shows "AutoCheck: login required", and the job expires after 24 hours with a webhook. |

---

## 7. Discovery results (2026-12-15, Cesar's Claude inventory)

### AutoCheck: blocked, no report reached
- **Portal:** `https://www.autocheck.com/members/login.do` asks for a Customer ID and password, with no MFA seen. It leads to `/members/gateway`.
  - The heading reads "AutoCheck Elite Dealer", but the account tier is unconfirmed.
  - **The gateway has no VIN search.** Every menu item loops back to the gateway.
- **Not yet known:** the report URL pattern, the report sections, the credit/limit counter, and the messages for a VIN with no history or an invalid VIN.
- **⚠️ The source of the miles in the first screenshot is unverified.**
  - Its 7 dates and results match BAR exactly, but BAR shows no odometer, and this run never reached an AutoCheck report.
  - Before treating `odometer` as AutoCheck data, we need the path that produced that table. It could be a report opened another way, an earlier session, or something Claude inferred.
  - Until then, the RAV4 fixture keeps the miles only as a **test fixture**, not as verified provider output.

### BAR (public site `https://www.bar.ca.gov/inspection`)
- **Access:**
  - No login needed.
  - **A Cloudflare Turnstile check runs on every search.** It passed by itself in Cesar's normal Chrome, but blocked the Claude desktop browser.
  - Data is updated daily at midnight. No limits are shown.
- **Results** render on the same page (the URL doesn't change), and **there is no detail view**.
- **Header block fields:**
  - `STAR Certification Required` (YES/NO)
  - `Referee Certification Required` (YES/NO)
  - `Program Area` (e.g. ENHANCED, or UNKNOWN for an invalid VIN)
  - a count line, `N inspection result(s) for VIN # <VIN>`
- **Table columns:**
  - Make, Model, Model Year
  - Inspection Type (`SMOG CHECK`)
  - Date / Time (`MM/DD/YYYY hh:mm AM/PM`)
  - Result (`PASS`/`FAIL`)
  - Certificate Number (`N/A` on a fail)
- **Not on the public site:** station, inspector, odometer, test type, OBD, visual/functional results, and emission readings. Those are only on the printed VIR, or available through BAR licensee/data channels.
- **No-history and invalid VIN:** both show `0 inspection result(s)`. An invalid VIN gives no error. The hub must validate the check digit **before** queuing, because the site won't catch a bad VIN.

### Consequences
1. **The BAR browser provider duplicates StarKeeper's official BAR API.** The API already returns the date, result, certificate, referee flag and program info (STAR, referee). The browser route adds only a time of day and the model trim, at the cost of a Turnstile check on every search. **Recommendation: drop the `bar` hub provider (it reverses A3), or keep it only as a fallback** for when the BAR API credentials are missing in production.
2. **`bar.inspection_history.v1` is reduced to what actually exists:**
   - `{ vin, pulledAt, program:{starRequired, refereeRequired, programArea}, inspections:[{ dateTime, result, certificate|null, inspectionType, make, model, modelYear }] }`
   - The `failReasons`, `emissions`, `station` and `odometer` fields are removed.
3. **The AutoCheck schema stays a draft (gate G0 not met)** until the report path is known. Mileage per test is AutoCheck's only unique value over BAR, so verifying it is the top priority.
