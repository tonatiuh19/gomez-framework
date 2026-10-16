/**
 * MCP WhatsApp + contacts tools against the real DB (when env is present).
 * 360dialog network calls are stubbed by VITEST=true inside api/index.ts — nothing is sent.
 * Covers: catalog, contacts CRUD, hub list (contacts + unknown senders), dry-run gate,
 * confirmed sends (text / template / media / by phone), timeline read + unread reset,
 * last-message direction, assignee-only access.
 */
import "dotenv/config";
import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import mysql, { type RowDataPacket } from "mysql2/promise";
import { createServer } from "./index";

const hasDb =
  !!process.env.DB_HOST &&
  !!process.env.DB_USER &&
  !!process.env.DB_PASSWORD &&
  !!process.env.DB_NAME &&
  !!process.env.JWT_SECRET &&
  !!process.env.D360_API_KEY;

const ASSIGNEE_LAST10 = "9513783429";
const ADMIN_COOKIE = "gf_admin_session";
const WA_TOOLS = [
  "contacts_list",
  "contacts_get",
  "contacts_create",
  "contacts_update",
  "conversations_list",
  "list_whatsapp",
  "conversations_timeline",
  "send_whatsapp",
  "send_wa",
  "send_contact_whatsapp",
];

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

describe.runIf(hasDb)("MCP WhatsApp + contacts tools (DB)", () => {
  let app: ReturnType<typeof createServer>;
  let pool: mysql.Pool;
  let assigneeToken = "";
  let otherToken = "";
  let contactId = 0;
  const sessionJtis: string[] = [];
  const suffix = String(Date.now()).slice(-7);
  const testPhone = `+1555${suffix}`;
  const lastName = `McpWa${suffix}`;

  async function sessionToken(adminId: number, email: string): Promise<string> {
    const jti = crypto.randomUUID();
    sessionJtis.push(jti);
    await pool.execute(
      `INSERT INTO admin_sessions
        (admin_id, token_hash, remember_device, ip_address, user_agent, expires_at)
       VALUES (?,?,0,?,?,DATE_ADD(NOW(), INTERVAL 1 HOUR))`,
      [adminId, sha256(jti), "127.0.0.1", "mcp-whatsapp-test"],
    );
    return jwt.sign({ actor: "admin", id: adminId, email, jti }, process.env.JWT_SECRET!, {
      expiresIn: "1h",
    });
  }

  beforeAll(async () => {
    process.env.VITEST = "true";
    app = createServer();
    pool = mysql.createPool({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 4000),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      ssl: process.env.DB_SSL === "false" ? undefined : { minVersion: "TLSv1.2" },
      connectionLimit: 2,
    });

    const [admins] = await pool.query<RowDataPacket[]>(
      `SELECT id, email, phone FROM admins WHERE status = 'active' ORDER BY id ASC`,
    );
    const envAssignee = Number(process.env.WHATSAPP_ASSIGNED_ADMIN_ID || 0);
    const assignee = admins.find((a) =>
      envAssignee > 0
        ? Number(a.id) === envAssignee
        : String(a.phone || "").replace(/\D/g, "").slice(-10) === ASSIGNEE_LAST10,
    );
    if (!assignee) throw new Error("No WhatsApp assignee admin for MCP WhatsApp test");
    assigneeToken = await sessionToken(Number(assignee.id), String(assignee.email));
    const other = admins.find((a) => Number(a.id) !== Number(assignee.id));
    if (other) otherToken = await sessionToken(Number(other.id), String(other.email));
  }, 60_000);

  afterAll(async () => {
    if (contactId) {
      const [convs] = await pool
        .query<RowDataPacket[]>(`SELECT id FROM conversations WHERE contact_id = ?`, [contactId])
        .catch(() => [[] as RowDataPacket[]]);
      for (const c of convs) {
        await pool
          .execute(`DELETE FROM conversation_messages WHERE conversation_id = ?`, [c.id])
          .catch(() => undefined);
        await pool.execute(`DELETE FROM conversations WHERE id = ?`, [c.id]).catch(() => undefined);
      }
      await pool
        .execute(`UPDATE contacts SET deleted_at = NOW() WHERE id = ?`, [contactId])
        .catch(() => undefined);
    }
    for (const jti of sessionJtis) {
      await pool
        .execute(`DELETE FROM admin_sessions WHERE token_hash = ?`, [sha256(jti)])
        .catch(() => undefined);
    }
    await pool?.end().catch(() => undefined);
  });

  async function callTool(
    token: string,
    name: string,
    args: Record<string, unknown>,
    confirm = false,
  ) {
    return request(app)
      .post("/api/mcp/tools/call")
      .set({ Authorization: `Bearer ${token}` })
      .send({
        name,
        arguments: confirm ? { ...args, confirm: true, confirm_phrase: "CONFIRM" } : args,
        confirm,
      });
  }

  it("catalog exposes every WhatsApp + contacts tool", async () => {
    const res = await request(app)
      .get("/api/mcp/tools")
      .set({ Authorization: `Bearer ${assigneeToken}` });
    expect(res.status).toBe(200);
    const names = (res.body.tools as Array<{ name: string }>).map((t) => t.name);
    for (const n of WA_TOOLS) {
      expect(names).toContain(n);
    }
  });

  it("streamable /api/mcp tools/list publishes WhatsApp + contacts tools with clean schemas", async () => {
    const res = await request(app)
      .post("/api/mcp")
      .set("Cookie", `${ADMIN_COOKIE}=${assigneeToken}`)
      .set("Accept", "application/json, text/event-stream")
      .send({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} });
    expect(res.status).toBe(200);
    const tools = res.body.result?.tools as Array<{
      name: string;
      inputSchema: Record<string, unknown>;
    }>;
    for (const t of tools) {
      expect(t.inputSchema.type).toBe("object");
      expect(t.inputSchema).not.toHaveProperty("$schema");
    }
    const names = tools.map((t) => t.name);
    for (const n of WA_TOOLS) expect(names).toContain(n);
  });

  it("contacts_create dry-runs, creates, then blocks duplicates", async () => {
    const args = { firstName: "Mcp", lastName, phone: testPhone };
    const dry = await callTool(assigneeToken, "contacts_create", args, false);
    expect(dry.status).toBe(200);
    expect(dry.body.dryRun).toBe(true);

    const created = await callTool(assigneeToken, "contacts_create", args, true);
    expect(created.status).toBe(200);
    expect(created.body.ok).toBe(true);
    contactId = Number(created.body.result?.contact?.id);
    expect(contactId).toBeGreaterThan(0);

    const dup = await callTool(assigneeToken, "contacts_create", args, true);
    expect(dup.status).toBe(400);
    expect(String(dup.body.error)).toMatch(/duplicate_contact/);
  });

  it("contacts_get / contacts_update / contacts_list round-trip", async () => {
    const got = await callTool(assigneeToken, "contacts_get", { id: contactId });
    expect(got.status).toBe(200);
    expect(got.body.result?.contact?.lastName).toBe(lastName);

    const upd = await callTool(
      assigneeToken,
      "contacts_update",
      { id: contactId, company: "MCP Test Co" },
      true,
    );
    expect(upd.status).toBe(200);
    expect(upd.body.ok).toBe(true);

    const list = await callTool(assigneeToken, "contacts_list", { q: lastName });
    expect(list.status).toBe(200);
    const rows = JSON.stringify(list.body.result);
    expect(rows).toContain(lastName);
    expect(rows).toContain("MCP Test Co");
  });

  it("send_contact_whatsapp dry-runs without confirm (nothing stored)", async () => {
    const dry = await callTool(
      assigneeToken,
      "send_contact_whatsapp",
      { contactId, body: "dry run" },
      false,
    );
    expect(dry.status).toBe(200);
    expect(dry.body.dryRun).toBe(true);
    expect(dry.body.result?.preview?.wouldSend).toBe(true);
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT m.id FROM conversation_messages m
       JOIN conversations c ON c.id = m.conversation_id
       WHERE c.contact_id = ?`,
      [contactId],
    );
    expect(rows.length).toBe(0);
  });

  it("blocks free-form text and media outside the 24h window; template still sends", async () => {
    const text = await callTool(
      assigneeToken,
      "send_contact_whatsapp",
      { contactId, body: "MCP text test" },
      true,
    );
    expect(text.status).toBe(400);
    expect(text.body.error).toBe("session_window_closed");
    expect(text.body.result?.sessionWindowOpen).toBe(false);

    const media = await callTool(
      assigneeToken,
      "send_wa",
      { kind: "contact", id: contactId, mediaUrl: "https://www.go-mez.com/favicon.ico", mediaType: "image" },
      true,
    );
    expect(media.status).toBe(400);
    expect(media.body.error).toBe("session_window_closed");

    const tpl = await callTool(
      assigneeToken,
      "send_whatsapp",
      { kind: "contact", id: contactId, templateName: "hello_world", templateLanguage: "en_US" },
      true,
    );
    expect(tpl.status).toBe(200);
    expect(tpl.body.ok).toBe(true);
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT direction, template_name, to_address, provider_message_id
       FROM conversation_messages WHERE id = ?`,
      [Number(tpl.body.result?.messageId)],
    );
    expect(rows[0]).toMatchObject({
      direction: "outbound",
      template_name: "hello_world",
      to_address: testPhone,
    });
    expect(String(rows[0].provider_message_id)).toMatch(/^vitest-/);
  });

  it("sends text and media inside the 24h window; phone lookup resolves", async () => {
    // Simulate the contact messaging first (opens the session window).
    const [conv] = await pool.query<RowDataPacket[]>(
      `SELECT id FROM conversations WHERE contact_id = ? AND channel = 'whatsapp' LIMIT 1`,
      [contactId],
    );
    await pool.execute(
      `INSERT INTO conversation_messages
        (conversation_id, direction, channel, body, from_address, to_address, provider_message_id, provider_status)
       VALUES (?, 'inbound', 'whatsapp', 'hi', ?, '+19513783429', ?, 'delivered')`,
      [conv[0].id, testPhone, `vitest-in-${suffix}`],
    );

    const text = await callTool(
      assigneeToken,
      "send_contact_whatsapp",
      { contactId, body: "MCP text test" },
      true,
    );
    expect(text.status).toBe(200);
    expect(text.body.ok).toBe(true);
    expect(text.body.result?.sessionWindowOpen).toBe(true);
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT body, to_address FROM conversation_messages WHERE id = ?`,
      [Number(text.body.result?.messageId)],
    );
    expect(rows[0]).toMatchObject({ body: "MCP text test", to_address: testPhone });

    const media = await callTool(
      assigneeToken,
      "send_wa",
      {
        kind: "contact",
        id: contactId,
        mediaUrl: "https://www.go-mez.com/favicon.ico",
        mediaType: "image",
        body: "caption",
      },
      true,
    );
    expect(media.status).toBe(200);
    expect(media.body.ok).toBe(true);

    const byPhone = await callTool(
      assigneeToken,
      "send_contact_whatsapp",
      { phone: testPhone, body: "by phone" },
      true,
    );
    expect(byPhone.status).toBe(200);
    expect(byPhone.body.result?.contactId).toBe(contactId);

    const missing = await callTool(
      assigneeToken,
      "send_contact_whatsapp",
      { phone: "+15550000000", body: "nobody" },
      true,
    );
    expect(missing.status).toBe(400);
    expect(missing.body.error).toBe("contact_not_found");
  });

  it("conversations_timeline reads the chat with directions; replies and opening clear unread", async () => {
    const [conv] = await pool.query<RowDataPacket[]>(
      `SELECT id FROM conversations WHERE contact_id = ? AND channel = 'whatsapp' LIMIT 1`,
      [contactId],
    );
    const convId = Number(conv[0].id);

    // Customer writes again → unread grows and the list shows they wrote last.
    await pool.execute(
      `INSERT INTO conversation_messages
        (conversation_id, direction, channel, body, from_address, to_address, provider_message_id, provider_status, created_at)
       VALUES (?, 'inbound', 'whatsapp', 'are you there?', ?, '+19513783429', ?, 'delivered', DATE_ADD(NOW(), INTERVAL 1 SECOND))`,
      [convId, testPhone, `vitest-in2-${suffix}`],
    );
    await pool.execute(`UPDATE conversations SET unread_count = 3 WHERE id = ?`, [convId]);
    const listed = await callTool(assigneeToken, "conversations_list", { q: lastName });
    const item = (listed.body.result?.contacts as Array<Record<string, unknown>>).find(
      (i) => i.contactId === contactId,
    );
    expect(item?.lastMessageDirection).toBe("inbound");
    expect(item?.unreadCount).toBe(3);

    // Peek leaves unread alone.
    const peek = await callTool(assigneeToken, "conversations_timeline", {
      kind: "contact",
      id: contactId,
      markRead: false,
    });
    expect(peek.status).toBe(200);
    const msgs = peek.body.result?.messages as Array<{ direction: string; body: string | null }>;
    expect(msgs.length).toBeGreaterThanOrEqual(4);
    expect(msgs.some((m) => m.direction === "outbound")).toBe(true);
    expect(msgs[msgs.length - 1]).toMatchObject({ direction: "inbound", body: "are you there?" });
    const [afterPeek] = await pool.query<RowDataPacket[]>(
      `SELECT unread_count FROM conversations WHERE id = ?`,
      [convId],
    );
    expect(Number(afterPeek[0].unread_count)).toBe(3);

    // limit returns the newest N, oldest first.
    const last2 = await callTool(assigneeToken, "conversations_timeline", {
      kind: "contact",
      id: contactId,
      limit: 2,
      markRead: false,
    });
    const two = last2.body.result?.messages as Array<{ body: string | null }>;
    expect(two.length).toBe(2);
    expect(two[1].body).toBe("are you there?");

    // Opening (default) marks read.
    const open = await callTool(assigneeToken, "conversations_timeline", { kind: "contact", id: contactId });
    expect(open.status).toBe(200);
    expect(open.body.result?.contact?.unreadCount).toBe(0);

    // Replying also clears unread and flips direction to outbound.
    await pool.execute(`UPDATE conversations SET unread_count = 2 WHERE id = ?`, [convId]);
    const reply = await callTool(
      assigneeToken,
      "send_contact_whatsapp",
      { contactId, body: "yes, here" },
      true,
    );
    expect(reply.status).toBe(200);
    const [afterReply] = await pool.query<RowDataPacket[]>(
      `SELECT unread_count FROM conversations WHERE id = ?`,
      [convId],
    );
    expect(Number(afterReply[0].unread_count)).toBe(0);
    const relisted = await callTool(assigneeToken, "conversations_list", { q: lastName });
    const again = (relisted.body.result?.contacts as Array<Record<string, unknown>>).find(
      (i) => i.contactId === contactId,
    );
    expect(again?.lastMessageDirection).toBe("outbound");

    const bad = await callTool(assigneeToken, "conversations_timeline", { kind: "nope", id: 1 });
    expect(bad.status).toBe(400);
  });

  it("conversations_list / list_whatsapp include CRM contacts and unknown senders", async () => {
    const byName = await callTool(assigneeToken, "conversations_list", { q: lastName });
    expect(byName.status).toBe(200);
    const items = byName.body.result?.contacts as Array<Record<string, unknown>>;
    expect(items.some((i) => i.kind === "contact" && i.contactId === contactId)).toBe(true);

    const [unknown] = await pool.query<RowDataPacket[]>(
      `SELECT id FROM conversation_unknown_contacts WHERE status = 'open' LIMIT 1`,
    );
    const all = await callTool(assigneeToken, "list_whatsapp", { limit: 100 });
    expect(all.status).toBe(200);
    expect(all.body.result?.pagination?.total).toBeGreaterThan(0);
    if (unknown[0]) {
      const kinds = (all.body.result?.contacts as Array<{ kind: string }>).map((i) => i.kind);
      expect(kinds).toContain("unknown");
    }
  });

  it("non-assignee admins cannot list or send WhatsApp", async () => {
    if (!otherToken) return;
    const list = await callTool(otherToken, "conversations_list", {});
    expect(list.status).toBe(400);
    expect(list.body.error).toBe("conversations_locked");

    const timeline = await callTool(otherToken, "conversations_timeline", { kind: "contact", id: contactId });
    expect(timeline.status).toBe(400);
    expect(timeline.body.error).toBe("conversations_locked");

    const send = await callTool(otherToken, "send_whatsapp", { kind: "contact", id: contactId, body: "x" }, true);
    expect(send.status).toBe(400);
    expect(send.body.error).toBe("whatsapp_disabled");
  });
});
