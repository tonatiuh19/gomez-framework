import { describe, expect, it } from "vitest";
import crypto from "crypto";
import {
  formatAdminReplyTo,
  mcpRedirectUriAllowed,
  mcpRedirectUriOkForRegistration,
  sanitizeEmailCtaUrl,
  verifyPkceS256,
} from "./index";

describe("MCP OAuth helpers", () => {
  it("verifies PKCE S256", () => {
    const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    const challenge = crypto
      .createHash("sha256")
      .update(verifier, "utf8")
      .digest("base64url");
    expect(verifyPkceS256(verifier, challenge)).toBe(true);
    expect(verifyPkceS256("wrong", challenge)).toBe(false);
  });

  it("allows known Claude/Cursor redirects and rejects arbitrary https", () => {
    expect(
      mcpRedirectUriOkForRegistration("https://claude.ai/api/mcp/auth_callback"),
    ).toBe(true);
    expect(
      mcpRedirectUriOkForRegistration("https://evil.example/steal"),
    ).toBe(false);
    expect(
      mcpRedirectUriAllowed("https://claude.ai/api/mcp/auth_callback", []),
    ).toBe(true);
    expect(mcpRedirectUriAllowed("https://evil.example/x", [])).toBe(false);
  });

  it("allows loopback path matches ignoring port", () => {
    expect(
      mcpRedirectUriAllowed("http://127.0.0.1:54321/callback", [
        "http://127.0.0.1/callback",
      ]),
    ).toBe(true);
  });
});

describe("email safety helpers", () => {
  it("strips angle brackets from Reply-To display names", () => {
    expect(
      formatAdminReplyTo({
        email: "a@b.com",
        firstName: "Al<script>",
        lastName: "Gomez",
      }),
    ).toBe("Alscript Gomez <a@b.com>");
  });

  it("rejects non-http CTA urls", () => {
    expect(sanitizeEmailCtaUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeEmailCtaUrl("https://go-mez.com/admin")).toMatch(
      /^https:\/\//,
    );
  });
});
