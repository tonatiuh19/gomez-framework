import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** CRM MCP registry must stay at parity with admin surface areas. */
const REQUIRED_MCP_TOOLS = [
  "workflows_list",
  "tasks_list",
  "tasks_get",
  "tasks_create",
  "tasks_update",
  "tasks_comment",
  "tasks_attach",
  "tasks_checklist_add",
  "tasks_checklist_update",
  "tasks_time_log",
  "tasks_dependency_add",
  "tasks_watchers_set",
  "tasks_delete",
  "team_list",
  "team_invite",
  "team_update",
  "calendar_list",
  "calendar_get",
  "calendar_create",
  "calendar_update",
  "calendar_delete",
  "documents_list",
  "documents_get",
  "documents_upload",
  "documents_link",
  "documents_unlink",
  "documents_delete",
  "reminders_list",
  "reminders_create",
  "reminders_update",
  "reminders_add_step",
  "reminders_delete",
  "notifications_list",
  "notifications_mark_read",
  "send_email",
] as const;

describe("MCP CRM tool parity", () => {
  const src = readFileSync(resolve(__dirname, "index.ts"), "utf8");

  it("registers every required tool name", () => {
    for (const name of REQUIRED_MCP_TOOLS) {
      expect(src).toContain(`name: "${name}"`);
    }
  });

  it("implements a handler branch for every required tool", () => {
    for (const name of REQUIRED_MCP_TOOLS) {
      expect(src).toContain(`if (name === "${name}")`);
    }
  });

  it("exposes confirm + confirm_phrase on every write tool (Claude strips undeclared args)", () => {
    expect(src).toContain("withMcpWriteConfirm");
    expect(src).toContain("MCP_CONFIRM_PROPERTIES");
    expect(src).toContain(".map(withMcpWriteConfirm)");
    // Spot-check high-traffic writes still declare confirm after finalize
    expect(src).toMatch(/confirm_phrase[\s\S]*CONFIRM/);
  });
});
