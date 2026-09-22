import type { DiscoveryChapterKey } from "@shared/api";

export interface ChapterMeta {
  id: DiscoveryChapterKey;
  index: number;
  title: string;
  subtitle: string;
  coachTitle: string;
  coachBody: string;
}

export interface OptionItem {
  value: string;
  label: string;
  hint?: string;
}

export const CHAPTERS: ChapterMeta[] = [
  {
    id: "contact",
    index: 1,
    title: "Who we are building for",
    subtitle: "Company and contact details so we can follow up with a scoped proposal.",
    coachTitle: "Start where you are",
    coachBody:
      "We only need enough to know who to call and what industry you operate in. Incomplete is OK — we will clarify on a follow-up call. Your answers shape Phase 1 scope, timeline, and cost.",
  },
  {
    id: "outcome",
    index: 2,
    title: "Business outcome",
    subtitle: "What hurts most today — and what success in 90 days looks like.",
    coachTitle: "Why we ask",
    coachBody:
      "Pick the pain that costs you the most time or money today. We use this to order Phase 1. The day-to-day owner is the person who answers questions and tests the system — not always the person who signs the contract.",
  },
  {
    id: "users",
    index: 3,
    title: "Who uses the system",
    subtitle: "Headcount, roles, mobile needs, and languages at launch.",
    coachTitle: "Why we ask",
    coachBody:
      "Logins = how many people need their own username. Partners = outside people (affiliates, realtors), not your employees. Role visibility tells us who sees what — e.g. coordinator sees all jobs; field tech only sees assigned ones.",
  },
  {
    id: "pipeline_crm",
    index: 4,
    title: "Pipeline & CRM",
    subtitle: "Stages, people you track, duplicates, and your source of truth.",
    coachTitle: "Quick glossary",
    coachBody:
      "Pipeline = the steps a job/deal/case moves through (Lead → In progress → Done). CRM = your shared list of people + history. Soft-warn says a phone already exists but lets you save; hard-block refuses duplicates. Keep sales pipeline separate from a simple phone book when possible.",
  },
  {
    id: "messaging_portals",
    index: 5,
    title: "Messaging & portals",
    subtitle: "Channels, logging, business lines, and client/partner portals.",
    coachTitle: "Why we ask",
    coachBody:
      "Business SMS/voice means texts and calls go out from a company number and stay logged on the person — not from each employee’s personal phone. A portal is a private web login for clients or partners to upload docs, see status, or pay.",
  },
  {
    id: "ops",
    index: 6,
    title: "Operations",
    subtitle: "Payments, documents, scheduling, and field work.",
    coachTitle: "Why we ask",
    coachBody:
      "Installments split a total into scheduled payments. Reminders are automatic “your install is in 3 days” messages. Skip field needs if your team works only from an office or remotely — field means people on-site updating status or photos from a phone.",
  },
  {
    id: "strategy",
    index: 7,
    title: "Integrations & strategy",
    subtitle: "Tools to connect, dashboards, brand, security, and Phase 1 cut line.",
    coachTitle: "Why we ask",
    coachBody:
      "Phase 1 should be the 1–2 outcomes that would make the biggest difference if finished first. Everything else can wait for Phase 2. White-label and AI are optional — staff still approve before anything sends.",
  },
  {
    id: "wrap",
    index: 8,
    title: "Attachments & submit",
    subtitle: "Checklist of materials to send later — then submit when you are ready.",
    coachTitle: "Almost there",
    coachBody:
      "Rough is fine — screenshots, photos of a whiteboard, or a sample anonymized customer record help more than a perfect document. Incomplete answers are OK. We will reply with a scoped Phase 1 proposal, then schedule a follow-up call.",
  },
];

export function getChapterMeta(id: DiscoveryChapterKey): ChapterMeta {
  return CHAPTERS.find((c) => c.id === id) || CHAPTERS[0];
}

export function chapterIndex(id: DiscoveryChapterKey): number {
  return getChapterMeta(id).index;
}

/* ── Option lists (labels match PLATFORM_REQUIREMENTS checklist) ───────── */

export const PAIN_OPTIONS: OptionItem[] = [
  { value: "messy_pipeline", label: "Leads / pipeline is messy or duplicated across tools" },
  { value: "no_shared_line", label: "Team cannot text/call from a shared business line with history" },
  { value: "weak_portal", label: "Clients / partners have no portal (or a weak one)" },
  { value: "manual_payments", label: "Payments / installments / collections are manual" },
  { value: "scattered_docs", label: "Documents and approvals are scattered (email / Drive / WhatsApp)" },
  { value: "field_status", label: "Field crews / mobile staff cannot update status easily" },
  { value: "missed_scheduling", label: "Scheduling / reminders are missed" },
  { value: "spreadsheet_reporting", label: "Reporting is spreadsheet-only" },
  { value: "other", label: "Other" },
];

