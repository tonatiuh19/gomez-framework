# Conversations Package: Audit & Proposal (v2)

Sources: deep audits of `groundwork`, `optimum-credit`, `real-state`, and `gomez-framework` (2026-11-23).
Constraint (v2): **each app owns its database, API routes, provider credentials, and data.**
The package ships **no server, no database tables, no routes**. It ships only `core` and `client`.

---

## 0. TL;DR

```
@tonatiuh19/gomez-conversations
├── /core        pure TypeScript: no DB, no I/O, no env, runs in browser and Node
│   ├── model      canonical types + Zod-free type guards
│   ├── phone      E.164, matching keys, display formatting (libphonenumber-js)
│   ├── sms        GSM-7/UCS-2 segment counter (correct), length limits
│   ├── templates  {{var}} engine, [[optional]] blocks, en/es fallback, autocomplete token
│   ├── status     delivery-status state machine + ranking (never regress)
│   ├── compliance STOP/HELP/START classifier (en+es), quiet hours, Meta 24h/7d window
│   ├── routing    ring planner, caller-ID chain, from-line resolver, voicemail cascade,
│   │              out-of-office backup, dial guard (NANP/911/premium/intl allow-list)
│   ├── twiml      string builders: dial, ring group, screen, voicemail, notice, conference
│   ├── webhooks   signature verify (Twilio, Meta, 360dialog) with injected HMAC,
│   │              payload parsers → normalized InboundEvent / StatusEvent / CallEvent
│   ├── realtime   event schema, channel naming, capability builder (per-user/per-thread)
│   └── links      deep-link build/parse (?thread, ?compose, ?dial, …)
└── /client      React 18/19 + Redux Toolkit
    ├── adapter    ConversationsApi interface ← each app implements it with ITS axios + ITS routes
    ├── store      createConversationsSlice / voiceSlice / linesSlice factories (createAsyncThunk)
    ├── realtime   RealtimeTransport interface + Ably implementation + polling fallback
    ├── voice      VoiceProvider (Twilio Device lifecycle, multi-tab leader election)
    ├── ui         Inbox, ThreadList, Thread, Composer, CallPanel, Dialpad, Lines admin, …
    └── theme      CSS variables (--gc-*) mapped to host shadcn/Tailwind tokens
```

**Why this split works with your rules:**
- `api/index.ts` keeps every route, DB query and provider call inline. It only *imports pure functions* from `@tonatiuh19/gomez-conversations/core`, the same way it imports `twilio`. `check-api-inline` only blocks **relative** imports, so a package import passes.
- Components still never fetch. All I/O goes through `createAsyncThunk` inside the slice factory, and the thunks call the **app's adapter**, which uses the app's own axios instance.
- Logger, toast, i18n, router and auth are injected, so each app keeps `client/utils/logger.ts` (or its own) and its own auth.

**Build caveat (must fix):** `@tonatiuh19/gomez-ui` ships raw `.ts` (`main: ./src/index.ts`). That works for Vite, but **Vercel's Node runtime will not transpile TS inside `node_modules`** when `api/index.ts` imports core. So `core` must ship compiled ESM+CJS `dist/` plus `.d.ts` (tsup). `client` can do the same for consistency.

---

## 1. Cross-repo inventory (what the package must cover)

### 1.1 Channels and features

