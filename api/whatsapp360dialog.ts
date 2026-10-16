/**
 * Pure helpers for 360dialog WhatsApp Cloud API (unit-tested).
 * Runtime fetch / DB I/O stays inline in api/index.ts (Vercel monolith).
 *
 * Enabled when D360_API_KEY is set (no separate feature flag).
 * Optional:
 *   WHATSAPP_ASSIGNED_ADMIN_ID=<admins.id>
 *   WHATSAPP_360DIALOG_VERIFY_TOKEN=<hub.verify_token for GET webhook>
 *   WHATSAPP_BUSINESS_E164=+19513783429 (display / docs)
 *
 * Default assignee phone (César profile): (951) 378-3429 → last10 9513783429
 */

import crypto from "crypto";

export const WHATSAPP_360_API_BASE = "https://waba-v2.360dialog.io";
export const WHATSAPP_MAX_BODY_CHARS = 4096;
/** César's staff profile phone — used when WHATSAPP_ASSIGNED_ADMIN_ID unset. */
export const WHATSAPP_DEFAULT_ASSIGNEE_PHONE_LAST10 = "9513783429";
export const WHATSAPP_BUSINESS_E164_DEFAULT = "+19513783429";

export function whatsapp360dialogApiKey(
  env: NodeJS.ProcessEnv = process.env,
): string {
  return String(env.D360_API_KEY || "").trim();
}

/** On when API key present (no WHATSAPP_360DIALOG_ENABLED flag). */
export function whatsapp360dialogEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return !!whatsapp360dialogApiKey(env);
}

export function whatsapp360dialogVerifyToken(
  env: NodeJS.ProcessEnv = process.env,
): string {
  return String(env.WHATSAPP_360DIALOG_VERIFY_TOKEN || "").trim();
}

export function whatsappBusinessE164(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const raw = String(env.WHATSAPP_BUSINESS_E164 || "").trim();
  return raw || WHATSAPP_BUSINESS_E164_DEFAULT;
}

/** Strip to digits for Cloud API `to` / wa_id compare. */
export function whatsappDigits(raw: string | null | undefined): string {
  return String(raw || "").replace(/\D/g, "");
}

/** Prefer +E.164 for US 11-digit (1…) or as-is with + when already international. */
export function whatsappToE164(raw: string | null | undefined): string {
  const digits = whatsappDigits(raw);
  if (!digits) return "";
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  // Mexico mobiles: WhatsApp wa_id keeps the legacy "1" (521XXXXXXXXXX); canonical E.164 is +52XXXXXXXXXX.
  if (digits.length === 13 && digits.startsWith("521")) return `+52${digits.slice(3)}`;
  return `+${digits}`;
}

/**
 * 360dialog sends the configured webhook header `X-Verify-Token` on every POST.
 * When WHATSAPP_360DIALOG_VERIFY_TOKEN is set, the header must match (constant-time).
 */