export const ROLE_OPTIONS: OptionItem[] = [
  { value: "owner_executive", label: "Owner / executive" },
  { value: "operations", label: "Operations / coordinator" },
  { value: "sales_intake", label: "Sales / intake" },
  { value: "field_crew", label: "Field / crew / technician" },
  { value: "finance", label: "Finance / collections" },
  { value: "partner_affiliate", label: "Partner / affiliate / referral source" },
  { value: "client_portal_user", label: "End customer / client portal user" },
  { value: "other", label: "Other" },
];

export const MOBILE_NEED_OPTIONS: OptionItem[] = [
  { value: "desktop_only", label: "Office desktop only for now" },
  { value: "mobile_browser", label: "Mobile browser is enough", hint: "Works on phone Chrome/Safari, no App Store install." },
  { value: "native_later", label: "Native app later (Phase 2+)" },
  { value: "field_phone_updates", label: "Field staff must update status from phone (photo / text / form)" },
];

export const LANGUAGE_OPTIONS: OptionItem[] = [
  { value: "english_only", label: "English only" },
  { value: "spanish_only", label: "Spanish only" },
  { value: "english_spanish", label: "English + Spanish (staff and/or clients)" },
  { value: "other", label: "Other" },
];

export const STAGE_REQUIRED_OPTIONS: OptionItem[] = [
  { value: "yes_always", label: "Yes, always" },
  { value: "some_optional", label: "No — some stages are optional" },
];

export const STAGE_ACTION_OPTIONS: OptionItem[] = [
  { value: "notify_internal", label: "Notify internal owner" },
  { value: "notify_client", label: "Notify client / partner" },
  { value: "create_tasks", label: "Create tasks / checklist" },
  { value: "reminder_sequence", label: "Start a reminder sequence" },
  { value: "nothing", label: "Nothing automatic — status only" },
  { value: "other", label: "Other" },
];

export const PEOPLE_KIND_OPTIONS: OptionItem[] = [
  { value: "prospects", label: "Prospects / leads (not customers yet)" },
  { value: "paying_clients", label: "Paying clients / customers" },
  { value: "address_book", label: "Address-book contacts (text/call only — not in sales pipeline)" },
  { value: "referral_partners", label: "Referral partners (realtors, brokers, affiliates)" },
  { value: "vendors", label: "Vendors / suppliers" },
  { value: "crews", label: "Crews / subcontractors" },
  { value: "other", label: "Other" },
];

export const PIPELINE_SEPARATE_OPTIONS: OptionItem[] = [
  { value: "yes_separate", label: "Yes — do not mix partners / random contacts into the sales pipeline" },
  { value: "one_list", label: "No — one list is fine" },
  { value: "not_sure", label: "Not sure" },
];

export const DUPLICATE_RULE_OPTIONS: OptionItem[] = [
  { value: "soft_warn", label: "Soft-warn on matching phone/email, allow save anyway" },
  { value: "hard_block", label: "Hard-block duplicates" },
  { value: "merge_workflow", label: "Merge workflow needed" },
];

export const SOURCE_OF_TRUTH_OPTIONS: OptionItem[] = [
  { value: "spreadsheets", label: "Spreadsheets" },
  { value: "website_portal", label: "Existing website / portal (share login or export)" },
  { value: "crm", label: "HubSpot / Salesforce / other CRM" },
  { value: "paper_memory", label: "Paper / memory" },
  { value: "mix", label: "Mix — describe below" },
];

export const REPLACE_SOURCE_OPTIONS: OptionItem[] = [
  { value: "yes_fully", label: "Yes, fully" },
  { value: "sync_coexist", label: "No — sync / coexist" },
  { value: "phase1_core", label: "Phase 1 replace core only" },
];

export const CHANNEL_OPTIONS: OptionItem[] = [
  { value: "sms_mms", label: "SMS / MMS from a business number (logged in CRM)" },
  { value: "voice", label: "Voice calls (browser softphone and/or forward to cell)", hint: "Softphone = call from laptop/browser. Forward to cell = rings personal phone but still logs in CRM." },
  { value: "branded_email", label: "Branded email from the platform" },
  { value: "internal_notes", label: "Internal notes only (no client messaging yet)" },
  { value: "whatsapp_social", label: "WhatsApp / social DMs (usually Phase 2+)" },
  { value: "other", label: "Other" },
];

