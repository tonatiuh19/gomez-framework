import { describe, expect, it } from "vitest";
import crypto from "crypto";
import {
  formatAdminReplyTo,
  mcpOauthReturnPathAllowed,
  mcpRedirectUriAllowed,
  mcpRedirectUriOkForRegistration,
  mcpToolsListForClaude,
  parseBearerAuthorization,
  sanitizeEmailCtaUrl,
  sanitizeMcpJsonRpcForClaude,
  verifyPkceS256,
} from "./index";

describe("MCP OAuth helpers", () => {
  it("parses Bearer tokens case-insensitively", () => {
    expect(parseBearerAuthorization("Bearer abc.def")).toBe("abc.def");
    expect(parseBearerAuthorization("bearer abc.def")).toBe("abc.def");
    expect(parseBearerAuthorization("BEARER abc.def")).toBe("abc.def");
    expect(parseBearerAuthorization("Bearer  abc.def  ")).toBe("abc.def");
    expect(parseBearerAuthorization("Basic abc")).toBeNull();
    expect(parseBearerAuthorization("Bearer")).toBeNull();
    expect(parseBearerAuthorization(undefined)).toBeNull();
  });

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
      mcpRedirectUriOkForRegistration("https://claude.ai/api/mcp/auth_callback/v2"),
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

  it("only allows MCP authorize return paths after login", () => {
    expect(
      mcpOauthReturnPathAllowed(
        "/api/mcp/oauth/authorize?client_id=abc&state=1",
      ),
    ).toBe(true);
    expect(mcpOauthReturnPathAllowed("/admin")).toBe(false);
    expect(mcpOauthReturnPathAllowed("//evil.example")).toBe(false);
    expect(mcpOauthReturnPathAllowed("/api/mcp/oauth/authorize/../team")).toBe(
      false,
    );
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

describe("Claude MCP tools/list sanitizer", () => {
  it("strips execution, annotations, title, and $schema", () => {
    const raw = JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      result: {
        tools: [
          {
            name: "documents_upload",
            title: "Upload",
            description: "Upload a file",
            inputSchema: {
              $schema: "http://json-schema.org/draft-07/schema#",
              type: "object",
              properties: { filename: { type: "string" } },
              additionalProperties: {},
            },
            annotations: { readOnlyHint: false },
            execution: { taskSupport: "forbidden" },
          },
        ],
      },
    });
    const out = JSON.parse(sanitizeMcpJsonRpcForClaude(raw));
    expect(out.result.tools).toEqual([
      {
        name: "documents_upload",
        description: "Upload a file",
        inputSchema: {
          type: "object",
          properties: { filename: { type: "string" } },
        },
      },
    ]);
  });

  it("collapses initialize tools.listChanged to bare tools capability", () => {
    const raw = JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      result: {
        protocolVersion: "2025-03-26",
        capabilities: { tools: { listChanged: true } },
        serverInfo: { name: "gomez-framework", version: "1.0.0" },
      },
    });
    const out = JSON.parse(sanitizeMcpJsonRpcForClaude(raw));
    expect(out.result.capabilities.tools).toEqual({});
  });

  it("builds Claude-safe tool list entries", () => {
    const tools = mcpToolsListForClaude([
      {
        name: "documents_upload",
        description: "Upload",
        inputSchema: {
          $schema: "x",
          type: "object",
          properties: { filename: { type: "string" } },
          additionalProperties: {},
        },
      },
    ]);
    expect(tools[0]).toEqual({
      name: "documents_upload",
      description: "Upload",
      inputSchema: {
        type: "object",
        properties: { filename: { type: "string" } },
      },
    });
    expect(tools[0]).not.toHaveProperty("execution");
  });
});