export function whatsappWebhookTokenValid(
  headerValue: string | string[] | undefined,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const expected = whatsapp360dialogVerifyToken(env);
  if (!expected) return true;
  const got = String(Array.isArray(headerValue) ? headerValue[0] : headerValue || "").trim();
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function adminPhoneMatchesWhatsappAssignee(
  adminPhone: string | null | undefined,
  last10 = WHATSAPP_DEFAULT_ASSIGNEE_PHONE_LAST10,
): boolean {
  const digits = whatsappDigits(adminPhone);
  if (!digits || !last10) return false;
  return digits.slice(-10) === last10;
}

export type Whatsapp360InboundMessage = {
  providerMessageId: string;
  fromWaId: string;
  fromE164: string;
  type: string;
  textBody: string;
  timestamp?: string;
  profileName?: string | null;
  /** Present for media types — media id for later download via Graph/360dialog. */
  mediaId?: string | null;
  mimeType?: string | null;
};

export type Whatsapp360StatusUpdate = {
  providerMessageId: string;
  status: string;
  recipientId?: string;
  errors?: string | null;
};

export type Whatsapp360ParsedWebhook = {
  messages: Whatsapp360InboundMessage[];
  statuses: Whatsapp360StatusUpdate[];
};

function inboundBodyFromMessage(msg: Record<string, unknown>): {
  type: string;
  textBody: string;
  mediaId?: string | null;
  mimeType?: string | null;
} {
  const type = String(msg.type || "unknown");
  if (type === "text") {
    const text = msg.text as { body?: string } | undefined;
    return { type, textBody: String(text?.body || "") };
  }
  if (type === "button") {
    const button = msg.button as { text?: string; payload?: string } | undefined;
    return {
      type,
      textBody: String(button?.text || button?.payload || "[button]"),
    };
  }
  if (type === "interactive") {
    const interactive = msg.interactive as
      | {
          type?: string;
          button_reply?: { title?: string };
          list_reply?: { title?: string };
        }
      | undefined;
    const title =
      interactive?.button_reply?.title ||
      interactive?.list_reply?.title ||
      interactive?.type ||
      "interactive";
    return { type, textBody: String(title) };
  }
  if (
    type === "image" ||
    type === "audio" ||
    type === "video" ||
    type === "document" ||
    type === "sticker"
  ) {
    const media = msg[type] as
      | { id?: string; mime_type?: string; caption?: string; filename?: string }
      | undefined;
    const caption = String(media?.caption || "").trim();
    const filename = String(media?.filename || "").trim();
    const label = caption || filename || `[${type}]`;
    return {
      type,
      textBody: label,
      mediaId: media?.id ? String(media.id) : null,
      mimeType: media?.mime_type ? String(media.mime_type) : null,
    };
  }
  if (type === "reaction") {
    const reaction = msg.reaction as { emoji?: string } | undefined;
    const emoji = String(reaction?.emoji || "").trim();
    return { type, textBody: emoji ? `[reaction ${emoji}]` : "[reaction removed]" };
  }
  if (type === "unsupported") {
    // WhatsApp withholds content it can't deliver to the API (view-once, polls, newer message kinds).
    const errors = Array.isArray(msg.errors) ? (msg.errors as Array<{ title?: string }>) : [];
    const reason = String(errors[0]?.title || "").trim();
    return {
      type,
      textBody: `[unsupported${reason ? `: ${reason}` : ""} — open WhatsApp on the phone to see it]`,
    };
  }
  return { type, textBody: `[${type}]` };
}

/**
 * Parse Meta Cloud API–compatible webhook body from 360dialog.
 * Ignores non-messages fields; safe on malformed payloads.
 */
export function parseWhatsapp360WebhookPayload(
  body: unknown,
): Whatsapp360ParsedWebhook {
  const messages: Whatsapp360InboundMessage[] = [];
  const statuses: Whatsapp360StatusUpdate[] = [];
  const root = body as {
    entry?: Array<{
      changes?: Array<{
        value?: {
          messages?: Array<Record<string, unknown>>;
          statuses?: Array<Record<string, unknown>>;
          contacts?: Array<{
            wa_id?: string;
            profile?: { name?: string };
          }>;
        };
      }>;
    }>;
  };
  const entries = Array.isArray(root?.entry) ? root.entry : [];
  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const value = change?.value || {};
      const contacts = Array.isArray(value.contacts) ? value.contacts : [];
      const nameByWa = new Map<string, string>();
      for (const c of contacts) {
        const wa = whatsappDigits(c?.wa_id);
        const name = String(c?.profile?.name || "").trim();
        if (wa && name) nameByWa.set(wa, name);
      }
      const msgs = Array.isArray(value.messages) ? value.messages : [];
      for (const msg of msgs) {
        const fromWaId = whatsappDigits(String(msg.from || ""));
        if (!fromWaId) continue;
        const providerMessageId = String(msg.id || "").trim();
        if (!providerMessageId) continue;
        const parsed = inboundBodyFromMessage(msg);
        messages.push({
          providerMessageId,
          fromWaId,
          fromE164: whatsappToE164(fromWaId),
          type: parsed.type,
          textBody: parsed.textBody,
          timestamp: msg.timestamp != null ? String(msg.timestamp) : undefined,
          profileName: nameByWa.get(fromWaId) || null,
          mediaId: parsed.mediaId ?? null,
          mimeType: parsed.mimeType ?? null,
        });
      }
      const sts = Array.isArray(value.statuses) ? value.statuses : [];
      for (const st of sts) {
        const providerMessageId = String(st.id || "").trim();
        if (!providerMessageId) continue;
        const status = String(st.status || "")
          .trim()
          .toLowerCase();
        const errors = Array.isArray(st.errors)
          ? JSON.stringify(st.errors).slice(0, 500)
          : null;
        statuses.push({
          providerMessageId,
          status,
          recipientId:
            st.recipient_id != null ? String(st.recipient_id) : undefined,
          errors,
        });
      }
    }
  }
  return { messages, statuses };
}

/** Map Cloud API status → conversation_messages.provider_status. */
export function mapWhatsapp360ProviderStatus(status: string): string {
  const s = String(status || "")
    .trim()
    .toLowerCase();
  if (s === "sent" || s === "delivered" || s === "read" || s === "failed") {
    return s;
  }
  if (s === "accepted" || s === "queued") return "accepted";
  return s || "unknown";
}

export function whatsappBodyWithinLimit(
  body: string,
  max = WHATSAPP_MAX_BODY_CHARS,
): boolean {
  return [...String(body || "")].length <= max;
}

/** True when last inbound message is within Meta's ~24h customer-care window. */
export function withinWhatsappSessionWindow(
  lastInboundAt: Date | string | null | undefined,
  now = new Date(),
  windowMs = 24 * 60 * 60 * 1000,
): boolean {
  if (!lastInboundAt) return false;
  const t =
    lastInboundAt instanceof Date
      ? lastInboundAt.getTime()
      : new Date(lastInboundAt).getTime();
  if (!Number.isFinite(t)) return false;
  return now.getTime() - t <= windowMs;
}