| Capability | groundwork | optimum-credit | real-state | Package |
|---|---|---|---|---|
| SMS / MMS | ✅ 1 attachment | ✅ 1 attachment | ✅ JSON array | core+client, N attachments |
| WhatsApp | stub | 360dialog, session-only | Twilio, outbound only | channel-agnostic UI, 24h window chip, template-required state |
| Messenger / Instagram | ❌ | ✅ + reply window | ❌ | ✅ (capability flag) |
| Email in thread | separate module | enum only | ✅ O365/IMAP, cc/bcc, signatures, drafts | phase 2: `channel:"email"` with subject/cc in the composer |
| Internal notes | ✅ | ✅ | ✅ | ✅ |
| Group threads | ❌ | ❌ | ✅ participants, fingerprint, auto-title | ✅ (flag) |
| Unknown-sender triage | link / create-prospect / dismiss | + duplicate confirm, create_case | save-contact (mortgage fields) | ✅ generic actions + `renderCreateContactForm` slot |
| Assign / claim | assign (client only) | assign | claim (`FOR UPDATE`) | ✅ assign + claim |
| Status | open/closed (+snoozed unused) | open/snoozed/closed/archived | active/closed (+archived drift) | open/snoozed(until)/closed/archived |
| Priority / tags | ❌ | ❌ | ✅ | ✅ (flag) |
| Templates | en/es bodies, categories, usage | variables_json, sort | email/sms/whatsapp, usage, recents, save-as | ✅ unified, plus "save as template" |
| AI | improve-text, static suggestions | suggest-replies, inbound agent, insights, stats | ❌ | UI slots + core prompt builders; the app runs the model |
| Also-send (fan-out) | ✅ | ✅ + name warning | ❌ | ✅ |
| Scheduled send | ❌ | ❌ | column only | UI + `scheduled_at` in contract; the app runs the cron |
| Blocked numbers | ❌ | ❌ | ✅ calls/sms + counters | ✅ (flag) |
| Opt-out enforcement on staff send | ❌ | ❌ | ❌ | core classifier + `composer.blockedReason` UI state |
| Out-of-office | ❌ | ✅ backups by language, auto-reply | ❌ | core routing rule + settings UI (flag) |
| Billing / quota gate | ❌ | 402 on voice token | 402 + billing denial | generic `QuotaError` → UI banner slot |

### 1.2 Voice

| Capability | groundwork | optimum-credit | real-state | Package |
|---|---|---|---|---|
| Browser softphone | ✅ | ✅ + diagnostics events | ✅ + retry/backoff | `VoiceProvider` (best of the 3) |
| Identity | `admin_{id}` | `admin_{id}` | `broker_{id}` | `identityFor(userId)`, configurable |
| Lines | shared/personal, members, ring numbers, primary | 1 owner per number | main line + personal + delegation | `Line{mode, owner, members, ringNumbers, delegates}` |
| Ring strategy | simultaneous, ≤8 browsers + ≤5 phones | assignee + cell | SIP desk → browser group, 10s | core planner: `simultaneous \| sequential \| desk-first` |
| Forward + "press 1" screen | ✅ | ✅ + 13227 detect | ✅ | ✅ TwiML builders |
| Voicemail cascade | line greetings en/es | user → org | user → tenant (main/personal) | `resolveVoicemail(line, user, tenant)` |
| Recording notice | CA always on | ❌ | ❌ | `recordingNotice: off \| always \| byState(states)` |
| Recording playback | raw Twilio URL | proxy `?token=` | proxy `?token=` + 10s poll | `adapter.recordingUrl(msg)` → app chooses (signed short-lived URL recommended) |
| Transcription / insights | Twilio v3 + Voice Intel | built-in + Anthropic insights | legacy | display contract `transcript{status,text}`, `insights{summary,sentiment,actions,…}` |
| Three-way / conference | ❌ | ✅ presets, DTMF, remove | ❌ | ✅ (flag) TwiML + UI |
| SIP desk phones | ❌ | ❌ | ✅ + NANP guard | core `parseDialTarget` + TwiML |
| AI voice gather | ❌ | ✅ | ❌ | TwiML gather builder; the app runs the AI turn |
| Business hours / IVR / queue | ❌ | ❌ | ❌ | **new** core: `isOpen(hours, tz, now)`, `afterHoursAction`, simple IVR menu builder |
| Number setup | connect / disconnect / sync, take-over, in_use_elsewhere | sync + assign + fix-call-setup | list / assign / configure + delegation | Lines Admin UI over `adapter.lines.*`; purchase / A2P are optional capabilities |