export const MESSAGE_AUDIENCE_OPTIONS: OptionItem[] = [
  { value: "clients", label: "Clients / customers" },
  { value: "prospects", label: "Prospects" },
  { value: "address_book", label: "Address-book contacts (non-pipeline)" },
  { value: "referral_partners", label: "Referral partners" },
  { value: "unknown_numbers", label: "Unknown numbers (cold outbound)" },
];

export const LOGGING_OPTIONS: OptionItem[] = [
  { value: "yes_sms_email", label: "Yes — SMS and email notes auto-saved" },
  { value: "sms_only", label: "SMS only" },
  { value: "email_only", label: "Email only" },
  { value: "not_phase1", label: "Not required for Phase 1" },
];

export const SHARED_LINE_OPTIONS: OptionItem[] = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
];

export const TEMPLATE_OPTIONS: OptionItem[] = [
  { value: "need_templates", label: "Need saved SMS / email templates with merge fields (name, links, …)" },
  { value: "not_needed", label: "Not needed yet" },
];

export const PORTAL_TYPE_OPTIONS: OptionItem[] = [
  { value: "no_portal", label: "No portal in Phase 1" },
  { value: "client_portal", label: "Client portal (tasks, docs, status, reports)" },
  { value: "partner_portal", label: "Partner / affiliate portal" },
];

export const LOGIN_PREFERENCE_OPTIONS: OptionItem[] = [
  { value: "magic_link", label: "Magic-link login (no password) preferred" },
  { value: "password_otp", label: "Password / OTP login preferred", hint: "OTP = one-time code sent by SMS/email to sign in." },
];

export const PORTAL_FEATURE_OPTIONS: OptionItem[] = [
  { value: "doc_upload", label: "Document upload (ID, contracts, proof of address, photos, …)" },
  { value: "task_checklist", label: "Task checklist / onboarding steps with approval" },
  { value: "view_reports", label: "View progress reports / PDFs" },
  { value: "pay_invoice", label: "Pay an invoice / installment" },
  { value: "book_appointments", label: "Book / confirm appointments" },
  { value: "other", label: "Other" },
];

export const PAYMENT_NEED_OPTIONS: OptionItem[] = [
  { value: "not_phase1", label: "Not needed in Phase 1" },
  { value: "one_time", label: "One-time checkout" },
  { value: "installments", label: "Payment plans / installments" },
  { value: "subscriptions", label: "Recurring subscriptions" },
  { value: "card_on_file", label: "Collect card on file" },
  { value: "payment_links", label: "Send payment links by SMS / email" },
  { value: "commissions", label: "Partner / affiliate commissions" },
  { value: "invoicing", label: "Invoicing / statements export" },
];

export const PROCESSOR_OPTIONS: OptionItem[] = [
  { value: "stripe", label: "Stripe" },
  { value: "authorize_net", label: "Authorize.net" },
  { value: "other", label: "Other" },
  { value: "undecided", label: "Undecided" },
];

export const COLLECTIONS_OPTIONS: OptionItem[] = [
  { value: "overdue_alerts", label: "Yes — overdue alerts to staff and/or client" },
  { value: "soft_reminders", label: "Soft reminders only" },
  { value: "no", label: "No" },
];

export const APPROVAL_OPTIONS: OptionItem[] = [
  { value: "staff_approve_uploads", label: "Staff must approve client uploads before next stage" },
  { value: "client_signs", label: "Client signs / acknowledges documents" },
  { value: "no_formal", label: "No formal approval flow" },
];

export const STORAGE_OPTIONS: OptionItem[] = [
  { value: "google_dropbox", label: "Google Drive / Dropbox" },
  { value: "email_attachments", label: "Email attachments" },
  { value: "other", label: "Other" },
  { value: "none", label: "None — start clean" },
];

export const SCHEDULING_OPTIONS: OptionItem[] = [
  { value: "not_phase1", label: "Not needed in Phase 1" },
  { value: "job_dates", label: "Job / install start dates" },
  { value: "recurring_milestones", label: "Round / recurring milestones (e.g. every 45 days)" },
  { value: "appointment_booking", label: "Appointment booking" },
  { value: "auto_reminders", label: "Automated reminders before a date" },
];

export const REMINDER_AUDIENCE_OPTIONS: OptionItem[] = [
  { value: "client_only", label: "Client only" },
  { value: "internal_only", label: "Internal team only" },
  { value: "both", label: "Both" },
];

