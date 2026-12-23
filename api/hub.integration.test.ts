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
  vehicle: { year: 2011, make: "TOYOTA", model: "RAV4", description: "SUV 4D (2.5L I4 SEFI Gasoline)", vehicleUse: "Rental" },
  score: { value: 63, rangeLow: 61, rangeHigh: 79 },
  glance: { titleBrand: "Clean", accidentDamage: "No Accidents or Damage Reported", additionalHistory: "Lien Reported" },
  damage: { structuralDamage: "No", airbagDeployed: "No" },
  events: [{ date: "10/14/2010", location: "SOUTH SAN FRANCISCO, CA", odometer: null, source: "Motor Vehicle Dept.", details: "Title(Lien Reported)" }],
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
      await pool.execute(`DELETE FROM hub_agent_tokens WHERE agent_id = ?`, [agentId]);
      await pool.end();
    }
  });

  let odo = 900_000 + Math.floor(Math.random() * 90_000);
  /** Each test job gets its own odometer so it never merges with real queued jobs of the same VIN. */
  const newJob = (key: string, body: Record<string, unknown>, idem: string = crypto.randomUUID()) =>
    request(app)
      .post("/api/hub/v1/report-jobs")
      .set("Authorization", `Bearer ${key}`)
      .set("Idempotency-Key", idem)
      .send({ currentOdometer: odo++, ...body });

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
    const body = { provider: "autocheck", vin: RAV4_VIN, externalRef: "vitest:idem", currentOdometer: 777_000 };
    const a = await newJob(liveKey, body, idem);
    expect(a.status).toBe(202);
    const b = await newJob(liveKey, body, idem);
    expect(b.status).toBe(202);
    expect(b.body.jobId).toBe(a.body.jobId);
    expect(b.headers["idempotent-replayed"]).toBe("true");
    const c = await newJob(liveKey, { ...body, externalRef: "vitest:other" }, idem);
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
    expect(rep.body.schemaVersion).toBe("autocheck.vehicle_history.v1");
    expect(rep.body.data.events).toHaveLength(1);
    expect(rep.body.flags).toMatchObject({ score: 63, titleBrandClean: true, lienReported: true, rentalUse: true, accidentReported: false });
    expect(rep.body.summary.flags).toEqual(rep.body.flags);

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

  it("parks the job on a session error (no attempt used), pauses the provider, resumes after an ok check-in", async () => {
    const created = await newJob(liveKey, { provider: "autocheck", vin: RAV4_VIN, externalRef: "vitest:login", priority: 1 });
    const claim = await callTool("hub_jobs_claim", { agentId, provider: "autocheck" });
    expect(claim.body.result.jobId).toBe(created.body.jobId);
    const res = await callTool("hub_jobs_fail", {
      jobId: created.body.jobId,
      leaseToken: claim.body.result.leaseToken,
      code: "login_required",
      message: "AutoCheck asked to sign in",
    });
    expect(res.body.result.status).toBe("queued");
    const job = await request(app).get(`/api/hub/v1/report-jobs/${created.body.jobId}`).set("Authorization", `Bearer ${liveKey}`);
    expect(job.body).toMatchObject({ status: "queued", attempts: 0, errorCode: "login_required" });
    const status = await request(app).get("/api/hub/v1/status").set("Authorization", `Bearer ${liveKey}`);
    expect(status.body.providers.autocheck.session).toBe("login_required");
    // Paused: nothing can be claimed for AutoCheck until the Mac reports it is logged in.
    const paused = await callTool("hub_jobs_claim", { agentId, provider: "autocheck" });
    expect(paused.body.result.empty).toBe(true);
    expect(paused.body.result.paused).toContain("autocheck");
    // The list explains that the pause is from the last check-in and how it clears.
    const listed = await callTool("hub_jobs_list", { provider: "autocheck" });
    expect(listed.body.result.paused).toContain("autocheck");
    expect(listed.body.result.pausedNote).toMatch(/hub_agent_checkin/);
    // A check-in that could not verify ("unknown") keeps the observed logout.
    const unk = await callTool("hub_agent_checkin", { agentId, sessions: { autocheck: "unknown" } });
    expect(unk.body.result.sessions.autocheck).toBe("login_required");

    await callTool("hub_agent_checkin", { agentId, sessions: { autocheck: "ok" } });
    const resumed = await callTool("hub_jobs_claim", { agentId, provider: "autocheck" });
    expect(resumed.body.result.jobId).toBe(created.body.jobId);
    expect(resumed.body.result.attempt).toBe(1);
    await callTool("hub_jobs_release", { jobId: created.body.jobId, leaseToken: resumed.body.result.leaseToken });
    await request(app).delete(`/api/hub/v1/report-jobs/${created.body.jobId}`).set("Authorization", `Bearer ${liveKey}`);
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

  it("pulls test-environment jobs too, after live jobs of the same priority", async () => {
    const tk = await request(app).post(`/api/admin/hub/consumers/${consumerId}/keys`).set(admin()).send({ environment: "test" });
    const testJob = await newJob(tk.body.key, { provider: "autocheck", vin: RAV4_VIN, externalRef: "vitest:test-env", priority: 1 });
    const liveJob = await newJob(liveKey, { provider: "autocheck", vin: RAV4_VIN, externalRef: "vitest:live-first", priority: 1 });
    expect(testJob.body.environment).toBe("test");
    const first = await callTool("hub_jobs_claim", { agentId, provider: "autocheck" });
    expect(first.body.result.jobId).toBe(liveJob.body.jobId);
    const second = await callTool("hub_jobs_claim", { agentId, provider: "autocheck" });
    expect(second.body.result.jobId).toBe(testJob.body.jobId);
    for (const c of [first, second]) {
      await callTool("hub_jobs_release", { jobId: c.body.result.jobId, leaseToken: c.body.result.leaseToken });
    }
    await request(app).delete(`/api/hub/v1/report-jobs/${testJob.body.jobId}`).set("Authorization", `Bearer ${tk.body.key}`);
    await request(app).delete(`/api/hub/v1/report-jobs/${liveJob.body.jobId}`).set("Authorization", `Bearer ${liveKey}`);
  });

  it("merges a second request for the same VIN into the in-flight pull and settles both", async () => {
    const params = { provider: "autocheck", vin: RAV4_VIN, priority: 1, currentOdometer: 777_001 };
    const leader = await newJob(liveKey, { ...params, externalRef: "vitest:leader" });
    const follower = await newJob(liveKey, { ...params, externalRef: "vitest:follower" });
    expect(leader.body.merged).toBe(false);
    expect(follower.status).toBe(202);
    expect(follower.body.merged).toBe(true);
    expect(follower.body.queuePosition).toBe(leader.body.queuePosition);
    expect(follower.body.etaSeconds).toBeGreaterThan(0);

    const claim = await callTool("hub_jobs_claim", { agentId, provider: "autocheck" });
    expect(claim.body.result.jobId).toBe(leader.body.jobId); // followers are never claimed
    const done = await callTool("hub_jobs_complete", { jobId: leader.body.jobId, leaseToken: claim.body.result.leaseToken, data: RAV4_DATA });
    expect(done.body.ok).toBe(true);
    const f = await request(app).get(`/api/hub/v1/report-jobs/${follower.body.jobId}`).set("Authorization", `Bearer ${liveKey}`);
    expect(f.body).toMatchObject({ status: "completed", reportId: done.body.result.reportId, merged: true });
    const rep = await request(app).get(`/api/hub/v1/reports/${done.body.result.reportId}`).set("Authorization", `Bearer ${liveKey}`);
    expect(rep.status).toBe(200);
  });

  it("promotes a follower when the leader is cancelled", async () => {
    const params = { provider: "autocheck", vin: RAV4_VIN, priority: 1, currentOdometer: 777_002 };
    const leader = await newJob(liveKey, { ...params, externalRef: "vitest:leader2" });
    const follower = await newJob(liveKey, { ...params, externalRef: "vitest:follower2" });
    expect(follower.body.merged).toBe(true);
    await request(app).delete(`/api/hub/v1/report-jobs/${leader.body.jobId}`).set("Authorization", `Bearer ${liveKey}`);
    const claim = await callTool("hub_jobs_claim", { agentId, provider: "autocheck" });
    expect(claim.body.result.jobId).toBe(follower.body.jobId);
    await callTool("hub_jobs_release", { jobId: follower.body.jobId, leaseToken: claim.body.result.leaseToken });
    await request(app).delete(`/api/hub/v1/report-jobs/${follower.body.jobId}`).set("Authorization", `Bearer ${liveKey}`);
  });

  it("answers from a recent stored report with maxAgeHours", async () => {
    const reused = await newJob(liveKey, { provider: "autocheck", vin: RAV4_VIN, externalRef: "vitest:reuse", maxAgeHours: 1 });
    expect(reused.status).toBe(200);
    expect(reused.body).toMatchObject({ status: "completed", reused: true, queuePosition: null });
    expect(reused.body.reportId).toBeTruthy();
    const rep = await request(app).get(`/api/hub/v1/reports/${reused.body.reportId}`).set("Authorization", `Bearer ${liveKey}`);
    expect(rep.status).toBe(200);
  });

  it("wait mode holds the request and reports queue position + ETA", async () => {
    const created = await newJob(liveKey, { provider: "autocheck", vin: RAV4_VIN, externalRef: "vitest:wait", priority: 1 });
    expect(created.body.queuePosition).toBeGreaterThanOrEqual(1);
    const t0 = Date.now();
    const res = await request(app).get(`/api/hub/v1/report-jobs/${created.body.jobId}?wait=2`).set("Authorization", `Bearer ${liveKey}`);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(1800);
    expect(res.body.status).toBe("queued");
    expect(res.body.etaSeconds).toBeGreaterThan(0);
    await request(app).delete(`/api/hub/v1/report-jobs/${created.body.jobId}`).set("Authorization", `Bearer ${liveKey}`);
  });

  it("watcher token: poll says run when jobs wait, is a heartbeat, and cannot act as admin or MCP", async () => {
    const issued = await request(app).post(`/api/admin/hub/agents/${agentId}/watcher-token`).set(admin());
    expect(issued.status).toBe(201);
    const token = issued.body.token as string;
    expect(token).toMatch(/^gmza_[0-9A-Za-z]{40}$/);
    const created = await newJob(liveKey, { provider: "autocheck", vin: RAV4_VIN, externalRef: "vitest:poll", priority: 1 });
    const poll = await request(app).get("/api/hub/v1/agent/poll").set("Authorization", `Bearer ${token}`).set("X-Watcher-Version", "test");
    expect(poll.status).toBe(200);
    expect(poll.body).toMatchObject({ agentId, run: true, reason: "jobs_waiting" });
    expect(poll.body.pending.autocheck).toBeGreaterThanOrEqual(1);
    // The watcher reports the sign-in state it saw; it is stored on the agent only when it changes.
    const sess = (v: string) =>
      request(app).get("/api/hub/v1/agent/poll").set("Authorization", `Bearer ${token}`).set("X-Watcher-Version", "test").set("X-Watcher-Sessions", `autocheck=${v}`);
    expect((await sess("login_required")).status).toBe(200);
    let ov = await request(app).get("/api/admin/hub/overview").set(admin());
    expect(ov.body.agents.find((a: { agentId: string }) => a.agentId === agentId).sessions.autocheck).toBe("login_required");
    expect((await sess("ok")).status).toBe(200);
    ov = await request(app).get("/api/admin/hub/overview").set(admin());
    expect(ov.body.agents.find((a: { agentId: string }) => a.agentId === agentId).sessions.autocheck).toBe("ok");
    // MyFreeScoreNow is status-only: stored and shown, but it never pauses the queue.
    const both = await sess("ok,mfsn=login_required");
    expect(both.body.paused).toEqual({ autocheck: false });
    ov = await request(app).get("/api/admin/hub/overview").set(admin());
    expect(ov.body.agents.find((a: { agentId: string }) => a.agentId === agentId).sessions).toMatchObject({ autocheck: "ok", mfsn: "login_required" });
    expect((await request(app).get("/api/hub/v1/agent/poll").set("Authorization", `Bearer gmza_${"B".repeat(40)}`)).status).toBe(401);
    expect((await request(app).get("/api/admin/hub/overview").set("Authorization", `Bearer ${token}`)).status).toBe(401);
    expect((await request(app).get("/api/hub/v1/status").set("Authorization", `Bearer ${token}`)).status).toBe(401);
    const overview = await request(app).get("/api/admin/hub/overview").set(admin());
    const me = overview.body.agents.find((a: { agentId: string }) => a.agentId === agentId);
    expect(me.watcherSeenAt).toBeTruthy();
    expect(me.watcherVersion).toBe("test");
    expect(Array.isArray(overview.body.alerts)).toBe(true);
    expect(overview.body.queue.queued).toBeGreaterThanOrEqual(1);
    // Rotating revokes the old token.
    await request(app).post(`/api/admin/hub/agents/${agentId}/watcher-token`).set(admin());
    expect((await request(app).get("/api/hub/v1/agent/poll").set("Authorization", `Bearer ${token}`)).status).toBe(401);
    await request(app).delete(`/api/hub/v1/report-jobs/${created.body.jobId}`).set("Authorization", `Bearer ${liveKey}`);
  });

  it("revoked keys stop working immediately", async () => {
    const k = await request(app).post(`/api/admin/hub/consumers/${consumerId}/keys`).set(admin()).send({});
    expect((await request(app).get("/api/hub/v1/status").set("Authorization", `Bearer ${k.body.key}`)).status).toBe(200);
    expect((await request(app).delete(`/api/admin/hub/keys/${k.body.id}`).set(admin())).status).toBe(200);
    expect((await request(app).get("/api/hub/v1/status").set("Authorization", `Bearer ${k.body.key}`)).status).toBe(401);
  });
});
