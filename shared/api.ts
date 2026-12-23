/**
 * Shared types between client and API.
 *
 * From api/index.ts: use `import type` only — never runtime-import this
 * module (Vercel serverless will 500 with ERR_MODULE_NOT_FOUND).
 */

/** Response for GET /api/demo */
export interface DemoResponse {
  message: string;
}

/** Response for GET /api/ping */
export interface PingResponse {
  message: string;
}

/** Response for GET /api/health */
export interface HealthResponse {
  status: string;
  timestamp: string;
  prod: boolean;
}

/** Discovery wizard chapter keys (order matches the guided flow). */
export type DiscoveryChapterKey =
  | "contact"
  | "outcome"
  | "users"
  | "pipeline_crm"
  | "messaging_portals"
  | "ops"
  | "strategy"
  | "wrap";

export interface DiscoveryContactData {
  company_name: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  industry: string;
  prepared_for: string;
  target_go_live: string;
}

export interface DiscoveryOutcomeData {
  primary_pains: string[];
  secondary_pains: string[];
  other_pain: string;
  success_90_days: string;
  day_to_day_owner: string;
}

export interface DiscoveryUsersData {
  staff_logins: number | "";
  client_logins: number | "";
  partner_logins: number | "";
  roles: string[];
  other_role: string;
  role_visibility_notes: string;
  mobile_needs: string[];
  languages: string[];
  other_language: string;
}

export interface DiscoveryPipelineCrmData {
  stages: string[];
  all_stages_required: string;
  optional_stages_note: string;
  stage_change_actions: string[];
  other_stage_action: string;
  people_kinds: string[];
  other_people_kind: string;
  pipeline_separate: string;
  duplicate_rules: string[];
  source_of_truth: string[];
  source_of_truth_detail: string;
  replace_source: string;
}

export interface DiscoveryMessagingPortalsData {
  channels: string[];
  other_channel: string;
  message_audiences: string[];
  logging_requirement: string;
  staff_lines_count: number | "";
  shared_line_ok: string;
  need_templates: string;
  portal_types: string[];
  login_preference: string;
  portal_features: string[];
  other_portal_feature: string;
}

export interface DiscoveryOpsData {
  payment_needs: string[];
  processor_preference: string;
  other_processor: string;
  collections_workflow: string;
  document_types: string;
  upload_constraints: string;
  approvals: string[];
  existing_storage: string[];
  other_storage: string;
  scheduling_needs: string[];
  reminder_audience: string;
  preferred_timing: string;
  client_ready_meaning: string;
  field_needs: string[];
  cities_vendors: string;
  integration_style: string[];
}

export interface DiscoveryStrategyData {
  integrations: string[];
  other_integration: string;
  credit_vendor_apis: string;
  must_keep_tools: string;
  dashboard_items: string[];
  manual_reports: string;
  ai_interest: string[];
  brand_model: string[];
  white_label_industry: string;
  public_website: string;
  data_sensitivity: string[];
  regulated_detail: string;
  audit_needs: string[];
  access_model: string;
  phase1_outcome_1: string;
  phase1_outcome_2: string;
  phase2_can_wait: string;
  budget_ballpark: string;
  hard_deadline: string;
  decision_maker: string;
}

export interface DiscoveryWrapData {
  planned_attachments: string[];
  notes: string;
}

export type DiscoveryChapterDataMap = {
  contact: DiscoveryContactData;
  outcome: DiscoveryOutcomeData;
  users: DiscoveryUsersData;
  pipeline_crm: DiscoveryPipelineCrmData;
  messaging_portals: DiscoveryMessagingPortalsData;
  ops: DiscoveryOpsData;
  strategy: DiscoveryStrategyData;
  wrap: DiscoveryWrapData;
};

export interface DiscoverySubmissionPayload {
  publicId: string;
  status: "draft" | "submitted";
  currentChapter: DiscoveryChapterKey;
  contact: DiscoveryContactData;
  outcome: DiscoveryOutcomeData;
  users: DiscoveryUsersData;
  pipeline_crm: DiscoveryPipelineCrmData;
  messaging_portals: DiscoveryMessagingPortalsData;
  ops: DiscoveryOpsData;
  strategy: DiscoveryStrategyData;
  wrap: DiscoveryWrapData;
}