### 1.3 Realtime (today)
- **groundwork:** `admin:{id}:conversations`, used as a "something changed" pulse that triggers a full refetch. 60s poll fallback.
- **optimum-credit:** same channel, with typed events and reducers (`message_status`, `call_insights`, `call_recording`). Also `voice:incoming` / `call-answered`.
- **real-state:** `conversations:all` and `conversation:*`, **granted to every broker (data leak)**. `thread-updated` is sometimes published without a `thread`. The `voice:voicemail` events are not in the capability.

The package defines **one event schema** (§3.4). Each app publishes it from its own server through its own Ably key. Core supplies `channelFor()` and `capabilityFor(user, visibleThreadIds | "user-scoped")`.

---

## 2. Defects found (fix in each app; the package prevents them coming back)

| # | Severity | App(s) | Defect | Fix vehicle |
|---|---|---|---|---|
| 1 | 🔴 legal | all | STOP not enforced on staff/MCP sends; HELP gets no reply | core `classifyKeyword` + `canSend()` check in each app's send route; composer shows "opted out" |
| 2 | 🔴 fraud | gw, oc, rs (browser) | `/voice/twiml` dials any `To` | core `assertDialAllowed(to, policy)` |
| 3 | 🔴 security | oc | 360dialog POST is unsigned | core `verify360dialog` / shared-secret header |
| 4 | 🔴 security | rs | `sms-status` is unsigned; guard is off without `APP_URL` | core `verifyTwilioSignature` with a candidate-URL list; fail closed in prod |
| 5 | 🔴 privacy | rs | Ably `conversation:*` / `conversations:all` reach every broker | core `capabilityFor` gives per-user channels |
| 6 | 🟠 | gw | `voicemail-transcript` is unsigned | same as #4 |
| 7 | 🟠 | all | no UNIQUE on provider message id, so retries create duplicates | app migration (documented in the adoption guide) |
| 8 | 🟠 | gw, oc | in-memory `pendingRecordings` / `pendingDialStatus` are lost on serverless | app: persist to a `webhook_events` table; core supplies `reconcileCallEvents()` |
| 9 | 🟠 | all | shared `unread_count`: one read clears it for everyone | contract supports `unread_for_me`; the app adds a per-user read table when ready |
| 10 | 🟠 | rs, oc | recording/media token in `?token=` | `adapter.recordingUrl()` returns a signed short-lived URL |
| 11 | 🟡 | all | last-10-digit phone matching (US-only), 4–5 duplicate normalizers per repo | core `phone.*` (one implementation) |
| 12 | 🟡 | gw, oc | SMS segment counter wrong for €, ^, {}, emoji | core `smsSegments` (GSM-7 extension = 2 septets, UTF-16 surrogates) |
| 13 | 🟡 | rs | client leaves unknown `{{var}}`, server blanks it | core `renderTemplate(…, {missing:"keep"\|"blank"\|"fallback"})` used on both sides |
| 14 | 🟡 | oc | open `contact`-kind thread doesn't refresh live; voice settings modal uses raw `fetch` (rule violation); two Ably token shapes | fixed on the client migration |
| 15 | 🟡 | rs | `scheduled_at` stored but nothing sends it; `archived` status not in enum | app cron + migration |
| 16 | 🟡 | oc | `sync-twilio` leaks `e.message` | app fix |
| 17 | 🟡 | all | no multi-tab coordination: every tab rings and opens its own Ably socket | client `VoiceProvider` leader election (BroadcastChannel + Web Locks) |
| 18 | 🟡 | rs | client-reported call log (lost if the tab closes) | app: build calls from Twilio status callbacks; core parser |

---

## 3. The contract (heart of the package)

### 3.1 Canonical model (`core/model`)
Generic names: no `client`, `broker`, `ofg`, or `application` ids. App-specific data rides in `ref` and `extra`.