export const FIELD_NEED_OPTIONS: OptionItem[] = [
  { value: "not_applicable", label: "Not applicable (office / remote business)" },
  { value: "permit_tracking", label: "City / county plan or permit tracking" },
  { value: "materials_tracking", label: "Materials / vendor order → ship → deliver tracking" },
  { value: "photo_proof", label: "Photo proof of work from the field" },
  { value: "inspection_closeout", label: "Inspection / punch-list closeout" },
];

export const INTEGRATION_STYLE_OPTIONS: OptionItem[] = [
  { value: "portal_tracking", label: "Portal login + tracking number" },
  { value: "email_status", label: "Email status only" },
  { value: "phone_manual", label: "Phone / manual check" },
  { value: "api_available", label: "API available (share docs if yes)" },
  { value: "unknown", label: "Unknown" },
];

export const INTEGRATION_OPTIONS: OptionItem[] = [
  { value: "twilio", label: "Twilio (SMS / voice)" },
  { value: "email_provider", label: "Email provider (Resend / SendGrid / Google Workspace)" },
  { value: "crm_sync", label: "HubSpot or other CRM sync" },
  { value: "credit_vendor_apis", label: "Credit / bureau / vendor APIs" },
  { value: "accounting", label: "Accounting (QuickBooks, etc.)" },
  { value: "calendar", label: "Calendar (Google / Outlook)" },
  { value: "maps_routing", label: "Maps / routing" },
  { value: "other", label: "Other" },
  { value: "none_standalone", label: "None — build standalone first" },
];

export const AI_INTEREST_OPTIONS: OptionItem[] = [
  { value: "staff_ai_draft", label: "Staff AI that can search CRM and draft SMS/email (with approval)" },
  { value: "call_summaries", label: "Call / voicemail summaries" },
  { value: "doc_generation", label: "Document / report generation" },
  { value: "not_interested", label: "Not interested yet" },
];

export const BRAND_MODEL_OPTIONS: OptionItem[] = [
  { value: "single_brand", label: "Single brand / single company" },
  { value: "multi_location", label: "Multiple locations / teams under one company" },
  { value: "white_label", label: "Want white-label / resale to other companies later (Phase 2+)" },
];

export const PUBLIC_WEBSITE_OPTIONS: OptionItem[] = [
  { value: "marketing_plus_app", label: "Yes — marketing site + app" },
  { value: "app_only", label: "App / portal only (we already have a site)" },
  { value: "redesign", label: "Redesign existing site as part of project" },
];

export const DATA_SENSITIVITY_OPTIONS: OptionItem[] = [
  { value: "standard", label: "Standard business data" },
  { value: "sensitive_financial", label: "Sensitive personal / financial data (SSN, credit, banking)" },
  { value: "regulated", label: "HIPAA or other regulated data" },
];

export const AUDIT_NEED_OPTIONS: OptionItem[] = [
  { value: "message_history", label: "Who sent what message / when" },
  { value: "file_access", label: "Who viewed or downloaded files" },
  { value: "login_history", label: "Login history" },
];

export const ACCESS_MODEL_OPTIONS: OptionItem[] = [
  { value: "everyone", label: "Everyone sees everything" },
  { value: "role_based", label: "Role-based permissions" },
  { value: "assigned_only", label: "Assigned-only (see own book of business)" },
];

export const ATTACHMENT_OPTIONS: OptionItem[] = [
  { value: "org_chart", label: "Org chart or list of roles + names" },
  { value: "pipeline_stages", label: "Current pipeline stages (screenshot or list)" },
  { value: "sample_record", label: "Sample client / job record (anonymized OK)" },
  { value: "sample_docs", label: "Sample documents you collect" },
  { value: "example_sms", label: "Example reminder or SMS you send today" },
  { value: "crm_export", label: "Export or screenshots of current CRM / portal" },
  { value: "vendor_list", label: "Vendor / city portal list with example tracking IDs" },
  { value: "logo_brand", label: "Logo files + brand colors (if known)" },
  { value: "domains", label: "Domain name(s) you want to use" },
];

/** Toggle a value in a string[] checkbox group, optionally capped. */
export function toggleCheckboxValue(
  current: string[],
  value: string,
  max?: number,
): string[] {
  if (current.includes(value)) {
    return current.filter((v) => v !== value);
  }
  if (typeof max === "number" && current.length >= max) {
    return [...current.slice(0, max - 1), value];
  }
  return [...current, value];
}
