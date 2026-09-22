import { describe, expect, it } from "vitest";
import request from "supertest";
import { createServer } from "./index";

describe("API health (integration)", () => {
  const app = createServer();

  it("GET /api/health returns ok", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(typeof res.body.timestamp).toBe("string");
  });

  it("GET /api/ping returns pong", async () => {
    const res = await request(app).get("/api/ping");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: "pong" });
  });

  it("GET /api/demo returns message", async () => {
    const res = await request(app).get("/api/demo");
    expect(res.status).toBe(200);
    expect(res.body.message).toContain("Gomez Framework");
  });
});