```ts
type Channel = "sms" | "mms" | "whatsapp" | "messenger" | "instagram" | "email" | "call" | "internal" | "system";
type EntityRef = { type: string; id: string | number };          // {type:"client",id:12} | {type:"lead",id:9} | {type:"unknown",id:"+1555…"}

interface ThreadSummary {
  key: string;                     // app-stable id: "client:12", "conv_client_12", uuid… (opaque to the package)
  kind: "direct" | "group";
  subject: EntityRef | null;       // who the thread is "about"
  display: { name: string; subtitle?: string; avatarUrl?: string; badges?: Badge[] };
  address?: string;                // E.164 / email / social handle
  channels: Channel[];
  lastMessage?: { at: string; preview: string; channel: Channel; direction: Direction };
  unread: number;                  // for the current user, if the app supports it
  status: "open" | "snoozed" | "closed" | "archived"; snoozeUntil?: string;
  priority?: "low" | "normal" | "high" | "urgent"; tags?: string[];
  assignee?: UserRef | null; lineId?: string | null;
  replyWindow?: { state: "open" | "human_agent" | "closed"; endsAt?: string };   // Meta / WhatsApp
  compliance?: { optedOut?: boolean; blocked?: boolean };
  participants?: Participant[]; isUnknown?: boolean;
  extra?: Record<string, unknown>;  // app-specific (pipeline_stage, application_id…) for slots
}

interface Message {
  id: string | number; threadKey: string; direction: "inbound" | "outbound" | "internal" | "system";
  channel: Channel; body: string; subject?: string; attachments: Attachment[];
  from?: string; to?: string; sentBy?: UserRef | null; createdAt: string; scheduledAt?: string;
  delivery?: { status: DeliveryStatus; errorCode?: string; errorMessage?: string; at?: string };
  call?: { sid?: string; durationSec?: number; outcome?: CallOutcome; recording?: { available: boolean; durationSec?: number };
           voicemail?: boolean; transcript?: { status: TranscriptStatus; text?: string; error?: string };
           insights?: CallInsights };
  replyToId?: string | number; templateId?: string | number; extra?: Record<string, unknown>;
}
type DeliveryStatus = "pending" | "queued" | "sending" | "sent" | "delivered" | "read" | "failed" | "undelivered" | "canceled";
```

Others: `Line`, `LineMember`, `RingNumber`, `Delegation`, `VoiceSettings` (scope tenant/user/line), `Template`, `BlockedAddress`, `OutOfOfficePeriod`, `Participant`, `ThreeWaySession`, `CallInsights`, `Capabilities`.

### 3.2 Adapter (`client/adapter`): what each app implements
```ts
interface ConversationsApi {
  capabilities(): Promise<Capabilities>;                       // drives what the UI shows
  threads: {
    list(q: ThreadQuery): Promise<Page<ThreadSummary>>;         // view, search, channel, scope, status, page
    get(key): Promise<{ thread: ThreadSummary; messages: Page<Message> }>;
    messages(key, cursor?): Promise<Page<Message>>;
    markRead?(key); setStatus?(key, s, snoozeUntil?); assign?(key, userId|null); claim?(key);
    update?(key, {priority?, tags?, title?}); delete?(key);
    resolveUnknown?: { link(key, ref); createContact(key, form); dismiss(key) };
  };
  send(input: SendInput): Promise<SendResult>;                  // threadKey | to, channel, body, attachments, fromLine, scheduledAt, alsoSendTo[]
  start?(input: StartInput): Promise<SendResult>;
  uploadAttachment?(file: File): Promise<Attachment>;
  searchTargets?(q): Promise<TargetMatch[]>;                    // compose picker: app's clients / leads / contacts
  lookupByPhone?(e164): Promise<TargetMatch | null>;            // incoming-call card
  templates?: CRUD<Template> & { markUsed?(id) };
  ai?: { suggest?(ctx); improve?(text); retryInsights?(msgId); stats?() };
  voice?: { token(); setAvailability(on); log?(call); answered?(sid); clientEvent?(e);
            settings: { get(); save(scope, patch) }; forwarding: { get(); save() };
            recordingUrl(msg): Promise<string>; threeWay?: { presets(); start(); digits(); remove() } };
  lines?: { list(); get(id); save(id, patch); available?(); connect?(); disconnect?(); sync?(); assign?();
            delegations?: CRUD<Delegation>; mainLine?: {get(); save()}; fixSetup?(id?) };
  blocked?: CRUD<BlockedAddress>; outOfOffice?: CRUD<OutOfOfficePeriod>;
  realtimeToken?(): Promise<unknown>;
}
```
- Every method except `capabilities` / `threads.list` / `threads.get` / `send` is **optional**. A missing method hides that UI (no-op, no crash).
- Each app writes `client/conversations/adapter.ts`, which maps its **existing URLs and shapes** to the canonical types. **Zero server changes are needed to adopt the UI.**
- Errors: the adapter throws `ConversationsError{code, message, status}`. Codes include `conversation_closed`, `opted_out`, `blocked`, `quota_exceeded`, `duplicate_contact`, `window_closed`, `forbidden` and `not_found`. The UI maps each code to a localized message.
- For new apps: `docs/conversations-reference-api.yaml`, an OpenAPI spec of recommended routes, plus a `createRestAdapter(axios, baseUrl)` that implements the adapter against it.

