import { Formik, Form, Field, ErrorMessage, type FormikHelpers } from "formik";
import * as Yup from "yup";
import type { ReactNode } from "react";
import { FlaskConical } from "lucide-react";
import type { DiscoveryChapterDataMap, DiscoveryChapterKey } from "@shared/api";
import { useAppDispatch } from "@/store/hooks";
import { patchChapterData } from "@/store/slices/discoverySlice";
import {
  getChapterTestData,
  isDiscoveryTestDataEnabled,
} from "./testData";
import { FieldHelp, RichLabel } from "./TermLegend";
import {
  ACCESS_MODEL_OPTIONS,
  AI_INTEREST_OPTIONS,
  APPROVAL_OPTIONS,
  ATTACHMENT_OPTIONS,
  AUDIT_NEED_OPTIONS,
  BRAND_MODEL_OPTIONS,
  CHANNEL_OPTIONS,
  COLLECTIONS_OPTIONS,
  DATA_SENSITIVITY_OPTIONS,
  DUPLICATE_RULE_OPTIONS,
  FIELD_NEED_OPTIONS,
  INTEGRATION_OPTIONS,
  INTEGRATION_STYLE_OPTIONS,
  LANGUAGE_OPTIONS,
  LOGIN_PREFERENCE_OPTIONS,
  LOGGING_OPTIONS,
  MESSAGE_AUDIENCE_OPTIONS,
  MOBILE_NEED_OPTIONS,
  PAIN_OPTIONS,
  PAYMENT_NEED_OPTIONS,
  PEOPLE_KIND_OPTIONS,
  PIPELINE_SEPARATE_OPTIONS,
  PORTAL_FEATURE_OPTIONS,
  PORTAL_TYPE_OPTIONS,
  PROCESSOR_OPTIONS,
  PUBLIC_WEBSITE_OPTIONS,
  REMINDER_AUDIENCE_OPTIONS,
  REPLACE_SOURCE_OPTIONS,
  ROLE_OPTIONS,
  SCHEDULING_OPTIONS,
  SHARED_LINE_OPTIONS,
  SOURCE_OF_TRUTH_OPTIONS,
  STAGE_ACTION_OPTIONS,
  STAGE_REQUIRED_OPTIONS,
  STORAGE_OPTIONS,
  TEMPLATE_OPTIONS,
  toggleCheckboxValue,
  type OptionItem,
} from "./chapterConfig";

const inputClass =
  "mt-2 w-full border border-white/20 bg-navy/40 px-4 py-3 text-sm text-stone outline-none transition placeholder:text-stone/35 focus:border-gold";
const labelClass =
  "block text-[10px] font-bold uppercase tracking-[0.18em] text-stone/55";
const sectionClass = "space-y-6";
const groupTitleClass =
  "font-display text-lg font-bold uppercase tracking-[-0.03em] text-stone";

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1.5 text-xs text-red-400">{message}</p>;
}

function Hint({ children }: { children: ReactNode }) {
  return <p className="mt-1.5 text-xs leading-relaxed text-stone/45">{children}</p>;
}

function TextInput({
  name,
  label,
  type = "text",
  placeholder,
  hint,
  as,
  rows,
}: {
  name: string;
  label: string;
  type?: string;
  placeholder?: string;
  hint?: string;
  as?: "textarea";
  rows?: number;
}) {
  return (
    <div>
      <label htmlFor={name} className={`${labelClass} inline-flex items-center gap-0`}>
        <RichLabel text={label} />
        {hint ? <FieldHelp body={hint} /> : null}
      </label>
      <Field
        id={name}
        name={name}
        type={as ? undefined : type}
        as={as}
        rows={rows}
        placeholder={placeholder}
        className={inputClass}
      />
      <ErrorMessage name={name}>
        {(msg) => <FieldError message={msg} />}
      </ErrorMessage>
    </div>
  );
}

function OptionCopy({ label, hint }: { label: string; hint?: string }) {
  return (
    <span className="text-sm leading-snug text-stone/85">
      <RichLabel text={label} fallbackHint={hint} />
    </span>
  );
}

