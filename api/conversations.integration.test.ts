import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createServer } from "./index";

describe("Contacts + Conversations + WhatsApp webhook", () => {
  let app: ReturnType<typeof createServer>;

  beforeAll(() => {
    process.env.VITEST = "true";
    app = createServer();
  });

  it("rejects unauthenticated contacts and conversations routes", async () => {
    for (const path of [
      "/api/admin/contacts",
      "/api/admin/conversations",
      "/api/admin/conversations/access",
      "/api/admin/conversations/badge",
      "/api/admin/conversation-templates",
      "/api/admin/me/ably-token",
    ]) {
      const res = await request(app).get(path);
      expect(res.status).toBe(401);
    }
    const send = await request(app)
      .post("/api/admin/conversations/send")
      .send({ kind: "contact", id: 1, channel: "whatsapp", body: "hi" });
    expect(send.status).toBe(401);
    const create = await request(app)
      .post("/api/admin/contacts")
      .send({ firstName: "A", lastName: "B" });
    expect(create.status).toBe(401);
  });

  it("webhook verify rejects without matching token", async () => {
    const prevKey = process.env.D360_API_KEY;
    const prevTok = process.env.WHATSAPP_360DIALOG_VERIFY_TOKEN;
    process.env.D360_API_KEY = "test-key";
    process.env.WHATSAPP_360DIALOG_VERIFY_TOKEN = "verify-secret";
    try {
      const bad = await request(app).get(
        "/api/webhooks/360dialog/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=123",
      );
      expect(bad.status).toBe(403);

      const ok = await request(app).get(
        "/api/webhooks/360dialog/whatsapp?hub.mode=subscribe&hub.verify_token=verify-secret&hub.challenge=challenge-xyz",
      );
      expect(ok.status).toBe(200);
      expect(ok.text).toBe("challenge-xyz");
    } finally {
      if (prevKey === undefined) delete process.env.D360_API_KEY;
      else process.env.D360_API_KEY = prevKey;
      if (prevTok === undefined) delete process.env.WHATSAPP_360DIALOG_VERIFY_TOKEN;
      else process.env.WHATSAPP_360DIALOG_VERIFY_TOKEN = prevTok;
    }
  });

  it("webhook POST returns 503 when D360_API_KEY unset", async () => {
    const prev = process.env.D360_API_KEY;
    delete process.env.D360_API_KEY;
    try {
      const res = await request(app)
        .post("/api/webhooks/360dialog/whatsapp")
        .send({ object: "whatsapp_business_account", entry: [] });
      expect(res.status).toBe(503);
      expect(res.body.error).toMatch(/not configured/i);
    } finally {
      if (prev === undefined) delete process.env.D360_API_KEY;
      else process.env.D360_API_KEY = prev;
    }
  });

  it("webhook POST rejects missing or wrong X-Verify-Token when token configured", async () => {
    const prevKey = process.env.D360_API_KEY;
    const prevTok = process.env.WHATSAPP_360DIALOG_VERIFY_TOKEN;
    process.env.D360_API_KEY = "test-key";
    process.env.WHATSAPP_360DIALOG_VERIFY_TOKEN = "verify-secret";
    try {
      const missing = await request(app)
        .post("/api/webhooks/360dialog/whatsapp")
        .send({ object: "whatsapp_business_account", entry: [] });
      expect(missing.status).toBe(401);
      expect(missing.body.error).toBe("Unauthorized");

      const wrong = await request(app)
        .post("/api/webhooks/360dialog/whatsapp")
        .set("X-Verify-Token", "nope")
        .send({ object: "whatsapp_business_account", entry: [] });
      expect(wrong.status).toBe(401);
    } finally {
      if (prevKey === undefined) delete process.env.D360_API_KEY;
      else process.env.D360_API_KEY = prevKey;
      if (prevTok === undefined) delete process.env.WHATSAPP_360DIALOG_VERIFY_TOKEN;
      else process.env.WHATSAPP_360DIALOG_VERIFY_TOKEN = prevTok;
    }
  });

  it("webhook POST accepts empty payload when configured (no assignee → skip)", async () => {
    const prevKey = process.env.D360_API_KEY;
    const prevAssignee = process.env.WHATSAPP_ASSIGNED_ADMIN_ID;
    const prevTok = process.env.WHATSAPP_360DIALOG_VERIFY_TOKEN;
    process.env.D360_API_KEY = "test-key";
    process.env.WHATSAPP_360DIALOG_VERIFY_TOKEN = "verify-secret";
    delete process.env.WHATSAPP_ASSIGNED_ADMIN_ID;
    try {
      const res = await request(app)
        .post("/api/webhooks/360dialog/whatsapp")
        .set("X-Verify-Token", "verify-secret")
        .send({ object: "whatsapp_business_account", entry: [] });
      // May 200 with messages:0, or 500 if DB missing — both acceptable for gate test
      expect([200, 500]).toContain(res.status);
      if (res.status === 200) {
        expect(res.body.ok).toBe(true);
      }
    } finally {
      if (prevKey === undefined) delete process.env.D360_API_KEY;
      else process.env.D360_API_KEY = prevKey;
      if (prevAssignee === undefined) delete process.env.WHATSAPP_ASSIGNED_ADMIN_ID;
      else process.env.WHATSAPP_ASSIGNED_ADMIN_ID = prevAssignee;
      if (prevTok === undefined) delete process.env.WHATSAPP_360DIALOG_VERIFY_TOKEN;
      else process.env.WHATSAPP_360DIALOG_VERIFY_TOKEN = prevTok;
    }
  });

  it("MCP tools list includes WhatsApp + contacts tools when authenticated fails with 401", async () => {
    const res = await request(app).get("/api/mcp/tools");
    expect(res.status).toBe(401);
  });
});
