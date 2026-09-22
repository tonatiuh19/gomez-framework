import type { DiscoveryChapterDataMap, DiscoveryChapterKey } from "@shared/api";

/** Local / Vite DEV only — realistic sample answers for each chapter. */
export const DISCOVERY_TEST_DATA: DiscoveryChapterDataMap = {
  contact: {
    company_name: "Northline Operations Co.",
    contact_name: "Jordan Lee",
    contact_email: "jordan.lee+dev@disruptinglabs.com",
    contact_phone: "+1 555 014 2290",
    industry: "Construction & field services",
    prepared_for: "Northline Ops leadership",
    target_go_live: "Q2 2026",
  },
  outcome: {
    primary_pains: ["messy_pipeline"],
    secondary_pains: ["manual_payments", "scattered_docs"],
    other_pain: "",
    success_90_days:
      "One shared pipeline, logged SMS from a business line, and clients uploading docs without emailing PDFs.",
    day_to_day_owner: "Alex Rivera — Operations coordinator",
  },
  users: {
    staff_logins: 8,
    client_logins: 40,
    partner_logins: 12,
    roles: ["owner_executive", "operations", "sales_intake", "field_crew", "partner_affiliate"],
    other_role: "",
    role_visibility_notes:
      "Coordinator sees all jobs; field tech only sees jobs assigned to them; partners see their referrals only.",
    mobile_needs: ["mobile_browser", "field_phone_updates"],
    languages: ["english_spanish"],
    other_language: "",
  },
  pipeline_crm: {
    stages: [
      "New lead",
      "Quoted",
      "Won",
      "Onboarding",
      "Active",
      "Install",
      "Inspection",
      "Closeout",
      "",
    ],
    all_stages_required: "some_optional",
    optional_stages_note: "Inspection is optional for indoor-only jobs.",
    stage_change_actions: ["notify_internal", "notify_client", "create_tasks"],
    other_stage_action: "",
    people_kinds: ["prospects", "paying_clients", "referral_partners", "address_book"],
    other_people_kind: "",
    pipeline_separate: "yes_separate",
    duplicate_rules: ["soft_warn"],
    source_of_truth: ["spreadsheets", "crm"],
    source_of_truth_detail: "HubSpot for marketing leads; Google Sheets for jobs.",
    replace_source: "phase1_core",
  },
  messaging_portals: {
    channels: ["sms_mms", "voice", "branded_email"],
    other_channel: "",
    message_audiences: ["clients", "prospects", "referral_partners"],
    logging_requirement: "yes_sms_email",
    staff_lines_count: 4,
    shared_line_ok: "yes",
    need_templates: "need_templates",
    portal_types: ["client_portal", "partner_portal"],
    login_preference: "magic_link",
    portal_features: [
      "doc_upload",
      "task_checklist",
      "view_reports",
      "pay_invoice",
    ],
    other_portal_feature: "",
  },
  ops: {
    payment_needs: ["installments", "payment_links", "card_on_file"],
    processor_preference: "stripe",
    other_processor: "",
    collections_workflow: "overdue_alerts",
    document_types:
      "Driver license, signed contract, proof of address, site photos, city permit PDF",
    upload_constraints: "PDF/JPG/PNG up to ~25MB; some clients send WhatsApp photos",
    approvals: ["staff_approve_uploads", "client_signs"],
    existing_storage: ["google_dropbox", "email_attachments"],
    other_storage: "",
    scheduling_needs: ["job_dates", "auto_reminders"],
    reminder_audience: "both",
    preferred_timing: "3 days before, then 1 day before",
    client_ready_meaning:
      "Deposit paid, site cleared, permit approved (when required), keys available.",
    field_needs: ["photo_proof", "permit_tracking"],
    cities_vendors: "City of Austin portal; ABC Materials vendor tracking #",
    integration_style: ["portal_tracking"],
  },
  strategy: {
    integrations: ["twilio", "email_provider", "crm_sync", "calendar"],
    other_integration: "",
    credit_vendor_apis: "",
    must_keep_tools: "QuickBooks Online for accounting; keep Google Workspace email",
    dashboard_items: [
      "Open jobs by stage",
      "Overdue payments",
      "Unread SMS / calls",
      "Docs awaiting approval",
      "Installs this week",
    ],
    manual_reports: "Weekly pipeline spreadsheet emailed every Monday",
    ai_interest: ["staff_ai_draft", "call_summaries"],
    brand_model: ["single_brand"],
    white_label_industry: "",
    public_website: "app_only",
    data_sensitivity: ["standard"],
    regulated_detail: "",
    audit_needs: ["message_history", "login_history"],
    access_model: "role_based",
    phase1_outcome_1: "Shared SMS + CRM pipeline with history",
    phase1_outcome_2: "Client portal for document upload + status",
    phase2_can_wait: "Native apps, WhatsApp, white-label resale",
    budget_ballpark: "$25k–$40k Phase 1",
    hard_deadline: "Soft — prefer before summer season",
    decision_maker: "Jordan Lee (CEO)",
  },
  wrap: {
    planned_attachments: [
      "org_chart",
      "pipeline_stages",
      "sample_record",
      "sample_docs",
      "logo_brand",
    ],
    notes: "Happy to jump on a call after you review — weekdays after 2pm CT.",
  },
};

export function getChapterTestData<K extends DiscoveryChapterKey>(
  chapter: K,
): DiscoveryChapterDataMap[K] {
  return structuredClone(DISCOVERY_TEST_DATA[chapter]);
}

/** True for Vite DEV / localhost — never show in production builds. */
export function isDiscoveryTestDataEnabled(): boolean {
  if (import.meta.env.PROD) return false;
  if (import.meta.env.DEV) return true;
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}
