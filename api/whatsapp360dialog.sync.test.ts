/**
 * Drift guard: api/index.ts inlines pure helpers from api/whatsapp360dialog.ts
 * (Vercel monolith forbids sibling runtime imports).
 */
import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  WHATSAPP_360_API_BASE,
  WHATSAPP_DEFAULT_ASSIGNEE_PHONE_LAST10,
  WHATSAPP_MAX_BODY_CHARS,
} from "./whatsapp360dialog";

const indexSrc = fs.readFileSync(path.join(__dirname, "index.ts"), "utf8");

describe("whatsapp360dialog ↔ api/index.ts sync", () => {
  it("keeps constants + routes + MCP tools aligned (key-gated, no FF)", () => {
    expect(indexSrc).toContain(
      `const WHATSAPP_360_API_BASE = "${WHATSAPP_360_API_BASE}"`,
    );
    expect(indexSrc).toMatch(
      new RegExp(
        `const WHATSAPP_MAX_BODY_CHARS\\s*=\\s*${WHATSAPP_MAX_BODY_CHARS}\\b`,
      ),
    );
    expect(indexSrc).toContain(
      `const WHATSAPP_DEFAULT_ASSIGNEE_PHONE_LAST10 = "${WHATSAPP_DEFAULT_ASSIGNEE_PHONE_LAST10}"`,
    );
    expect(indexSrc).toContain("D360_API_KEY");
    expect(indexSrc).toContain("function whatsapp360dialogEnabled");
    expect(indexSrc).toContain("!!whatsapp360dialogApiKey");
    expect(indexSrc).not.toMatch(
      /function whatsapp360dialogEnabled[\s\S]{0,200}WHATSAPP_360DIALOG_ENABLED/,
    );
    expect(indexSrc).toContain("/api/webhooks/360dialog/whatsapp");
    expect(indexSrc).toContain("parseWhatsapp360WebhookPayload");
    expect(indexSrc).toContain("function whatsappWebhookTokenValid");
    expect(indexSrc).toContain('whatsappWebhookTokenValid(req.headers["x-verify-token"])');
    expect(indexSrc).toContain("sendWhatsapp360Text");
    expect(indexSrc).toContain("sendWhatsapp360Template");
    expect(indexSrc).toContain("sendWhatsapp360Media");
    expect(indexSrc).toContain("downloadWhatsapp360MediaToBlob");
    expect(indexSrc).toContain('name: "send_whatsapp"');
    expect(indexSrc).toContain('name: "send_wa"');
    expect(indexSrc).toContain('name: "send_contact_whatsapp"');
    expect(indexSrc).toContain('name: "list_whatsapp"');
    expect(indexSrc).toContain('name: "conversations_timeline"');
    expect(indexSrc).toContain('if (name === "conversations_timeline")');
    expect(indexSrc).toContain("[unsupported${reason ? `: ${reason}` : \"\"} — open WhatsApp on the phone to see it]");
    expect(indexSrc).toContain('name: "contacts_list"');
    expect(indexSrc).toContain("/api/admin/contacts");
    expect(indexSrc).toContain("/api/admin/conversations");
  });
});
