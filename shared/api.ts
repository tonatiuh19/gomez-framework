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