### 3.3 Host config (`<ConversationsProvider>`)
```tsx
<ConversationsProvider
  api={adapter}
  user={{ id, name, role, language }}
  permissions={{ can: (action, ctx) => boolean }}     // "send" | "assign" | "lines.manage" | "recordings.listen" | …
  realtime={createAblyTransport({ tokenFn: adapter.realtimeToken, channels: myChannelNames })}
  i18n={{ t, language }}                              // or built-in en/es dictionaries, overridable per key
  navigate={(to) => nav(to)} links={{ thread: (key) => `/admin/conversations?thread=${key}` }}
  notify={toast} logger={logger}                      // the app's logger (client/utils/logger.ts)
  slots={{ ContactPanel, CreateContactForm, ThreadHeaderActions, MessageExtras, QuotaBanner, EmptyState }}
  features={{ groups: true, social: false, threeWay: false, ai: true, email: false }}   // ∩ capabilities
  storageKey="gw"                                     // localStorage namespace
  theme={{ density: "comfortable", radius: "md" }}
/>
```

### 3.4 Realtime event schema (`core/realtime`)
```ts
type ConvEvent =
  | { type: "thread.upsert"; thread: Partial<ThreadSummary> & { key: string } }   // always carries key; full thread optional
  | { type: "thread.read"; key: string; userId?: string | number }
  | { type: "thread.removed"; key: string; reason: "deleted" | "claimed" | "dismissed" | "linked" }
  | { type: "message.new"; threadKey: string; message?: Message }
  | { type: "message.status"; threadKey: string; messageId; delivery }
  | { type: "call.ringing" | "call.answered" | "call.ended"; callSid; threadKey?; answeredBy? }
  | { type: "call.recording" | "call.transcript" | "call.insights"; threadKey; messageId; patch }
  | { type: "voicemail.new"; threadKey; messageId }
  | { type: "badge"; unreadTotal: number };
```
- The client reducer applies events with a full payload directly and refetches when only the key is present. Events are idempotent and keyed by id, with an ordering guard on `at`.
- **Legacy bridges:** each app's adapter can supply `mapLegacyEvent(name, data) → ConvEvent | null`. This lets the new UI consume today's events (`inbound`, `thread-updated`, `message_status`, …) **without changing any server publisher**.
- Fallback: polling (visible tab only, with backoff), a catch-up on `visibilitychange`, and reconnect resync.

### 3.5 Redux
- `createConversationsSlices({ api, name: "gc" })` → `{ reducer, thunks, selectors, actions }`. Mount it under its own key (`gc`), so the **existing `conversations` / `voice` slices stay untouched** until they are removed.
- All thunks are `createAsyncThunk`. They cover stale-response guards (request id per thread/query), pagination de-dup, optimistic send (temp id → reconcile on `message.new`, retry/restore on failure), and debounced search with a late-response drop.
- Normalized state: `threads` (entity adapter keyed by `key`), `messagesByThread`, `ui` (view/filters/active), `voice`, `lines`, `templates`.

