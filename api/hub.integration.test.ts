/**
 * Report Hub — HTTP integration tests.
 *
 * Part 1 (always runs, no DB): auth boundaries that must hold before any query.
 * Part 2 (opt-in): full flow against a database that HAS the hub migration applied.
 *   Run with HUB_DB_TESTS=1 (and DB_* + JWT_SECRET) — never against production data
 *   you care about: it creates and deletes a throwaway app, keys, jobs and reports.
 */
import "dotenv/config";
import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import mysql, { type RowDataPacket } from "mysql2/promise";
import { createServer } from "./index";

const TEST_KEYS = JSON.stringify({ k1: crypto.randomBytes(32).toString("base64") });
const FAKE_KEY = `gmzk_live_${"A".repeat(40)}`;

describe("Report Hub — auth boundaries (no DB)", () => {
  it("returns 503 hub_not_configured when HUB_KEYS_JSON is missing", async () => {
    const prev = { k: process.env.HUB_KEYS_JSON, a: process.env.HUB_ACTIVE_KEY_ID };
    delete process.env.HUB_KEYS_JSON;
    delete process.env.HUB_ACTIVE_KEY_ID;
    try {
      const res = await request(createServer()).get("/api/hub/v1/status").set("Authorization", `Bearer ${FAKE_KEY}`);
      expect(res.status).toBe(503);
      expect(res.body.code).toBe("hub_not_configured");
    } finally {
      if (prev.k) process.env.HUB_KEYS_JSON = prev.k;
      if (prev.a) process.env.HUB_ACTIVE_KEY_ID = prev.a;
    }
  });

  it("rejects missing / malformed keys with 401 before touching the DB", async () => {
    process.env.HUB_KEYS_JSON = TEST_KEYS;
    process.env.HUB_ACTIVE_KEY_ID = "k1";
    const app = createServer();
    for (const auth of [undefined, "Bearer nope", "Bearer gmzk_live_short", "Basic abc"]) {
      const req = request(app).get("/api/hub/v1/status");
      const res = auth ? await req.set("Authorization", auth) : await req;
      expect(res.status, String(auth)).toBe(401);
      expect(res.body).toEqual({ error: "Missing or invalid API key.", code: "unauthorized" });
      expect(res.headers["x-request-id"]).toBeTruthy();
      expect(res.headers["cache-control"]).toBe("no-store");
    }
  });

  it("never lets a hub key act as an admin session", async () => {
    const res = await request(createServer()).get("/api/admin/hub/overview").set("Authorization", `Bearer ${FAKE_KEY}`);
    expect(res.status).toBe(401);
    const tasks = await request(createServer()).get("/api/admin/tasks").set("Authorization", `Bearer ${FAKE_KEY}`);
    expect(tasks.status).toBe(401);
  });

  it("never lets a hub key call the MCP server", async () => {
    const res = await request(createServer())
      .post("/api/mcp")
      .set("Authorization", `Bearer ${FAKE_KEY}`)
      .send({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(res.status).toBe(401);
  });

  it("protects the maintenance cron", async () => {
    const res = await request(createServer()).get("/api/cron/hub-maintenance");
    expect([401, 503]).toContain(res.status);
  });
});

const runDb =
  process.env.HUB_DB_TESTS === "1" &&
  !!process.env.DB_HOST &&
  !!process.env.DB_USER &&
  !!process.env.DB_PASSWORD &&
  !!process.env.DB_NAME &&
  !!process.env.JWT_SECRET;

const RAV4_VIN = "2T3BF4DV1BW085448";
const RAV4_DATA = {
  vin: RAV4_VIN,
  pulledAt: "2026-12-15T15:37:00Z",
  vehicle: { year: 2011, make: "TOYOTA", model: "RAV4" },
  inspections: [
    { date: "10/07/2026", odometer: "194,826", result: "Passed" },
    { date: "10/02/2026", odometer: "194,730", result: "Failed" },
    { date: "09/21/2024", odometer: "189,791", result: "Passed" },
  ],
  pageSectionsSeen: ["Inspections"],
};

describe.runIf(runDb)("Report Hub — full flow (DB, HUB_DB_TESTS=1)", () => {
  let app: ReturnType<typeof createServer>;
  let pool: mysql.Pool;
  let adminToken = "";
  let consumerId = "";
  let otherConsumerId = "";
  let liveKey = "";
  let readOnlyKey = "";
  let otherKey = "";
  const slug = `hubtest-${crypto.randomBytes(3).toString("hex")}`;
  const agentId = `vitest-${crypto.randomBytes(3).toString("hex")}`;

  const admin = () => ({ Cookie: `gf_admin_session=${adminToken}` });
  const callTool = (name: string, args: Record<string, unknown>) =>
    request(app).post("/api/mcp/tools/call").set(admin()).send({ name, arguments: args });

  beforeAll(async () => {
    process.env.HUB_KEYS_JSON = TEST_KEYS;
    process.env.HUB_ACTIVE_KEY_ID = "k1";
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
    const [owners] = await pool.query<RowDataPacket[]>(
      `SELECT id, email FROM admins WHERE status='active' AND role='platform_owner' ORDER BY id LIMIT 1`,
    );
    if (!owners[0]) throw new Error("Need an active platform_owner for hub tests");
    const jti = crypto.randomUUID();
    adminToken = jwt.sign({ actor: "admin", id: Number(owners[0].id), email: String(owners[0].email), jti }, process.env.JWT_SECRET!, {
      expiresIn: "1h",
    });
    await pool.execute(
      `INSERT INTO admin_sessions (admin_id, token_hash, remember_device, ip_address, user_agent, expires_at)
       VALUES (?,?,0,?,?,DATE_ADD(NOW(), INTERVAL 1 HOUR))`,
      [Number(owners[0].id), crypto.createHash("sha256").update(jti).digest("hex"), "127.0.0.1", "vitest"],
    );
    // Clear any leftover live jobs from earlier runs so claims are deterministic.
    await pool.execute(`UPDATE hub_jobs SET status='cancelled' WHERE status IN ('queued','claimed') AND external_ref LIKE 'vitest:%'`);

    const c = await request(app).post("/api/admin/hub/consumers").set(admin()).send({ slug, name: "Vitest app", allowedProviders: ["autocheck"], retentionDays: 30 });
    expect(c.status).toBe(201);
    expect(c.body.webhookSecret).toMatch(/^whsec_/);
    consumerId = c.body.consumer.id;
    const k = await request(app).post(`/api/admin/hub/consumers/${consumerId}/keys`).set(admin()).send({ label: "vitest" });
    expect(k.status).toBe(201);
    liveKey = k.body.key;
    const ro = await request(app).post(`/api/admin/hub/consumers/${consumerId}/keys`).set(admin()).send({ scopes: ["reports:read"] });
    readOnlyKey = ro.body.key;
    const c2 = await request(app).post("/api/admin/hub/consumers").set(admin()).send({ slug: `${slug}-b`, name: "Vitest other", allowedProviders: [] });
    otherConsumerId = c2.body.consumer.id;
    const k2 = await request(app).post(`/api/admin/hub/consumers/${otherConsumerId}/keys`).set(admin()).send({});
    otherKey = k2.body.key;
  });

  afterAll(async () => {
    if (pool) {
      await pool.execute(
        `DELETE j FROM hub_jobs j JOIN hub_consumers c ON c.id=j.consumer_id WHERE c.slug IN (?,?)`,
        [slug, `${slug}-b`],
      );
      await pool.execute(
        `DELETE r FROM hub_reports r JOIN hub_report_access a ON a.report_id=r.id JOIN hub_consumers c ON c.id=a.consumer_id WHERE c.slug IN (?,?)`,
        [slug, `${slug}-b`],
      );
      await pool.execute(`DELETE FROM hub_consumers WHERE slug IN (?,?)`, [slug, `${slug}-b`]);
      await pool.execute(`DELETE FROM hub_agents WHERE agent_id = ?`, [agentId]);
      await pool.end();
    }
  });

  const newJob = (key: string, body: Record<string, unknown>, idem: string = crypto.randomUUID()) =>
    request(app).post("/api/hub/v1/report-jobs").set("Authorization", `Bearer ${key}`).set("Idempotency-Key", idem).send(body);

  it("validates job requests", async () => {
    expect((await newJob(liveKey, { provider: "autocheck", vin: "INVALIDVIN123XXXX" })).status).toBe(422);
    expect((await newJob(liveKey, { provider: "carfax", vin: RAV4_VIN })).status).toBe(403);
    expect((await newJob(otherKey, { provider: "autocheck", vin: RAV4_VIN })).status).toBe(403);
    expect((await newJob(readOnlyKey, { provider: "autocheck", vin: RAV4_VIN })).status).toBe(403);
    const noIdem = await request(app).post("/api/hub/v1/report-jobs").set("Authorization", `Bearer ${liveKey}`).send({ provider: "autocheck", vin: RAV4_VIN });
    expect(noIdem.status).toBe(400);
    expect(noIdem.body.code).toBe("idempotency_key_required");
  });

  it("is idempotent and detects key reuse with a different body", async () => {
    const idem = `vitest-${crypto.randomUUID()}`;
    const a = await newJob(liveKey, { provider: "autocheck", vin: RAV4_VIN, externalRef: "vitest:idem" }, idem);
    expect(a.status).toBe(202);
    const b = await newJob(liveKey, { provider: "autocheck", vin: RAV4_VIN, externalRef: "vitest:idem" }, idem);
    expect(b.status).toBe(202);
    expect(b.body.jobId).toBe(a.body.jobId);
    expect(b.headers["idempotent-replayed"]).toBe("true");
    const c = await newJob(liveKey, { provider: "autocheck", vin: RAV4_VIN, externalRef: "vitest:other" }, idem);
    expect(c.status).toBe(409);
    const del = await request(app).delete(`/api/hub/v1/report-jobs/${a.body.jobId}`).set("Authorization", `Bearer ${liveKey}`);
    expect(del.status).toBe(200);
    expect((await request(app).delete(`/api/hub/v1/report-jobs/${a.body.jobId}`).set("Authorization", `Bearer ${liveKey}`)).status).toBe(409);
  });

  it("runs the agent flow: checkin → concurrent claim → schema error → complete → read", async () => {
    const created = await newJob(liveKey, { provider: "autocheck", vin: RAV4_VIN, externalRef: "vitest:flow", currentOdometer: 196000, priority: 1 });
    expect(created.status).toBe(202);
    const jobId = created.body.jobId;

    const checkin = await callTool("hub_agent_checkin", { agentId, sessions: { autocheck: "ok" } });
    expect(checkin.body.ok).toBe(true);
    expect(checkin.body.result.queue.autocheck).toBeGreaterThanOrEqual(1);

    // Ten concurrent claims → exactly one gets our job.
    const claims = await Promise.all(Array.from({ length: 10 }, () => callTool("hub_jobs_claim", { agentId, provider: "autocheck" })));
    const winners = claims.filter((r) => r.body.ok && r.body.result.jobId === jobId);
    expect(winners).toHaveLength(1);
    const lease = winners[0].body.result.leaseToken as string;
    expect(winners[0].body.result.subject.vin).toBe(RAV4_VIN);
    expect(winners[0].body.result.schema).toBeTruthy();
    // Release any other test jobs a parallel claim may have grabbed.
    for (const r of claims) {
      if (r.body.ok && r.body.result.jobId && r.body.result.jobId !== jobId) {
        await callTool("hub_jobs_release", { jobId: r.body.result.jobId, leaseToken: r.body.result.leaseToken });
      }
    }

    const wrongLease = await callTool("hub_jobs_complete", { jobId, leaseToken: "nope", data: RAV4_DATA });
    expect(wrongLease.body.ok).toBe(false);

    const bad = await callTool("hub_jobs_complete", { jobId, leaseToken: lease, data: { ...RAV4_DATA, inspections: [{ date: "99/99/2026", result: "Passed" }] } });
    expect(bad.body.ok).toBe(false);
    expect(bad.body.error).toMatch(/schema_invalid/);

    const hb = await callTool("hub_jobs_heartbeat", { jobId, leaseToken: lease });
    expect(hb.body.ok).toBe(true);

    const done = await callTool("hub_jobs_complete", { jobId, leaseToken: lease, data: RAV4_DATA });
    expect(done.body.ok).toBe(true);
    const reportId = done.body.result.reportId as string;
    expect(done.body.result.signals.failThenPass[0]).toMatchObject({ days: 5, miles: 96 });
    expect(done.body.result.signals.milesSinceLastTest).toBe(1174);

    const again = await callTool("hub_jobs_complete", { jobId, leaseToken: lease, data: RAV4_DATA });
    expect(again.body.ok).toBe(false);

    const job = await request(app).get(`/api/hub/v1/report-jobs/${jobId}`).set("Authorization", `Bearer ${liveKey}`);
    expect(job.body).toMatchObject({ status: "completed", reportId });

    const rep = await request(app).get(`/api/hub/v1/reports/${reportId}`).set("Authorization", `Bearer ${readOnlyKey}`);
    expect(rep.status).toBe(200);
    expect(rep.body.data.inspections[0]).toEqual({ date: "2026-10-07", odometer: 194826, result: "pass" });
    expect(rep.body.signals.recentFail).toBe(true);

    // Stored encrypted: the VIN never appears in the raw column.
    const [raw] = await pool.query<RowDataPacket[]>(`SELECT data_enc FROM hub_reports WHERE public_id = ?`, [reportId]);
    expect(Buffer.from(raw[0].data_enc).toString("latin1")).not.toContain(RAV4_VIN);

    // An app without autocheck cannot see the report, even though AutoCheck is shareable.
    expect((await request(app).get(`/api/hub/v1/reports/${reportId}`).set("Authorization", `Bearer ${otherKey}`)).status).toBe(404);

    const lookup = await request(app).get(`/api/hub/v1/reports?provider=autocheck&vin=${RAV4_VIN}`).set("Authorization", `Bearer ${liveKey}`);
    expect(lookup.body.data.some((r: { reportId: string }) => r.reportId === reportId)).toBe(true);
    expect(lookup.body.data[0].data).toBeUndefined();

    const [audit] = await pool.query<RowDataPacket[]>(
      `SELECT request_json FROM mcp_audit_logs WHERE tool_name='hub_jobs_complete' ORDER BY id DESC LIMIT 1`,
    );
    expect(JSON.stringify(audit[0].request_json)).not.toContain("194,826");
    expect(JSON.stringify(audit[0].request_json)).not.toContain(lease);
  });

  it("fails the job on a VIN mismatch (identity gate)", async () => {
    const created = await newJob(liveKey, { provider: "autocheck", vin: RAV4_VIN, externalRef: "vitest:mismatch", priority: 1 });
    const claim = await callTool("hub_jobs_claim", { agentId, provider: "autocheck" });
    expect(claim.body.result.jobId).toBe(created.body.jobId);
    const res = await callTool("hub_jobs_complete", {
      jobId: created.body.jobId,
      leaseToken: claim.body.result.leaseToken,
      data: { ...RAV4_DATA, vin: "1M8GDM9AXKP042788" },
    });
    expect(res.body.ok).toBe(false);
    expect(res.body.error).toMatch(/identity_mismatch/);
    const job = await request(app).get(`/api/hub/v1/report-jobs/${created.body.jobId}`).set("Authorization", `Bearer ${liveKey}`);
    expect(job.body).toMatchObject({ status: "failed", errorCode: "identity_mismatch" });
  });

  it("does not auto-retry session errors and marks the session", async () => {
    const created = await newJob(liveKey, { provider: "autocheck", vin: RAV4_VIN, externalRef: "vitest:login", priority: 1 });
    const claim = await callTool("hub_jobs_claim", { agentId, provider: "autocheck" });
    const res = await callTool("hub_jobs_fail", {
      jobId: created.body.jobId,
      leaseToken: claim.body.result.leaseToken,
      code: "login_required",
      message: "AutoCheck asked to sign in",
    });
    expect(res.body.result.status).toBe("failed");
    const status = await request(app).get("/api/hub/v1/status").set("Authorization", `Bearer ${liveKey}`);
    expect(status.body.providers.autocheck.session).toBe("login_required");
  });

  it("re-queues retryable failures, release does not burn an attempt, and admin manual entry works", async () => {
    const created = await newJob(liveKey, { provider: "autocheck", vin: RAV4_VIN, externalRef: "vitest:retry", priority: 1 });
    const c1 = await callTool("hub_jobs_claim", { agentId, provider: "autocheck" });
    const f = await callTool("hub_jobs_fail", { jobId: created.body.jobId, leaseToken: c1.body.result.leaseToken, code: "provider_timeout", message: "slow" });
    expect(f.body.result.status).toBe("queued");
    const c2 = await callTool("hub_jobs_claim", { agentId, provider: "autocheck" });
    expect(c2.body.result.attempt).toBe(2);
    await callTool("hub_jobs_release", { jobId: created.body.jobId, leaseToken: c2.body.result.leaseToken, reason: "test" });
    const c3 = await callTool("hub_jobs_claim", { agentId, provider: "autocheck" });
    expect(c3.body.result.attempt).toBe(2);
    await callTool("hub_jobs_release", { jobId: created.body.jobId, leaseToken: c3.body.result.leaseToken });

    const manual = await request(app).post(`/api/admin/hub/jobs/${created.body.jobId}/manual-complete`).set(admin()).send({ data: RAV4_DATA });
    expect(manual.status).toBe(200);
    const rep = await request(app).get(`/api/hub/v1/reports/${manual.body.reportId}`).set("Authorization", `Bearer ${liveKey}`);
    expect(rep.body.source).toBe("manual_entry");
  });

  it("keeps test-environment jobs out of the live agent queue", async () => {
    const tk = await request(app).post(`/api/admin/hub/consumers/${consumerId}/keys`).set(admin()).send({ environment: "test" });
    const created = await newJob(tk.body.key, { provider: "autocheck", vin: RAV4_VIN, externalRef: "vitest:test-env", priority: 1 });
    expect(created.body.environment).toBe("test");
    const claim = await callTool("hub_jobs_claim", { agentId, provider: "autocheck" });
    expect(claim.body.result.jobId).not.toBe(created.body.jobId);
    if (claim.body.result.leaseToken) {
      await callTool("hub_jobs_release", { jobId: claim.body.result.jobId, leaseToken: claim.body.result.leaseToken });
    }
  });

  it("revoked keys stop working immediately", async () => {
    const k = await request(app).post(`/api/admin/hub/consumers/${consumerId}/keys`).set(admin()).send({});
    expect((await request(app).get("/api/hub/v1/status").set("Authorization", `Bearer ${k.body.key}`)).status).toBe(200);
    expect((await request(app).delete(`/api/admin/hub/keys/${k.body.id}`).set(admin())).status).toBe(200);
    expect((await request(app).get("/api/hub/v1/status").set("Authorization", `Bearer ${k.body.key}`)).status).toBe(401);
  });
});
