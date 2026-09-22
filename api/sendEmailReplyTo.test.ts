import { describe, expect, it } from "vitest";
import { formatAdminReplyTo } from "./index";

describe("formatAdminReplyTo", () => {
  it("formats Name <email> for the connected admin", () => {
    expect(
      formatAdminReplyTo({
        email: "alex@go-mez.com",
        firstName: "Alex",
        lastName: "Gomez",
      }),
    ).toBe("Alex Gomez <alex@go-mez.com>");
  });

  it("falls back to bare email when name missing", () => {
    expect(formatAdminReplyTo({ email: "ops@example.com" })).toBe(
      "ops@example.com",
    );
  });

  it("returns empty when email missing", () => {
    expect(
      formatAdminReplyTo({ email: "", firstName: "Alex", lastName: "Gomez" }),
    ).toBe("");
  });

  it("strips angle brackets and newlines from display name", () => {
    expect(
      formatAdminReplyTo({
        email: "ops@example.com",
        firstName: "A<b>",
        lastName: "C\r\nD",
      }),
    ).toBe("Ab CD <ops@example.com>");
  });
});
