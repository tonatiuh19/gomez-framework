/**
 * End-to-end MCP tool smoke against the real DB (when env is present).
 * Covers: catalog confirm fields, dry-run gate, confirmed write, read-back.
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
  !!process.env.JWT_SECRET;

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

describe.runIf(hasDb)("MCP full functionality (DB)", () => {
  let app: ReturnType<typeof createServer>;
  let pool: mysql.Pool;
  let adminToken = "";
  let adminId = 0;
  let createdTaskPublicId = "";
  let createdEventPublicId = "";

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
      `SELECT id, email FROM admins WHERE status = 'active' ORDER BY id ASC LIMIT 1`,
    );
    if (!admins[0]) throw new Error("No active admin for MCP smoke test");
    adminId = Number(admins[0].id);
    const email = String(admins[0].email);
    const jti = crypto.randomUUID();
    adminToken = jwt.sign(
      { actor: "admin", id: adminId, email, jti },
      process.env.JWT_SECRET!,
      { expiresIn: "1h" },
    );
    await pool.execute(
      `INSERT INTO admin_sessions
        (admin_id, token_hash, remember_device, ip_address, user_agent, expires_at)
       VALUES (?,?,0,?,?,DATE_ADD(NOW(), INTERVAL 1 HOUR))`,
      [adminId, sha256(jti), "127.0.0.1", "mcp-functionality-test"],
    );
  }, 60_000);

  afterAll(async () => {
    if (createdEventPublicId) {
      await pool
        .execute(
          `UPDATE crm_calendar_events SET deleted_at = NOW() WHERE public_id = ?`,
          [createdEventPublicId],
        )
        .catch(() => undefined);
    }
    if (createdTaskPublicId) {
      await pool
        .execute(
          `UPDATE crm_tasks SET deleted_at = NOW() WHERE public_id = ?`,
          [createdTaskPublicId],
        )
        .catch(() => undefined);
    }
    await pool?.end().catch(() => undefined);
  });

  const auth = () => ({ Authorization: `Bearer ${adminToken}` });

  async function callTool(
    name: string,
    args: Record<string, unknown>,
    confirm = false,
  ) {
    return request(app)
      .post("/api/mcp/tools/call")
      .set(auth())
      .send({
        name,
        arguments: confirm
          ? { ...args, confirm: true, confirm_phrase: "CONFIRM" }
          : args,
        confirm,
      });
  }

  it("lists every tool with confirm fields on writes only", async () => {
    const res = await request(app).get("/api/mcp/tools").set(auth());
    expect(res.status).toBe(200);
    const tools = res.body.tools as Array<{
      name: string;
      readOnly: boolean;
      requiresConfirm: boolean;
      inputSchema: { properties?: Record<string, unknown> };
    }>;
    expect(tools.length).toBeGreaterThanOrEqual(30);

    // Report Hub agent tools (hub_*) are unattended by design: a person starts the run,
    // the agent must not stop for a dry-run on every job (docs/report-hub-plan.md D1).
    const hubTools = tools.filter((t) => t.name.startsWith("hub_"));
    expect(hubTools.map((t) => t.name)).toEqual(
      expect.arrayContaining(["hub_agent_checkin", "hub_jobs_claim", "hub_jobs_complete", "hub_jobs_fail"]),
    );
    for (const t of hubTools) {
      expect(t.requiresConfirm).toBe(false);
      expect(t.inputSchema.properties?.confirm).toBeFalsy();
    }

    const writes = tools.filter((t) => !t.readOnly && !t.name.startsWith("hub_"));
    const reads = tools.filter((t) => t.readOnly);
    expect(writes.length).toBeGreaterThan(0);
    expect(reads.length).toBeGreaterThan(0);

    for (const t of writes) {
      expect(t.requiresConfirm).toBe(true);
      expect(t.inputSchema.properties?.confirm).toBeTruthy();
      expect(t.inputSchema.properties?.confirm_phrase).toBeTruthy();
    }
    for (const t of reads) {
      expect(t.requiresConfirm).toBe(false);
      expect(t.inputSchema.properties?.confirm).toBeFalsy();
    }
  });

  it("dry-runs tasks_create without confirm, then executes with confirm", async () => {
    const title = `MCP smoke ${Date.now()}`;
    const dry = await callTool("tasks_create", { title, priority: "medium" }, false);
    expect(dry.status).toBe(200);
    expect(dry.body.ok).toBe(true);
    expect(dry.body.dryRun).toBe(true);
    expect(String(dry.body.result?.message || "")).toMatch(/confirm/i);

    const exec = await callTool(
      "tasks_create",
      { title, priority: "medium", description: "integration smoke" },
      true,
    );
    expect(exec.status).toBe(200);
    expect(exec.body.ok).toBe(true);
    expect(exec.body.dryRun).toBeFalsy();
    createdTaskPublicId = String(
      exec.body.result?.task?.publicId || exec.body.result?.publicId || "",
    );
    expect(createdTaskPublicId).toMatch(/\w+/);

    const got = await callTool("tasks_get", { publicId: createdTaskPublicId }, false);
    expect(got.status).toBe(200);
    expect(got.body.ok).toBe(true);
    expect(got.body.result?.task?.title).toBe(title);
  });

  it("updates task and logs time with confirm", async () => {
    expect(createdTaskPublicId).toBeTruthy();
    const upd = await callTool(
      "tasks_update",
      { publicId: createdTaskPublicId, priority: "high" },
      true,
    );
    expect(upd.status).toBe(200);
    expect(upd.body.ok).toBe(true);
    expect(upd.body.dryRun).toBeFalsy();

    const time = await callTool(
      "tasks_time_log",
      { publicId: createdTaskPublicId, minutes: 5, note: "mcp smoke" },
      true,
    );
    expect(time.status).toBe(200);
    expect(time.body.ok).toBe(true);
  });

  it("creates and updates a calendar event with confirm", async () => {
    const startsAt = new Date(Date.now() + 3600_000).toISOString();
    const create = await callTool(
      "calendar_create",
      {
        title: `MCP cal smoke ${Date.now()}`,
        startsAt,
        allDay: false,
      },
      true,
    );
    expect(create.status).toBe(200);
    expect(create.body.ok).toBe(true);
    createdEventPublicId = String(create.body.result?.publicId || "");
    expect(createdEventPublicId).toBeTruthy();

    const bad = await callTool(
      "calendar_update",
      { publicId: createdEventPublicId, startsAt: "not-a-date" },
      true,
    );
    expect(bad.status).toBe(400);
    expect(bad.body.ok).toBe(false);

    const ok = await callTool(
      "calendar_update",
      {
        publicId: createdEventPublicId,
        title: "MCP cal smoke updated",
        startsAt: new Date(Date.now() + 7200_000).toISOString(),
      },
      true,
    );
    expect(ok.status).toBe(200);
    expect(ok.body.ok).toBe(true);

    const list = await callTool("calendar_list", {}, false);
    expect(list.status).toBe(200);
    expect(list.body.ok).toBe(true);
  });

  it("read-only tools work without confirm", async () => {
    for (const name of [
      "workflows_list",
      "tasks_list",
      "team_list",
      "documents_list",
      "reminders_list",
      "notifications_list",
    ]) {
      const res = await callTool(name, { limit: 5 }, false);
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.dryRun).toBeFalsy();
    }
  });
});