---

## 4. `core` catalogue (what gets lifted, from where)

| Module | Function(s) | Lifted from | Notes |
|---|---|---|---|
| phone | `toE164(raw, defaultCountry)`, `matchKeys(e164)` (last10 + full), `formatDisplay`, `isPlaceholder`, `stripInvisible`, `whatsappToE164` | gw `toSmsE164`/`phoneMatchVariants`, oc `toStoredUsPhone`, rs ×4 variants | libphonenumber-js/min; US default, international-safe |
| sms | `segments(text) → {encoding, units, segments, perSegment, remaining}`, `MAX_BODY=1600` | gw, oc `smsSegments` | fixes the GSM-7 extension and surrogate-pair bugs |
| templates | `render(tpl, vars, {lang, missing, optionalBlocks})`, `bodyForLang`, `openVarToken(text, cursor)`, `extractVars`, `validate` | gw templateVars, oc clientCareTemplate, rs template-utils/processTemplateVariables | one engine shared by client and server |
| status | `rank`, `merge(prev, next)` (monotonic), `isPending`, `stage(msg)` (ticks), `fromTwilio`/`from360`/`fromMeta` | gw/oc `TWILIO_SMS_STATUS_RANK`, rs maps ×3 | |
| compliance | `classifyKeyword(body) → stop/help/start/null` (en+es superset), `canSend({optedOut, blocked, window})`, `quietHours(tz, now, window)`, `replyWindow(lastInboundAt, platform, now)` | gw `classifySmsKeyword`, oc `recordSmsOptKeyword` + `inboundAiComplianceKeyword`, rs STOP path, oc `metaReplyWindow` | one keyword list instead of 4 diverging ones |
| routing | `planInboundCall({line, members, ringNumbers, owner, presence, caller, hours, ooo, now}) → RingPlan`, `effectiveLine(line, ownerActive, fallback)`, `mergeRingTargets`, `resolveCallerId(chain)`, `resolveFromLine(lines, selected, threadInbox)`, `resolveVoicemail(tenant, user, line)`, `resolveOooBackup(period, lang)`, `assertDialAllowed(to, policy)`, `parseDialTarget` (NANP/911/933) | gw `buildLineCallPlan`/`effectiveLine`, oc `buildAssigneeDialTwiml` logic/`resolveVoicemailSettings`, rs `resolveSharedLineRingBrokerIds`/`parseSipDialTarget`/`resolveFromLine` | **the app loads the rows, core decides** |
| twiml | `dialRingPlan(plan, urls)`, `screenGather`, `screenAccept`, `voicemail(settings)`, `recordingNotice`, `outboundDial`, `conference`, `aiGather`, `ivrMenu`, `reject` | gw/oc/rs inline TwiML | returns XML strings, zero deps, snapshot-tested against today's output |
| webhooks | `verifyTwilio({authToken, signature, urlCandidates, params, hmacSha1})`, `verifyMeta({rawBody, header, secret, hmacSha256})`, `verify360`, `parseTwilioSms`/`Status`/`Voice`/`Recording`/`Transcription`, `parseMeta`, `parse360`, `reconcileCallEvents` | gw/oc/rs guards, oc `parseMetaMessagingWebhook` | HMAC is injected; `core/node` adds a 3-line binding to `node:crypto` |
| groups | `fingerprint(inbox, phones)` (pure sha256), `autoTitle`, `parseOtherRecipients` | rs `groupConv*` | |
| realtime | `ConvEvent` types, `channelFor(user)`, `capabilityFor(user, scope)`, `toLegacy`/`fromLegacy` helpers | all | |
| links | `buildLink(kind, params)`, `parseLink(search)` | gw `conversationDeepLink`, oc query params, rs `location.state` | |
| time | `listTime(at, {lang, now})`, `clock`, `absolute` | gw `conversationListTime` | Intl-based, no date-fns |
| ai (optional) | `buildSuggestRepliesPrompt`, `buildInsightsPrompt`, `parseInsightsJson` | oc | prompt text only; the app calls its own model |
| alsoSend | `dedupeRecipients`, `retryable(results)` | gw/oc `conversationAlsoSend` | |

