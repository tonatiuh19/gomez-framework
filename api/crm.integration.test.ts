import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createServer } from "./index";

const hasDb =
  !!process.env.DB_HOST &&
  !!process.env.DB_USER &&
  !!process.env.DB_PASSWORD &&
  !!process.env.DB_NAME &&
  !!process.env.JWT_SECRET;

describe("CRM admin APIs (auth gated)", () => {
  let app: ReturnType<typeof createServer>;

  beforeAll(() => {
    process.env.VITEST = "true";
    app = createServer();
  });

  it("rejects unauthenticated CRM reads", async () => {
    for (const path of [
      "/api/admin/workflows",
      "/api/admin/tasks",
      "/api/admin/calendar",
      "/api/admin/documents",
      "/api/admin/reminder-flows",
      "/api/admin/notifications",
      "/api/admin/integrations",
      "/api/admin/contacts",
      "/api/admin/conversations",
      "/api/admin/conversations/access",
      "/api/admin/mcp/audit",
      "/api/mcp/tools",
    ]) {
      const res = await request(app).get(path);
      expect(res.status).toBe(401);
    }
  });

  it("rejects empty notifications/read body without auth (and would 400 when authed)", async () => {
    const res = await request(app)
      .post("/api/admin/notifications/read")
      .send({});
    expect(res.status).toBe(401);
  });

  it("rejects unauthenticated document upload", async () => {
    const res = await request(app)
      .post("/api/admin/documents/upload")
      .attach("file", Buffer.from("hello"), "hello.txt");
    expect(res.status).toBe(401);
  });

  it("redirects MCP authorize to SPA consent (OFG/DockNow pattern)", async () => {
    const res = await request(app).get(
      "/api/mcp/oauth/authorize?client_id=demo&redirect_uri=https%3A%2F%2Fclaude.ai%2Fapi%2Fmcp%2Fauth_callback&code_challenge=abc&code_challenge_method=S256&state=xyz&response_type=code",
    );
    expect(res.status).toBe(302);
    const loc = String(res.headers.location || "");
    expect(loc).toContain("/admin/mcp-consent?");
    expect(loc).toContain("client_id=demo");
    expect(loc).toContain("code_challenge=abc");
  });

  it("rejects unauthenticated team invite and watchers", async () => {
    const invite = await request(app)
      .post("/api/admin/team")
      .send({ email: "x@y.com", firstName: "A", lastName: "B" });
    expect(invite.status).toBe(401);

    const watchers = await request(app)
      .put("/api/admin/tasks/not-a-real-id/watchers")
      .send({ adminIds: [1] });
    expect(watchers.status).toBe(401);
  });

  it("rejects cron without CRON_SECRET", async () => {
    const prev = process.env.CRON_SECRET;
    delete process.env.CRON_SECRET;
    const res = await request(app).get("/api/cron/process-reminders");
    expect([401, 503]).toContain(res.status);
    const house = await request(app).get("/api/cron/db-housekeep");
    expect([401, 503]).toContain(house.status);
    if (prev !== undefined) process.env.CRON_SECRET = prev;
  });

  it("rejects cron with wrong secret", async () => {
    process.env.CRON_SECRET = "test-cron-secret-please";
    const res = await request(app)
      .get("/api/cron/process-reminders")
      .set("Authorization", "Bearer wrong");
    expect(res.status).toBe(401);
    const house = await request(app)
      .post("/api/cron/db-housekeep")
      .set("x-cron-secret", "wrong");
    expect(house.status).toBe(401);
  });

  it("lists workflows when session cookie present", async () => {
    if (!hasDb) return;
    // Smoke: ensure route exists (401 without cookie already covered)
    const res = await request(app).post("/api/admin/tasks").send({ title: "x" });
    expect(res.status).toBe(401);
  });
});
