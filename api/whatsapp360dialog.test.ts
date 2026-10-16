import { describe, expect, it } from "vitest";
import {
  WHATSAPP_DEFAULT_ASSIGNEE_PHONE_LAST10,
  WHATSAPP_MAX_BODY_CHARS,
  adminPhoneMatchesWhatsappAssignee,
  mapWhatsapp360ProviderStatus,
  parseWhatsapp360WebhookPayload,
  whatsapp360dialogEnabled,
  whatsappBodyWithinLimit,
  whatsappDigits,
  whatsappToE164,
  whatsappWebhookTokenValid,
  withinWhatsappSessionWindow,
} from "./whatsapp360dialog";

describe("whatsapp360dialog helpers", () => {
  it("enables when D360_API_KEY is set (no feature flag)", () => {
    expect(
      whatsapp360dialogEnabled({
        D360_API_KEY: "secret",
      }),
    ).toBe(true);
    expect(
      whatsapp360dialogEnabled({
        D360_API_KEY: "",
      }),
    ).toBe(false);
    expect(
      whatsapp360dialogEnabled({
        WHATSAPP_360DIALOG_ENABLED: "0",
        D360_API_KEY: "secret",
      }),
    ).toBe(true);
  });

  it("normalizes wa ids to E.164 and matches César assignee phone", () => {
    expect(whatsappDigits("+1 (951) 378-3429")).toBe("19513783429");
    expect(whatsappToE164("9513783429")).toBe("+19513783429");
    expect(whatsappToE164("19513783429")).toBe("+19513783429");
    expect(whatsappToE164("5214741400363")).toBe("+524741400363");
    expect(whatsappToE164("+52 474 140 0363")).toBe("+524741400363");
    expect(WHATSAPP_DEFAULT_ASSIGNEE_PHONE_LAST10).toBe("9513783429");
    expect(adminPhoneMatchesWhatsappAssignee("(951) 378-3429")).toBe(true);
    expect(adminPhoneMatchesWhatsappAssignee("+19515551212")).toBe(false);
  });

  it("validates webhook X-Verify-Token only when configured", () => {
    const env = { WHATSAPP_360DIALOG_VERIFY_TOKEN: "secret-token" };
    expect(whatsappWebhookTokenValid("secret-token", env)).toBe(true);
    expect(whatsappWebhookTokenValid(["secret-token"], env)).toBe(true);
    expect(whatsappWebhookTokenValid("wrong", env)).toBe(false);
    expect(whatsappWebhookTokenValid(undefined, env)).toBe(false);
    expect(whatsappWebhookTokenValid(undefined, {})).toBe(true);
  });

  it("labels reactions and unsupported messages readably", () => {
    const parsed = parseWhatsapp360WebhookPayload({
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  { from: "5214741400363", id: "wamid.r1", type: "reaction", reaction: { message_id: "x", emoji: "👍" } },
                  { from: "5214741400363", id: "wamid.r2", type: "reaction", reaction: { message_id: "x" } },
                  {
                    from: "5214741400363",
                    id: "wamid.u1",
                    type: "unsupported",
                    errors: [{ code: 131051, title: "Message type unknown" }],
                  },
                  { from: "5214741400363", id: "wamid.u2", type: "unsupported" },
                ],
              },
            },
          ],
        },
      ],
    });
    expect(parsed.messages.map((m) => m.textBody)).toEqual([
      "[reaction 👍]",
      "[reaction removed]",
      "[unsupported: Message type unknown — open WhatsApp on the phone to see it]",
      "[unsupported — open WhatsApp on the phone to see it]",
    ]);
    expect(parsed.messages[0].fromE164).toBe("+524741400363");
  });

  it("parses Cloud API webhook messages + statuses including media id", () => {
    const parsed = parseWhatsapp360WebhookPayload({
      object: "whatsapp_business_account",
      entry: [
        {
          changes: [
            {
              value: {
                contacts: [
                  {
                    wa_id: "15551234567",
                    profile: { name: "Alex" },
                  },
                ],
                messages: [
                  {
                    from: "15551234567",
                    id: "wamid.ABC",
                    timestamp: "1710000000",
                    type: "text",
                    text: { body: "Hola" },
                  },
                  {
                    from: "15551234567",
                    id: "wamid.IMG",
                    type: "image",
                    image: { id: "media1", mime_type: "image/jpeg", caption: "pic" },
                  },
                ],
                statuses: [
                  {
                    id: "wamid.OUT",
                    status: "delivered",
                    recipient_id: "15551234567",
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    expect(parsed.messages).toHaveLength(2);
    expect(parsed.messages[0]).toMatchObject({
      providerMessageId: "wamid.ABC",
      fromE164: "+15551234567",
      textBody: "Hola",
      profileName: "Alex",
    });
    expect(parsed.messages[1]).toMatchObject({
      providerMessageId: "wamid.IMG",
      textBody: "pic",
      mediaId: "media1",
      mimeType: "image/jpeg",
    });
    expect(parsed.statuses[0]).toMatchObject({
      providerMessageId: "wamid.OUT",
      status: "delivered",
    });
    expect(mapWhatsapp360ProviderStatus("queued")).toBe("accepted");
  });

  it("enforces body length and session window", () => {
    expect(whatsappBodyWithinLimit("hi")).toBe(true);
    expect(whatsappBodyWithinLimit("x".repeat(WHATSAPP_MAX_BODY_CHARS + 1))).toBe(
      false,
    );
    const now = new Date("2026-10-07T12:00:00Z");
    expect(
      withinWhatsappSessionWindow(
        new Date("2026-10-07T10:00:00Z"),
        now,
      ),
    ).toBe(true);
    expect(
      withinWhatsappSessionWindow(
        new Date("2026-10-05T12:00:00Z"),
        now,
      ),
    ).toBe(false);
    expect(withinWhatsappSessionWindow(null, now)).toBe(false);
  });

  it("ignores malformed webhook payloads", () => {
    expect(parseWhatsapp360WebhookPayload(null)).toEqual({
      messages: [],
      statuses: [],
    });
    expect(parseWhatsapp360WebhookPayload({})).toEqual({
      messages: [],
      statuses: [],
    });
  });
});