Every function has unit tests. TwiML and routing get **golden tests built from each app's current outputs**, so swapping in core is provably behavior-identical.

---

## 5. `client` component catalogue

| Component | Union of features |
|---|---|
| `<ConversationsInbox>` | Responsive 2/3-pane layout: list + thread + optional contact panel (slot). Resizable left pane, collapsible right. Mobile list/thread switch with back button and `100dvh`. Keyboard: `j/k` move, `/` search, `c` compose, `e` close, `⌘↵` send. |
| `<ThreadList>` | Views (all/mine/unassigned/unread/unknown/open/closed/snoozed), scope (mine/shared/all), channel tabs, debounced search with lead matches, infinite scroll + **virtualization**, skeletons, empty/locked/error states, row hover actions (desktop) and a ⋮ menu (mobile), badges (unknown, shared queue, owner, opted-out, blocked, window) |
| `<ThreadView>` | Header (name, subtitle, slot actions, status/assign/claim/priority/tags), ownership notice, grouped bubbles, day dividers, delivery ticks with animation (reduced-motion aware), call cards (duration, outcome, recording player via `recordingUrl`, transcript details, insights), voicemail, media thumbs + lightbox, system events, "new messages" marker, load-older |
| `<Composer>` | Channel switch (allowed by thread + capabilities), internal-note mode, from-line picker, template picker (smart sort, recents, en/es), `{{var}}` autocomplete + preview, segment counter, attachments (N, drag & drop, paste), emoji picker (lazy-loaded), AI suggest/improve slots, schedule send, also-send, opted-out/blocked/window-closed/closed-thread banners, failed-send restore, draft persisted per thread |
| `<ComposeWizard>` | New direct or group thread: target picker (adapter `searchTargets`), raw phone entry, first message |
| `<UnknownSenderBar>` | Link / create contact (slot form) / dismiss |
| `<VoiceProvider>` + `<IncomingCallCard>` + `<CallPanel>` + `<Dialpad>` | Device lifecycle (token refresh with backoff, re-register, error mapping), availability toggle, **multi-tab leader** (one tab registers, others mirror state via BroadcastChannel), incoming card with contact lookup + optional ringtone/Notification API, accept preflight (mic), mute, keypad DTMF tones, audio device picker, three-way control (flag), call-answered dismissal across tabs/users, diagnostics events |
| `<VoiceSettings>` | Availability, forwarding, voicemail (user/tenant/line), greeting text/URL, max seconds, transcribe |
| `<LinesAdmin>` | Lines list, connect/disconnect (typed confirm), sync, assign owner, mode shared/personal, members + ring-browser, ring numbers, ring timeout, greetings en/es, business hours, after-hours action, main line, delegations, "fix call setup" |
| `<TemplatesAdmin>`, `<SaveAsTemplateDialog>`, `<BlockedNumbers>`, `<OutOfOffice>`, `<NavBadge>` | as named |

**Styling:**
- Built on **Radix + Tailwind** classes that reference CSS variables (`--gc-bg`, `--gc-bubble-out`, …). Defaults map to shadcn tokens (`hsl(var(--primary))`), so optimum-credit and real-state match automatically. groundwork (custom `gw-*` CSS, no shadcn) overrides the variables in one file.
- Every component accepts `className` plus `classNames={{ part: "…" }}` for granular overrides, and `slots` for replacement.
- Dark mode via variables; RTL-safe logical properties; accessible (aria-live for new messages and incoming calls, focus traps in dialogs, 44px touch targets).

**i18n:** built-in `en` and `es` dictionaries under the `gc.*` namespace. Hosts may pass `t` to reuse react-i18next, or override single keys. real-state (no i18n today) just uses the built-ins.

