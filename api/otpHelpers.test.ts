import { describe, expect, it } from "vitest";
import crypto from "crypto";

/**
 * Mirrors api/index.ts OTP helpers (kept local so unit tests stay free of DB).
 */
function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function toMysqlUtcDatetime(d: Date): string {
  return d.toISOString().slice(0, 19).replace("T", " ");
}

function normalizeOtpCode(raw: string): string {
  return String(raw || "").replace(/\D/g, "").slice(0, 6);
}

describe("admin OTP helpers", () => {
  it("normalizes pasted codes with spaces and letters", () => {
    expect(normalizeOtpCode("181 195")).toBe("181195");
    expect(normalizeOtpCode("code: 18-11-95")).toBe("181195");
    expect(normalizeOtpCode("12")).toBe("12");
  });

  it("stores expiry as MySQL UTC datetime string", () => {
    const d = new Date("2026-09-22T00:05:00.000Z");
    expect(toMysqlUtcDatetime(d)).toBe("2026-09-22 00:05:00");
  });

  it("hashes codes consistently for verify lookups", () => {
    expect(sha256("181195")).toBe(sha256(normalizeOtpCode("181-195")));
  });
});