function CheckboxGroup({
  name,
  label,
  options,
  values,
  setFieldValue,
  max,
}: {
  name: string;
  label: string;
  options: OptionItem[];
  values: string[];
  setFieldValue: (field: string, value: unknown) => void;
  max?: number;
}) {
  return (
    <fieldset>
      <legend className={labelClass}>
        <RichLabel text={label} />
      </legend>
      {typeof max === "number" ? (
        <Hint>
          Select up to {max}. {values.length}/{max} selected.
        </Hint>
      ) : null}
      <div className="mt-3 space-y-2">
        {options.map((opt) => {
          const checked = values.includes(opt.value);
          const id = `${name}-${opt.value}`;
          return (
            <label
              key={opt.value}
              htmlFor={id}
              className={`flex cursor-pointer items-start gap-3 border px-3 py-3 transition ${
                checked
                  ? "border-gold bg-gold/10"
                  : "border-white/15 hover:border-white/30"
              }`}
            >
              <input
                id={id}
                type="checkbox"
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#C9A24B]"
                checked={checked}
                onChange={() => {
                  setFieldValue(name, toggleCheckboxValue(values, opt.value, max));
                }}
              />
              <OptionCopy label={opt.label} hint={opt.hint} />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Pain pickers need mutual exclusivity between primary and secondary. */
function PainCheckboxGroup({
  name,
  label,
  options,
  values,
  otherValues,
  setFieldValue,
  max,
  otherField,
}: {
  name: string;
  label: string;
  options: OptionItem[];
  values: string[];
  otherValues: string[];
  setFieldValue: (field: string, value: unknown) => void;
  max: number;
  otherField: string;
}) {
  return (
    <fieldset>
      <legend className={labelClass}>
        <RichLabel text={label} />
      </legend>
      <Hint>
        Select up to {max}. {values.length}/{max} selected.
      </Hint>
      <div className="mt-3 space-y-2">
        {options.map((opt) => {
          const checked = values.includes(opt.value);
          const blockedByOther = otherValues.includes(opt.value) && !checked;
          const id = `${name}-${opt.value}`;
          return (
            <label
              key={opt.value}
              htmlFor={id}
              className={`flex cursor-pointer items-start gap-3 border px-3 py-3 transition ${
                checked
                  ? "border-gold bg-gold/10"
                  : blockedByOther
                    ? "border-white/10 opacity-40"
                    : "border-white/15 hover:border-white/30"
              }`}
            >
              <input
                id={id}
                type="checkbox"
                disabled={blockedByOther}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#C9A24B]"
                checked={checked}
                onChange={() => {
                  const next = toggleCheckboxValue(values, opt.value, max);
                  setFieldValue(name, next);
                  if (next.includes(opt.value)) {
                    setFieldValue(
                      otherField,
                      otherValues.filter((v) => v !== opt.value),
                    );
                  }
                }}
              />
              <OptionCopy label={opt.label} hint={opt.hint} />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function RadioGroup({
  name,
  label,
  options,
  value,
  setFieldValue,
}: {
  name: string;
  label: string;
  options: OptionItem[];
  value: string;
  setFieldValue: (field: string, value: unknown) => void;
}) {
  return (
    <fieldset>
      <legend className={labelClass}>
        <RichLabel text={label} />
      </legend>
      <div className="mt-3 space-y-2">
        {options.map((opt) => {
          const id = `${name}-${opt.value}`;
          const checked = value === opt.value;
          return (
            <label
              key={opt.value}
              htmlFor={id}
              className={`flex cursor-pointer items-start gap-3 border px-3 py-3 transition ${
                checked
                  ? "border-gold bg-gold/10"
                  : "border-white/15 hover:border-white/30"
              }`}
            >
              <input
                id={id}
                type="radio"
                name={name}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#C9A24B]"
                checked={checked}
                onChange={() => setFieldValue(name, opt.value)}
              />
              <OptionCopy label={opt.label} hint={opt.hint} />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function ArrayTextFields({
  name,
  label,
  values,
  setFieldValue,
  placeholders,
}: {
  name: string;
  label: string;
  values: string[];
  setFieldValue: (field: string, value: unknown) => void;
  placeholders?: string[];
}) {
  return (
    <fieldset>
      <legend className={labelClass}>
        <RichLabel text={label} />
      </legend>
      <div className="mt-3 space-y-2">
        {values.map((val, i) => (
          <div key={`${name}-${i}`} className="flex items-center gap-3">
            <span className="w-6 shrink-0 font-mono text-xs text-gold">
              {i + 1}.
            </span>
            <input
              type="text"
              value={val}
              placeholder={placeholders?.[i] || `Item ${i + 1}`}
              className={inputClass + " !mt-0"}
              onChange={(e) => {
                const next = [...values];
                next[i] = e.target.value;
                setFieldValue(name, next);
              }}
            />
          </div>
        ))}
      </div>
    </fieldset>
  );
}

const contactSchema = Yup.object({
  company_name: Yup.string().trim().required("Company name is required"),
  contact_name: Yup.string().trim().required("Your name is required"),
  contact_email: Yup.string()
    .trim()
    .email("Enter a valid email")
    .required("Email is required"),
  contact_phone: Yup.string().trim(),
  industry: Yup.string().trim(),
  prepared_for: Yup.string().trim(),
  target_go_live: Yup.string().trim(),
});

function getSchema(chapter: DiscoveryChapterKey) {
  if (chapter === "contact") return contactSchema;
  return Yup.object({});
}

export interface ChapterFormProps {
  chapter: DiscoveryChapterKey;
  initialValues: DiscoveryChapterDataMap[DiscoveryChapterKey];
  formId: string;
  onSubmit: (
    values: DiscoveryChapterDataMap[DiscoveryChapterKey],
    helpers: FormikHelpers<DiscoveryChapterDataMap[DiscoveryChapterKey]>,
  ) => void | Promise<void>;
}

export default function ChapterForm({
  chapter,
  initialValues,
  formId,
  onSubmit,
}: ChapterFormProps) {
  const dispatch = useAppDispatch();
  const showTestData = isDiscoveryTestDataEnabled();

  return (
    <Formik
      key={chapter}
      initialValues={initialValues}
      validationSchema={getSchema(chapter)}
      enableReinitialize
      onSubmit={onSubmit}
    >
      {({ values, setFieldValue, setValues, setErrors, setTouched }) => (
        <Form id={formId} className={sectionClass} noValidate>
          {showTestData ? (
            <div className="-mt-2 mb-2 flex flex-wrap items-center gap-3 border border-dashed border-gold/40 bg-gold/5 px-4 py-3">
              <FlaskConical size={14} className="shrink-0 text-gold" />
              <p className="flex-1 text-[10px] font-bold uppercase tracking-[0.16em] text-gold/90">
                Dev only — sample data
              </p>
              <button
                type="button"
                onClick={() => {
                  const sample = getChapterTestData(chapter);
                  setValues(sample);
                  setErrors({});
                  setTouched({});
                  dispatch(
                    patchChapterData({
                      chapter,
                      data: sample,
                    }),
                  );
                }}
                className="border border-gold px-3 py-2 text-[10px] font-bold uppercase tracking-[0.16em] text-gold transition hover:bg-gold hover:text-navy"
              >
                Fill test data
              </button>
            </div>
          ) : null}

          {chapter === "contact" && (
            <>
              <p className={groupTitleClass}>Contact</p>
              <div className="grid gap-5 sm:grid-cols-2">
                <TextInput name="company_name" label="Company name" placeholder="Acme Ops Co." />
                <TextInput name="contact_name" label="Your name" placeholder="Jordan Lee" />
                <TextInput name="contact_email" label="Email" type="email" placeholder="you@company.com" />
                <TextInput name="contact_phone" label="Phone (optional)" type="tel" placeholder="+1 555 000 0000" />
                <TextInput name="industry" label="Industry" placeholder="Construction, lending, agencies…" />
                <TextInput name="prepared_for" label="Prepared for" placeholder="Team or brand name" />
                <TextInput name="target_go_live" label="Target go-live" placeholder="Q2 2026 / ASAP / flexible" />
              </div>
            </>
          )}

          {chapter === "outcome" && (() => {
            const v = values as DiscoveryChapterDataMap["outcome"];
            return (
              <>
                <p className={groupTitleClass}>What problem hurts most?</p>
                <PainCheckboxGroup
                  name="primary_pains"
                  label="Primary pain (pick 1)"
                  options={PAIN_OPTIONS}
                  values={v.primary_pains}
                  otherValues={v.secondary_pains}
                  setFieldValue={setFieldValue}
                  max={1}
                  otherField="secondary_pains"
                />
                <PainCheckboxGroup
                  name="secondary_pains"
                  label="Secondary pains (up to 2)"
                  options={PAIN_OPTIONS}
                  values={v.secondary_pains}
                  otherValues={v.primary_pains}
                  setFieldValue={setFieldValue}
                  max={2}
                  otherField="primary_pains"
                />
                {(v.primary_pains.includes("other") ||
                  v.secondary_pains.includes("other")) && (
                  <TextInput name="other_pain" label="Other pain — describe" />
                )}
                <TextInput
                  name="success_90_days"
                  label='In one sentence, what does "success in 90 days" look like?'
                  as="textarea"
                  rows={3}
                />
                <TextInput
                  name="day_to_day_owner"
                  label="Day-to-day owner (name / role)"
                  hint="The person who answers questions and tests the system after launch."
                />
              </>
            );
          })()}

          {chapter === "users" && (() => {
            const v = values as DiscoveryChapterDataMap["users"];
            return (
              <>
                <p className={groupTitleClass}>Approximate headcount at launch</p>
                <div className="grid gap-5 sm:grid-cols-3">
                  <TextInput name="staff_logins" label="Staff logins" type="number" />
                  <TextInput name="client_logins" label="Client / customer logins" type="number" />
                  <TextInput name="partner_logins" label="Partner / vendor / affiliate logins" type="number" />
                </div>
                <CheckboxGroup
                  name="roles"
                  label="Roles (check all that apply)"
                  options={ROLE_OPTIONS}
                  values={v.roles}
                  setFieldValue={setFieldValue}
                />
                {v.roles.includes("other") && (
                  <TextInput name="other_role" label="Other role" />
                )}
                <TextInput
                  name="role_visibility_notes"
                  label="For each role, what must they see vs. be blocked from?"
                  as="textarea"
                  rows={4}
                  hint='Example: "Coordinator sees all jobs; field tech only sees jobs assigned to them."'
                />
                <CheckboxGroup
                  name="mobile_needs"
                  label="Mobile needs"
                  options={MOBILE_NEED_OPTIONS}
                  values={v.mobile_needs}
                  setFieldValue={setFieldValue}
                />
                <CheckboxGroup
                  name="languages"
                  label="Languages required"
                  options={LANGUAGE_OPTIONS}
                  values={v.languages}
                  setFieldValue={setFieldValue}
                />
                {v.languages.includes("other") && (
                  <TextInput name="other_language" label="Other language" />
                )}
              </>
            );
          })()}

          {chapter === "pipeline_crm" && (() => {
            const v = values as DiscoveryChapterDataMap["pipeline_crm"];
            return (
              <>
                <p className={groupTitleClass}>Pipeline / lifecycle stages</p>
                <ArrayTextFields
                  name="stages"
                  label="List the exact stages a job / deal / case moves through, in order"
                  values={v.stages}
                  setFieldValue={setFieldValue}
                  placeholders={[
                    "Lead",
                    "Quoted",
                    "Won",
                    "Onboarding",
                    "Active",
                    "",
                    "",
                    "",
                    "",
                  ]}
                />
                <RadioGroup
                  name="all_stages_required"
                  label="Do all records use every stage?"
                  options={STAGE_REQUIRED_OPTIONS}
                  value={v.all_stages_required}
                  setFieldValue={setFieldValue}
                />
                {v.all_stages_required === "some_optional" && (
                  <TextInput name="optional_stages_note" label="Which stages are optional?" />
                )}
                <CheckboxGroup
                  name="stage_change_actions"
                  label="What should happen automatically when a stage changes?"
                  options={STAGE_ACTION_OPTIONS}
                  values={v.stage_change_actions}
                  setFieldValue={setFieldValue}
                />
                {v.stage_change_actions.includes("other") && (
                  <TextInput name="other_stage_action" label="Other stage action" />
                )}

                <p className={`${groupTitleClass} pt-4`}>People & records (CRM)</p>
                <CheckboxGroup
                  name="people_kinds"
                  label="What kinds of people do you track?"
                  options={PEOPLE_KIND_OPTIONS}
                  values={v.people_kinds}
                  setFieldValue={setFieldValue}
                />
                {v.people_kinds.includes("other") && (
                  <TextInput name="other_people_kind" label="Other people kind" />
                )}
                <RadioGroup
                  name="pipeline_separate"
                  label="Must pipeline stay separate from a simple contacts address book?"
                  options={PIPELINE_SEPARATE_OPTIONS}
                  value={v.pipeline_separate}
                  setFieldValue={setFieldValue}
                />
                <CheckboxGroup
                  name="duplicate_rules"
                  label="Duplicate rules"
                  options={DUPLICATE_RULE_OPTIONS}
                  values={v.duplicate_rules}
                  setFieldValue={setFieldValue}
                />
                <CheckboxGroup
                  name="source_of_truth"
                  label="Source of truth today"
                  options={SOURCE_OF_TRUTH_OPTIONS}
                  values={v.source_of_truth}
                  setFieldValue={setFieldValue}
                />
                {(v.source_of_truth.includes("crm") ||
                  v.source_of_truth.includes("mix")) && (
                  <TextInput
                    name="source_of_truth_detail"
                    label="CRM name or mix — describe"
                  />
                )}
                <RadioGroup
                  name="replace_source"
                  label="Should the new platform replace that source of truth?"
                  options={REPLACE_SOURCE_OPTIONS}
                  value={v.replace_source}
                  setFieldValue={setFieldValue}
                />
              </>
            );
          })()}

          {chapter === "messaging_portals" && (() => {
            const v = values as DiscoveryChapterDataMap["messaging_portals"];
            return (
              <>
                <p className={groupTitleClass}>Messaging & communications</p>
                <CheckboxGroup
                  name="channels"
                  label="Channels needed at launch"
                  options={CHANNEL_OPTIONS}
                  values={v.channels}
                  setFieldValue={setFieldValue}
                />
                {v.channels.includes("other") && (
                  <TextInput name="other_channel" label="Other channel" />
                )}
                <CheckboxGroup
                  name="message_audiences"
                  label="Who can staff message?"
                  options={MESSAGE_AUDIENCE_OPTIONS}
                  values={v.message_audiences}
                  setFieldValue={setFieldValue}
                />
                <RadioGroup
                  name="logging_requirement"
                  label="Must every outbound message be logged to the person record?"
                  options={LOGGING_OPTIONS}
                  value={v.logging_requirement}
                  setFieldValue={setFieldValue}
                />
                <TextInput
                  name="staff_lines_count"
                  label="How many staff need their own business line?"
                  type="number"
                />
                <RadioGroup
                  name="shared_line_ok"
                  label="Shared company line OK?"
                  options={SHARED_LINE_OPTIONS}
                  value={v.shared_line_ok}
                  setFieldValue={setFieldValue}
                />
                <RadioGroup
                  name="need_templates"
                  label="Templates"
                  options={TEMPLATE_OPTIONS}
                  value={v.need_templates}
                  setFieldValue={setFieldValue}
                />

                <p className={`${groupTitleClass} pt-4`}>Client / partner portals</p>
                <CheckboxGroup
                  name="portal_types"
                  label="Portal types"
                  options={PORTAL_TYPE_OPTIONS}
                  values={v.portal_types}
                  setFieldValue={setFieldValue}
                />
                <RadioGroup
                  name="login_preference"
                  label="Login preference"
                  options={LOGIN_PREFERENCE_OPTIONS}
                  value={v.login_preference}
                  setFieldValue={setFieldValue}
                />
                <CheckboxGroup
                  name="portal_features"
                  label="Portal must support"
                  options={PORTAL_FEATURE_OPTIONS}
                  values={v.portal_features}
                  setFieldValue={setFieldValue}
                />
                {v.portal_features.includes("other") && (
                  <TextInput name="other_portal_feature" label="Other portal feature" />
                )}
              </>
            );
          })()}

          {chapter === "ops" && (() => {
            const v = values as DiscoveryChapterDataMap["ops"];
            return (
              <>
                <p className={groupTitleClass}>Payments & billing</p>
                <CheckboxGroup
                  name="payment_needs"
                  label="Payment needs"
                  options={PAYMENT_NEED_OPTIONS}
                  values={v.payment_needs}
                  setFieldValue={setFieldValue}
                />
                <RadioGroup
                  name="processor_preference"
                  label="Processor preference (if any)"
                  options={PROCESSOR_OPTIONS}
                  value={v.processor_preference}
                  setFieldValue={setFieldValue}
                />
                {v.processor_preference === "other" && (
                  <TextInput name="other_processor" label="Other processor" />
                )}
                <RadioGroup
                  name="collections_workflow"
                  label="Collections workflow needed?"
                  options={COLLECTIONS_OPTIONS}
                  value={v.collections_workflow}
                  setFieldValue={setFieldValue}
                />

                <p className={`${groupTitleClass} pt-4`}>Documents, forms & approvals</p>
                <TextInput
                  name="document_types"
                  label="Document types to store (list the important ones)"
                  as="textarea"
                  rows={3}
                />
                <TextInput
                  name="upload_constraints"
                  label="Upload size / type constraints we should know about"
                  as="textarea"
                  rows={2}
                />
                <CheckboxGroup
                  name="approvals"
                  label="Approvals"
                  options={APPROVAL_OPTIONS}
                  values={v.approvals}
                  setFieldValue={setFieldValue}
                />
                <CheckboxGroup
                  name="existing_storage"
                  label="Existing storage to migrate?"
                  options={STORAGE_OPTIONS}
                  values={v.existing_storage}
                  setFieldValue={setFieldValue}
                />
                {v.existing_storage.includes("other") && (
                  <TextInput name="other_storage" label="Other storage" />
                )}

                <p className={`${groupTitleClass} pt-4`}>Scheduling & field</p>
                <CheckboxGroup
                  name="scheduling_needs"
                  label="Scheduling, reminders & calendar"
                  options={SCHEDULING_OPTIONS}
                  values={v.scheduling_needs}
                  setFieldValue={setFieldValue}
                />
                <RadioGroup
                  name="reminder_audience"
                  label="If reminders: who gets them?"
                  options={REMINDER_AUDIENCE_OPTIONS}
                  value={v.reminder_audience}
                  setFieldValue={setFieldValue}
                />
                <TextInput
                  name="preferred_timing"
                  label="Preferred timing (e.g. 3 days before, then 1 day before)"
                />
                <TextInput
                  name="client_ready_meaning"
                  label='What does "client ready" mean before work starts?'
                  as="textarea"
                  rows={3}
                  hint="Example: site cleared, deposit paid, permit approved, keys available."
                />
                <CheckboxGroup
                  name="field_needs"
                  label="Field / operations"
                  options={FIELD_NEED_OPTIONS}
                  values={v.field_needs}
                  setFieldValue={setFieldValue}
                />
                <TextInput
                  name="cities_vendors"
                  label="Cities / portals / vendors to integrate or track"
                  as="textarea"
                  rows={3}
                />
                <CheckboxGroup
                  name="integration_style"
                  label="Do those systems have logins, tracking IDs, or APIs?"
                  options={INTEGRATION_STYLE_OPTIONS}
                  values={v.integration_style}
                  setFieldValue={setFieldValue}
                />
              </>
            );
          })()}

          {chapter === "strategy" && (() => {
            const v = values as DiscoveryChapterDataMap["strategy"];
            return (
              <>
                <p className={groupTitleClass}>Integrations</p>
                <CheckboxGroup
                  name="integrations"
                  label="Tools you already use or want connected"
                  options={INTEGRATION_OPTIONS}
                  values={v.integrations}
                  setFieldValue={setFieldValue}
                />
                {v.integrations.includes("other") && (
                  <TextInput name="other_integration" label="Other integration" />
                )}
                {v.integrations.includes("credit_vendor_apis") && (
                  <TextInput name="credit_vendor_apis" label="Credit / bureau / vendor APIs (name)" />
                )}
                <TextInput
                  name="must_keep_tools"
                  label="Must-keep tools that cannot be replaced in Phase 1"
                  as="textarea"
                  rows={2}
                />

                <p className={`${groupTitleClass} pt-4`}>Reporting, dashboards & AI</p>
                <ArrayTextFields
                  name="dashboard_items"
                  label="Top 3–5 things for a daily dashboard glance"
                  values={v.dashboard_items}
                  setFieldValue={setFieldValue}
                />
                <TextInput
                  name="manual_reports"
                  label="Reports you currently build by hand that should be automated"
                  as="textarea"
                  rows={3}
                />
                <CheckboxGroup
                  name="ai_interest"
                  label="AI / assistant interest (optional)"
                  options={AI_INTEREST_OPTIONS}
                  values={v.ai_interest}
                  setFieldValue={setFieldValue}
                />

                <p className={`${groupTitleClass} pt-4`}>Branding & security</p>
                <CheckboxGroup
                  name="brand_model"
                  label="Branding / multi-location / white-label"
                  options={BRAND_MODEL_OPTIONS}
                  values={v.brand_model}
                  setFieldValue={setFieldValue}
                />
                {v.brand_model.includes("white_label") && (
                  <TextInput
                    name="white_label_industry"
                    label="If white-label later: first industry you would resell to?"
                  />
                )}
                <RadioGroup
                  name="public_website"
                  label="Public website needed with the platform?"
                  options={PUBLIC_WEBSITE_OPTIONS}
                  value={v.public_website}
                  setFieldValue={setFieldValue}
                />
                <CheckboxGroup
                  name="data_sensitivity"
                  label="Data sensitivity"
                  options={DATA_SENSITIVITY_OPTIONS}
                  values={v.data_sensitivity}
                  setFieldValue={setFieldValue}
                />
                {v.data_sensitivity.includes("regulated") && (
                  <TextInput name="regulated_detail" label="Regulated data — describe" />
                )}
                <CheckboxGroup
                  name="audit_needs"
                  label="Audit / logging needs"
                  options={AUDIT_NEED_OPTIONS}
                  values={v.audit_needs}
                  setFieldValue={setFieldValue}
                />
                <RadioGroup
                  name="access_model"
                  label="Staff access model"
                  options={ACCESS_MODEL_OPTIONS}
                  value={v.access_model}
                  setFieldValue={setFieldValue}
                />

                <p className={`${groupTitleClass} pt-4`}>Priority & Phase 1 cut line</p>
                <TextInput
                  name="phase1_outcome_1"
                  label="#1 outcome that must ship first"
                  as="textarea"
                  rows={2}
                />
                <TextInput
                  name="phase1_outcome_2"
                  label="#2 outcome that must ship first"
                  as="textarea"
                  rows={2}
                />
                <TextInput
                  name="phase2_can_wait"
                  label="What can wait for Phase 2?"
                  as="textarea"
                  rows={3}
                />
                <div className="grid gap-5 sm:grid-cols-2">
                  <TextInput name="budget_ballpark" label="Budget ballpark (optional)" />
                  <TextInput name="hard_deadline" label="Hard deadline (if any)" />
                </div>
                <TextInput name="decision_maker" label="Decision maker who signs off" />
              </>
            );
          })()}

          {chapter === "wrap" && (() => {
            const v = values as DiscoveryChapterDataMap["wrap"];
            return (
              <>
                <p className={groupTitleClass}>Attachments to send back</p>
                <p className="text-sm leading-relaxed text-stone/60">
                  Check what you plan to share later — no uploads here. Rough screenshots
                  and anonymized samples are perfect.
                </p>
                <CheckboxGroup
                  name="planned_attachments"
                  label="Please attach whatever you already have"
                  options={ATTACHMENT_OPTIONS}
                  values={v.planned_attachments}
                  setFieldValue={setFieldValue}
                />
                <TextInput
                  name="notes"
                  label="Anything else we should know?"
                  as="textarea"
                  rows={4}
                />
              </>
            );
          })()}
        </Form>
      )}
    </Formik>
  );
}