---

## 6. Per-app adoption: zero breaking changes

Every step is independently shippable and reversible with a flag (`CONVERSATIONS_UI=legacy|package`, `CONV_CORE_<area>=1`).

**Phase A: core on the server (no UI change)**
1. Install `@tonatiuh19/gomez-conversations`. Nothing is wired yet.
2. **Hotfix the 🔴 items using core:** STOP enforcement, dial guard, unsigned webhooks, real-state Ably capability.
3. Replace inline helpers one area at a time: phone → status → keywords → templates → TwiML → routing. Each swap is guarded by **golden tests** that capture today's outputs first; the swap must reproduce them exactly. Delete the inline copy only after tests pass in production for one deploy.

**Phase B: package UI beside the legacy UI**
4. Write `client/conversations/adapter.ts` against **existing routes**, with `mapLegacyEvent` for today's Ably events. No server changes.
5. Mount the new slices under `gc`, and the inbox at `/admin/conversations-next` (or behind the flag on the same route). Deep links are translated by `parseLink`, so old `?client=` / `?unknown=` / `?contact=` / `location.state` links keep working.
6. Parity checklist per app (features §1 ticked), then a beta with internal users.
7. Flip the route. Keep the legacy page for one release, then remove it along with the old slices.

**Phase C: optional server upgrades (each app, at its own pace)**
- Per-user read state; UNIQUE provider ids; persisted webhook events; status-callback call log; scheduled-send cron; typed `ConvEvent` publishing (`mapLegacyEvent` is no longer needed); signed recording URLs.

**Per-app specifics:**
- **groundwork (suggested pilot):**
  - Adapter: kinds `client`/`contact`/`unknown` → `subject.type`; `ofg_number_id` → `lineId`.
  - UI swap: `gw-*` CSS → variable overrides; slots for `personRecordPath`, `ImproveWithAiButton`, lead search.
  - Keep `createApiThunk`'s 401/409 behavior: the adapter wraps the app's `api` instance, so the interceptors still run.
- **optimum-credit:**
  - Features: social / threeWay / ai / ooo / insights.
  - Slots: `ClientPanelSheet`, create-prospect with `create_case`.
  - Bearer token comes from the app's axios interceptor. Remove the raw `fetch` in voice settings.
- **real-state:**
  - Features: groups / email (phase 2) / blocked / delegations / priority / tags.
  - JWT via the app's axios; billing denial → `QuotaBanner` slot; `location.state` links → `parseLink`.
  - Server hotfix #4/#5 first.

---

## 7. Packaging, versioning, quality

- **Build:** tsup → `dist/{core,core-node,client}/*.{js,cjs,d.ts}`. Subpath exports `./core`, `./core/node`, `./client`, `./client/styles.css`.
- **Dependencies:**
  - `core`: `libphonenumber-js` only.
  - `client` peers: react, react-dom, @reduxjs/toolkit, react-redux, radix primitives (as used by gomez-ui).
  - `client` optional peers: `@twilio/voice-sdk`, `ably`, `emoji-mart`, `@tanstack/react-virtual`.
- **Semver:** a breaking change in the contract types means a major version. Adapters are typed, so an app's `npm run typecheck` catches contract drift.
- **Tests:**
  - Vitest unit tests for all of core, including golden TwiML/routing fixtures from the 3 apps.
  - Client tests with an in-memory `createMockAdapter()` (also used by a **Storybook/Ladle playground** with fake realtime and voice).
  - A contract test kit `runAdapterContract(adapter)` that each app runs against a dev server.
- **Docs:**
  - `packages/conversations/README.md`
  - `docs/conversations-adoption.md` (step-by-step per app)
  - OpenAPI reference routes for new apps
  - an `AGENTS.md` snippet for product repos

---

## 8. Open decisions (questions)

See the chat for the options. In short: pilot app, where the shared types live, styling base, emoji/virtualization deps, the realtime event migration, and the email phase.
