import { describe, expect, it } from "vitest";
import request from "supertest";
import { createServer } from "./index";

describe("Social API (integration, no DB)", () => {
  const app = createServer();

  it.each([
    ["get", "/api/admin/social/status"],
    ["get", "/api/admin/social/workspaces"],
    ["post", "/api/admin/social/workspaces"],
    ["get", "/api/admin/social/workspaces/x/accounts"],
    ["get", "/api/admin/social/workspaces/x/meta/connect-url"],
    ["post", "/api/admin/social/workspaces/x/media/token"],
    ["post", "/api/admin/social/workspaces/x/posts"],
    ["get", "/api/social/meta/callback"],
  ] as const)("%s %s requires an admin session", async (method, path) => {
    const res = await request(app)[method](path);
    expect(res.status).toBe(401);
  });

  it("cron rejects calls without the cron secret", async () => {
    const prev = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "test-cron-secret";
    try {
      const res = await request(app).get("/api/cron/social-publish");
      expect(res.status).toBe(401);
    } finally {
      if (prev === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = prev;
    }
  });
});
