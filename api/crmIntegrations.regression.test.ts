import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createServer, formatAdminReplyTo } from "./index";

describe("CRM integration gaps (regression)", () => {
  let app: ReturnType<typeof createServer>;
  const src = readFileSync(resolve(__dirname, "index.ts"), "utf8");

  beforeAll(() => {
    process.env.VITEST = "true";
    app = createServer();
  });

  it("requires Blob token outside Vitest for HTTP + MCP uploads", () => {
    expect(src).toContain("BLOB_READ_WRITE_TOKEN is not configured");
    expect(src).toMatch(/allowLocal\s*=\s*process\.env\.VITEST\s*===\s*"true"/);
    expect(src).toContain("Connect Vercel Blob before uploading");
  });

  it("send_email dry-run preview includes Reply-To for connected admin", () => {
    expect(src).toContain('if (name === "send_email")');
    expect(src).toContain("replyTo: replyTo || null");
    expect(src).toContain("wouldSend:");
    expect(src).toContain("dryRun: true");
  });

  it("formatAdminReplyTo strips header-breaking characters from display name", () => {
    expect(
      formatAdminReplyTo({
        email: "alex@go-mez.com",
        firstName: "Alex <admin>",
        lastName: "Gomez\nEvil",
      }),
    ).toBe("Alex admin GomezEvil <alex@go-mez.com>");
  });

  it("rejects unauthenticated integrations + notifications/read", async () => {
    const integ = await request(app).get("/api/admin/integrations");
    expect(integ.status).toBe(401);

    const readEmpty = await request(app)
      .post("/api/admin/notifications/read")
      .send({});
    expect(readEmpty.status).toBe(401);
  });

  it("documents swagger + integrations route are documented", () => {
    const swagger = readFileSync(resolve(__dirname, "swagger.yaml"), "utf8");
    expect(swagger).toContain("/admin/integrations:");
    expect(swagger).toContain("/admin/documents/upload:");
    expect(swagger).toContain("/admin/notifications/read:");
    expect(swagger).toContain("/mcp/oauth/token:");
    expect(swagger).toContain("send_email");
    expect(swagger).toContain("/.well-known/oauth-protected-resource/api/mcp:");
    expect(swagger).toContain("/.well-known/oauth-authorization-server/api/mcp:");
    expect(swagger).toContain("gomez.crm.read");
  });

  it("routes .well-known to the API in vercel.json (not SPA)", () => {
    const vercel = readFileSync(resolve(__dirname, "../vercel.json"), "utf8");
    expect(vercel).toMatch(/well-known/);
    expect(vercel).toContain('"/api/index.ts"');
  });

  it("exposes Streamable HTTP MCP at /api/mcp", () => {
    expect(src).toContain("StreamableHTTPServerTransport");
    expect(src).toContain("new McpServer");
    expect(src).toContain('app.post("/api/mcp"');
    expect(src).toContain("enableJsonResponse: true");
    expect(src).toContain("ListToolsRequestSchema");
    expect(src).toContain("mcpToolsListForClaude");
    expect(src).toContain("parseBearerAuthorization");
    expect(src).toContain('token_type: "bearer"');
    expect(src).toContain('MCP_SCOPE = "gomez.crm.read"');
    expect(src).toContain("withMcpWriteConfirm");
    expect(src).toContain("MCP_CONFIRM_PROPERTIES");
    expect(src).toContain("sanitizeMcpJsonRpcForClaude");
    expect(src).toContain("WWW-Authenticate");
    expect(src).toContain("oauth-protected-resource");
    expect(src).toContain('/api/mcp/.well-known/oauth-authorization-server');
    expect(src).toContain('/.well-known/oauth-authorization-server/api/mcp');
    expect(src).toContain('app.post("/api/mcp/oauth/approve"');
    expect(src).toContain("refresh_token");
    // Public DCR must not advertise client_secret_expires_at (OFG/DockNow parity)
    expect(src).toMatch(
      /oauth\/register[\s\S]*?return res\.status\(201\)\.json\(\{[\s\S]*?scope: MCP_SCOPE,[\s\S]*?\}\);/,
    );
    expect(src).not.toMatch(
      /oauth\/register[\s\S]*?client_secret_expires_at: 0[\s\S]*?scope: MCP_SCOPE/,
    );
  });
});