export interface DiscoveryCreateResponse {
  publicId: string;
  resumeToken: string;
  currentChapter: DiscoveryChapterKey;
  submission: DiscoverySubmissionPayload;
}

export interface DiscoverySaveChapterResponse {
  publicId: string;
  currentChapter: DiscoveryChapterKey;
  saved: true;
}

export interface DiscoverySubmitResponse {
  ok: true;
}

export interface DiscoveryResumeResponse {
  ok: true;
}

/** CRM staff roles */
export type AdminRole = "platform_owner" | "admin";
export type AdminStatus = "active" | "inactive" | "suspended";

export interface AdminUser {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  role: AdminRole;
  status: AdminStatus;
  preferredLanguage: "en" | "es";
  phone: string | null;
  lastLoginAt: string | null;
  /** WhatsApp assignee only (César / WHATSAPP_ASSIGNED_ADMIN_ID). */
  whatsappEnabled?: boolean;
  /** Same gate as WhatsApp — Conversations hub unlocked for assignee. */
  conversationsEnabled?: boolean;
}

export interface AuthMeResponse {
  user: AdminUser;
}

/** CRM address-book contact (not pipeline clients). */
export interface CrmContact {
  id: number;
  publicId: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  preferredLanguage: "en" | "es";
  adminNotes: string | null;
  assignedAdminId: number | null;
  createdByAdminId: number | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CrmContactWritePayload {
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  company?: string | null;
  preferredLanguage?: "en" | "es";
  adminNotes?: string | null;
  assignedAdminId?: number | null;
  /** Required to create when a phone/email duplicate exists. */
  confirmDuplicate?: boolean;
}

export interface CrmContactsListResponse {
  contacts: CrmContact[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export type ConversationHubKind = "contact" | "unknown";
export type ConversationChannel = "whatsapp" | "internal";
export type ConversationStatus = "open" | "snoozed" | "closed" | "archived";

export interface ConversationHubItem {
  kind: ConversationHubKind;
  contactId: number;
  displayName: string;
  phone?: string | null;
  email?: string | null;
  lastMessageAt?: string | null;
  lastMessagePreview?: string | null;
  /** Direction of the newest message (inbound = customer wrote last). */
  lastMessageDirection?: "inbound" | "outbound" | "internal" | "system" | null;
  unreadCount: number;
  status: ConversationStatus;
  assignedAdminId?: number | null;
  assignedAdminName?: string | null;
  channels: ConversationChannel[];
  primaryConversationId?: number | null;
  crmContactId?: number | null;
  unknownContactId?: number | null;
}

export interface ConversationMessage {
  id: number;
  conversationId: number;
  direction: "inbound" | "outbound" | "internal" | "system";
  channel: ConversationChannel;
  body: string | null;
  mediaUrl?: string | null;
  mediaContentType?: string | null;
  mediaFilename?: string | null;
  fromAddress?: string | null;
  toAddress?: string | null;
  sentByAdminId?: number | null;
  sentByAdminName?: string | null;
  providerMessageId?: string | null;
  providerStatus?: string | null;
  templateName?: string | null;
  errorMessage?: string | null;
  metadataJson?: Record<string, unknown> | null;
  createdAt: string;
}

export interface ConversationTemplate {
  id: number;
  name: string;
  channel: ConversationChannel;
  kind: "session" | "hsm";
  subject: string | null;
  body: string;
  hsmName: string | null;
  hsmLanguage: string | null;
  isActive: boolean;
  sortOrder: number;
}

export interface ConversationsAccessResponse {
  enabled: boolean;
  whatsappEnabled: boolean;
  businessE164: string | null;
}

export interface ConversationsListResponse {
  contacts: ConversationHubItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ConversationTimelineResponse {
  kind: ConversationHubKind;
  contact: ConversationHubItem;
  messages: ConversationMessage[];
}

export interface ConversationSendResponse {
  ok: boolean;
  conversationId: number;
  messageId: number;
  providerStatus: string | null;
  error: string | null;
  contactId?: number;
  unknownContactId?: number;
}

export interface AuthVerifyOtpResponse {
  user: AdminUser;
}

export interface TeamListResponse {
  members: AdminUser[];
}

/** CRM task priority */
export type CrmTaskPriority = "none" | "low" | "medium" | "high" | "urgent";

export interface CrmWorkflowStatus {
  id: number;
  keySlug: string;
  name: string;
  category: "triage" | "active" | "done";
  color: string | null;
  sortOrder: number;
  isInitial: boolean;
  isTerminal: boolean;
}

export interface CrmWorkflow {
  id: number;
  publicId: string;
  name: string;
  slug: string;
  isDefault: boolean;
  statuses: CrmWorkflowStatus[];
}

export interface CrmTaskListItem {
  id: number;
  publicId: string;
  taskKey: string;
  title: string;
  priority: CrmTaskPriority;
  statusId: number;
  statusKey: string;
  statusName: string;
  statusColor: string | null;
  assigneeAdminId: number | null;
  assigneeName: string | null;
  dueAt: string | null;
  startAt: string | null;
  updatedAt: string;
}

export interface CrmTaskDetail extends CrmTaskListItem {
  description: string | null;
  extraNotes: string | null;
  workflowId: number;
  reporterAdminId: number | null;
  parentTaskId: number | null;
  blockedReason: string | null;
  estimateMinutes: number | null;
  version: number;
  watchers: number[];
  checklist: Array<{
    id: number;
    title: string;
    isDone: boolean;
    required: boolean;
    sortOrder: number;
  }>;
  comments: Array<{
    id: number;
    body: string;
    authorAdminId: number;
    authorName: string;
    createdAt: string;
  }>;
  dependencies: Array<{
    id: number;
    dependsOnTaskId: number;
    dependsOnTaskKey: string;
    depType: "blocks" | "blocked_by" | "relates";
  }>;
  timeEntries: Array<{
    id: number;
    minutes: number;
    note: string | null;
    adminId: number;
    workedOn: string | null;
    createdAt: string;
  }>;
  events: Array<{
    id: number;
    eventType: string;
    payload: unknown;
    actorAdminId: number | null;
    createdAt: string;
  }>;
  documents: Array<{
    publicId: string;
    title: string;
    filename: string;
    blobUrl: string | null;
    linkRole: string | null;
  }>;
}

export interface CrmTaskListResponse {
  tasks: CrmTaskListItem[];
  page: number;
  limit: number;
  total: number;
}

export interface CrmWorkflowsResponse {
  workflows: CrmWorkflow[];
}

export interface CrmCalendarEvent {
  id: number;
  publicId: string;
  title: string;
  description: string | null;
  eventType: "staff" | "meeting" | "deadline" | "other";
  startsAt: string;
  endsAt: string | null;
  allDay: boolean;
  rrule: string | null;
  taskId: number | null;
  organizerAdminId: number | null;
}

export interface CrmCalendarTaskChip {
  id: number;
  publicId: string;
  taskKey: string;
  title: string;
  dueAt: string;
  priority: CrmTaskPriority;
  assigneeAdminId: number | null;
  statusKey: string;
}

export interface CrmCalendarResponse {
  events: CrmCalendarEvent[];
  tasks: CrmCalendarTaskChip[];
  from: string;
  to: string;
}

export interface CrmDocument {
  id: number;
  publicId: string;
  title: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  blobUrl: string | null;
  folder: string | null;
  tags: string[];
  uploadedByAdminId: number | null;
  createdAt: string;
}

/** Admin integration readiness flags (no secrets). */
export interface AdminIntegrationsResponse {
  blob: { configured: boolean };
  resend: { configured: boolean };
  anthropic: { configured: boolean; model: string };
  mcp: { oauth: boolean; note: string };
  mailFrom: string;
}

export interface CrmDocumentListResponse {
  documents: CrmDocument[];
  page: number;
  limit: number;
  total: number;
}

export interface ReminderFlowStep {
  id: number;
  stepOrder: number;
  stepType: "send_email" | "internal_alert";
  delayMinutes: number;
  label: string | null;
  subject: string | null;
  body: string | null;
}

export interface ReminderFlow {
  id: number;
  publicId: string;
  name: string;
  description: string | null;
  triggerEvent: string;
  audience: "staff" | "external" | "both";
  isActive: boolean;
  steps: ReminderFlowStep[];
  updatedAt: string;
}

export interface ReminderFlowListResponse {
  flows: ReminderFlow[];
}

export interface AdminNotification {
  id: number;
  kind: string;
  title: string;
  body: string | null;
  href: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface AdminNotificationListResponse {
  notifications: AdminNotification[];
  unreadCount: number;
}

export interface McpToolDescriptor {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpToolsListResponse {
  tools: McpToolDescriptor[];
}

export interface McpToolCallRequest {
  name: string;
  arguments?: Record<string, unknown>;
  confirm?: boolean;
  confirm_phrase?: string;
}

export interface McpToolCallResponse {
  ok: boolean;
  dryRun?: boolean;
  result?: unknown;
  error?: string;
}

// ---------------------------------------------------------------------------
// Report Hub (docs/report-hub-plan.md) — consumer API /api/hub/v1 + admin /api/admin/hub
// ---------------------------------------------------------------------------

export type HubProvider = "autocheck";
export type HubJobStatus = "queued" | "claimed" | "completed" | "failed" | "cancelled" | "expired";
export type HubEnvironment = "live" | "test";
export type HubErrorCode =
  | "vin_not_found"
  | "no_records"
  | "login_required"
  | "mfa_required"
  | "captcha"
  | "session_expired"
  | "provider_error"
  | "provider_timeout"
  | "layout_changed"
  | "incomplete_capture"
  | "identity_mismatch"
  | "schema_invalid"
  | "lease_expired"
  | "deadline_exceeded"
  | "cancelled";
export type HubWebhookEventType =
  | "report.ready"
  | "report_job.failed"
  | "report_job.expired"
  | "report_job.cancelled"
  | "ping";

export interface HubCreateJobRequest {
  provider: HubProvider;
  kind?: "vehicle_history";
  vin: string;
  externalRef?: string;
  currentOdometer?: number;
  priority?: number;
  callbackUrl?: string;
  /**
   * Accept a stored report of this VIN captured within the last N hours (1–720).
   * When one exists the job is answered immediately (status "completed", reused: true).
   */
  maxAgeHours?: number;
}

export interface HubJob {
  jobId: string;
  provider: string;
  kind: string;
  environment: HubEnvironment;
  status: HubJobStatus;
  vin: string | null;
  externalRef: string | null;
  priority: number;
  attempts: number;
  maxAttempts: number;
  errorCode: HubErrorCode | string | null;
  errorMessage: string | null;
  reportId: string | null;
  requestedAt: string | null;
  claimedAt: string | null;
  completedAt: string | null;
  deadlineAt: string | null;
  /** 1 = next to be pulled. null when the job is not waiting. */
  queuePosition: number | null;
  /** Estimated seconds until the report is ready. null when not waiting. */
  etaSeconds: number | null;
  /** True when this request joined an in-flight pull of the same VIN. */
  merged: boolean;
  /** True when answered from a recent stored report (maxAgeHours). */
  reused: boolean;
}

export interface HubInspection {
  date: string;
  odometer: number | null;
  result: "pass" | "fail" | "other";
  rawResult?: string;
  type?: string;
  certificate?: string | null;
}

export interface HubVehicleSignalsDto {
  testCount: number;
  lastResult: "pass" | "fail" | "other" | null;
  lastTestDate: string | null;
  daysSinceLastTest: number | null;
  recentFail: boolean;
  unresolvedFail: boolean;
  failThenPass: Array<{ failDate: string; passDate: string; days: number; miles: number | null }>;
  odometerRollback: Array<{ date: string; odometer: number; previousMax: number }>;
  avgMilesPerYear: number | null;
  maxGapMilesPerYear: { from: string; to: string; milesPerYear: number } | null;
  milesSinceLastTest: number | null;
  currentOdometerBelowLastTest: boolean;
  thresholds: Record<string, number>;
}

/** Report-level flags the hub derives from the copied text (null = not on the page). */
export interface HubAutoCheckFlags {
  score: number | null;
  scoreRange: { low: number; high: number } | null;
  titleBrandClean: boolean | null;
  lienReported: boolean | null;
  rentalUse: boolean | null;
  accidentReported: boolean | null;
  structuralDamage: boolean | null;
  airbagDeployed: boolean | null;
  openRecall: boolean | null;
  odometerIssue: boolean | null;
  buybackEligible: boolean | null;
}

export interface HubAutoCheckEvent {
  date?: string | null;
  location?: string | null;
  odometer?: string | number | null;
  source?: string | null;
  details?: string | null;
}

/**
 * autocheck.vehicle_history.v1 (locked 2026-12-16 from the first real pull).
 * Superset of v0-draft: v0 reports only carry vin/vehicle/inspections/sections.
 */
export interface HubAutoCheckData {
  vin: string;
  pulledAt?: string;
  reportDate?: string | null;
  noRecords?: boolean;
  vehicle?: {
    year?: number | string;
    make?: string;
    model?: string;
    /** Only when the page has a field labelled Trim. */
    trim?: string;
    description?: string | null;
    class?: string | null;
    countryOfAssembly?: string | null;
    estimatedInService?: string | null;
    vehicleUse?: string | null;
    lastReportedOdometer?: string | null;
  };
  score?: { value?: number | string | null; rangeLow?: number | string | null; rangeHigh?: number | string | null };
  glance?: {
    titleBrand?: string | null;
    auctionBrand?: string | null;
    accidentDamage?: string | null;
    openRecall?: string | null;
    insuranceLoss?: string | null;
    odometerCheck?: string | null;
    cpoStatus?: string | null;
    serviceRepair?: string | null;
    additionalHistory?: string | null;
    buybackProtection?: string | null;
  };
  damage?: { airbagDeployed?: string | null; structuralDamage?: string | null; overturned?: string | null; result?: string | null };
  odometerChecks?: { stateTitle?: string | null; auction?: string | null; calculation?: string | null };
  events?: HubAutoCheckEvent[];
  inspections: HubInspection[];
  sections?: Record<string, unknown>;
  pageSectionsSeen?: string[];
}

export interface HubReportSummary {
  reportId: string;
  provider: string;
  kind: string;
  schemaVersion: string;
  vin: string | null;
  reportDate: string | null;
  capturedAt: string | null;
  source: "agent_browser" | "manual_entry";
  status: "ready" | "purged";
  purgeAfter: string | null;
  summary: { noRecords?: boolean; inspectionCount?: number; signals?: HubVehicleSignalsDto; flags?: HubAutoCheckFlags };
}

export interface HubReport extends HubReportSummary {
  signals: HubVehicleSignalsDto | null;
  flags: HubAutoCheckFlags | null;
  data: HubAutoCheckData | null;
}

export interface HubWebhookEvent {
  id: string;
  type: HubWebhookEventType;
  createdAt: string;
  data: {
    jobId?: string;
    reportId?: string | null;
    provider?: string;
    kind?: string;
    externalRef?: string | null;
    status?: string;
    errorCode?: string | null;
    consumer?: string;
  };
}

export interface HubApiKeyDto {
  id: string;
  label: string;
  prefix: string;
  scopes: string[];
  environment: HubEnvironment;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string | null;
}

export interface HubConsumerDto {
  id: string;
  slug: string;
  name: string;
  status: "active" | "disabled";
  allowedProviders: string[];
  retentionDays: number;
  rateLimitPerHour: number;
  webhookUrl: string | null;
  hasWebhookSecret: boolean;
  createdAt: string | null;
  keys: HubApiKeyDto[];
}

export interface HubAgentDto {
  agentId: string;
  adminEmail: string | null;
  online: boolean;
  /** Last time Claude itself checked in (MCP). */
  lastSeenAt: string | null;
  sessions: Record<string, string>;
  appVersion: string | null;
  /** Last poll from the Mac watcher (launchd script). */
  watcherSeenAt: string | null;
  watcherVersion: string | null;
  /** Active watcher token prefix, if one was issued. */
  watcherTokenPrefix: string | null;
}

export interface HubAlert {
  level: "warning" | "critical";
  code: string;
  message: string;
}

export interface HubQueueSnapshot {
  queued: number;
  running: number;
  oldestQueuedAt: string | null;
  avgPullSeconds: number | null;
}

export interface HubAgentTokenResponse {
  agentId: string;
  /** Shown once. */
  token: string;
  prefix: string;
}

/** GET /api/hub/v1/agent/poll (watcher token) */
export interface HubAgentPollResponse {
  agentId: string;
  pending: Record<string, number>;
  total: number;
  paused: Record<string, boolean>;
  /** true → start a Claude run now. */
  run: boolean;
  reason: string;
  serverTime: string;
}

export interface HubAdminOverviewResponse {
  configured: boolean;
  enabledProviders: string[];
  consumers: HubConsumerDto[];
  agents: HubAgentDto[];
  jobCounts30d: Partial<Record<HubJobStatus, number>>;
  deadWebhooks7d: number;
  alerts: HubAlert[];
  queue: HubQueueSnapshot;
}

export interface HubAdminJob extends HubJob {
  consumer: string;
  leaseAgentId: string | null;
}

export interface HubAdminJobsResponse {
  jobs: HubAdminJob[];
}

export interface HubCreateConsumerRequest {
  slug: string;
  name: string;
  allowedProviders?: string[];
  retentionDays?: number;
  rateLimitPerHour?: number;
  webhookUrl?: string | null;
}

export interface HubCreateConsumerResponse {
  consumer: HubConsumerDto;
  webhookSecret: string;
}

export interface HubCreateKeyRequest {
  label?: string;
  environment?: HubEnvironment;
  scopes?: Array<"reports:request" | "reports:read">;
  expiresInDays?: number;
}

export interface HubCreateKeyResponse {
  id: string;
  key: string;
  prefix: string;
  scopes: string[];
  environment: HubEnvironment;
}

// ============================================================
// SOCIAL (Meta: Facebook Pages + Instagram professional accounts)
// ============================================================

export type SocialNetwork = "facebook" | "instagram";
export type SocialPostType = "post" | "carousel" | "reel" | "story";
export type SocialPostStatus =
  | "draft"
  | "pending_approval"
  | "scheduled"
  | "publishing"
  | "published"
  | "partially_failed"
  | "failed"
  | "canceled";
export type SocialTargetStatus = "pending" | "processing" | "published" | "failed" | "canceled";
export type SocialAccountStatus = "active" | "reconnect_required" | "disconnected";
export type SocialMemberRole = "owner" | "editor" | "viewer";

export interface SocialWorkspace {
  id: string;
  name: string;
  requireApproval: boolean;
  timezone: string;
  myRole: SocialMemberRole;
  accountCount: number;
  createdAt: string;
}

export interface SocialAccount {
  id: string;
  network: SocialNetwork;
  externalId: string;
  name: string;
  username: string | null;
  pictureUrl: string | null;
  status: SocialAccountStatus;
  lastError: string | null;
  tokenExpiresAt: string | null;
  lastCheckedAt: string | null;
}

export interface SocialMediaItem {
  kind: "image" | "video";
  url: string;
  mimeType?: string | null;
}

export interface SocialPostTarget {
  accountId: string;
  network: SocialNetwork;
  accountName: string;
  status: SocialTargetStatus;
  permalink: string | null;
  lastError: string | null;
  attempts: number;
  publishedAt: string | null;
}

export interface SocialPost {
  id: string;
  postType: SocialPostType;
  caption: string;
  linkUrl: string | null;
  status: SocialPostStatus;
  scheduledAt: string | null;
  media: SocialMediaItem[];
  targets: SocialPostTarget[];
  createdAt: string;
  approvedAt: string | null;
}

export interface SocialStatusResponse {
  metaConfigured: boolean;
  encryptionConfigured: boolean;
  blobConfigured: boolean;
  graphVersion: string;
}

export interface SocialWorkspacesResponse {
  workspaces: SocialWorkspace[];
}

export interface SocialCreateWorkspaceRequest {
  name: string;
  requireApproval?: boolean;
  timezone?: string;
}

export interface SocialUpdateWorkspaceRequest {
  name?: string;
  requireApproval?: boolean;
  timezone?: string;
}

export interface SocialAccountsResponse {
  accounts: SocialAccount[];
}

export interface SocialConnectUrlResponse {
  url: string;
}

export interface SocialPostsResponse {
  posts: SocialPost[];
}

/** Create or update a post. `scheduledAt` null + `publishNow` false = draft. */
export interface SocialUpsertPostRequest {
  postType: SocialPostType;
  caption?: string;
  linkUrl?: string | null;
  media?: SocialMediaItem[];
  accountIds: string[];
  scheduledAt?: string | null;
  publishNow?: boolean;
  saveAsDraft?: boolean;
}

export interface SocialPostResponse {
  post: SocialPost;
}


/** Ask for a short-lived Vercel Blob client token to upload media straight from the browser. */
export interface SocialMediaTokenRequest {
  filename: string;
  contentType: string;
  size: number;
}

export interface SocialMediaTokenResponse {
  token: string;
  pathname: string;
  kind: "image" | "video";
}
