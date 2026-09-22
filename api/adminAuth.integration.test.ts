import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createServer } from "./index";

/**
 * Auth smoke tests — skip DB-backed cases when credentials missing.
 */
const hasDb =
  !!process.env.DB_HOST &&
  !!process.env.DB_USER &&
  !!process.env.DB_PASSWORD &&
  !!process.env.DB_NAME &&
  !!process.env.JWT_SECRET;

describe("admin auth API", () => {
  let app: ReturnType<typeof createServer>;

  beforeAll(() => {
    process.env.VITEST = "true";
    app = createServer();
  });

  it("rejects verify without fields", async () => {
    const res = await request(app)
      .post("/api/auth/admin/verify-otp")
      .send({});
    expect(res.status).toBe(400);
  });

  it("request-otp accepts unknown email without leaking", async () => {
    if (!hasDb) return;
    const res = await request(app)
      .post("/api/auth/admin/request-otp")
      .send({ email: "nobody-not-on-team@example.com" });
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it("me requires auth", async () => {
    const res = await request(app).get("/api/auth/admin/me");
    expect(res.status).toBe(401);
  });

  it("team requires auth", async () => {
    const res = await request(app).get("/api/admin/team");
    expect(res.status).toBe(401);
  });
});
