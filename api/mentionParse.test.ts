import { describe, expect, it } from "vitest";
import {
  parseStaffMentionTokens,
  resolveMentionTokensToAdminIds,
} from "./index";

const team = [
  {
    id: 1,
    email: "alex@go-mez.com",
    firstName: "Alex",
    lastName: "Gomez",
  },
  {
    id: 2,
    email: "jordan@example.com",
    firstName: "Jordan",
    lastName: "Lee",
  },
];

describe("staff @mention parsing", () => {
  it("extracts quoted names, emails, ids, and tokens", () => {
    const tokens = parseStaffMentionTokens(
      'Hey @"Alex Gomez" and @jordan@example.com plus @id:2 and @Alex — thanks',
    );
    expect(tokens).toContain("alex gomez");
    expect(tokens).toContain("jordan@example.com");
    expect(tokens).toContain("2");
    expect(tokens).toContain("alex");
  });

  it("resolves tokens to admin ids and skips author", () => {
    const tokens = parseStaffMentionTokens('Ping @"Alex Gomez" @Jordan.Lee');
    const ids = resolveMentionTokensToAdminIds(tokens, team, 1);
    expect(ids).toEqual([2]);
  });

  it("matches email local-part and dotted names", () => {
    const tokens = parseStaffMentionTokens("@alex @Jordan.Lee");
    const ids = resolveMentionTokensToAdminIds(tokens, team);
    expect(ids.sort()).toEqual([1, 2]);
  });

  it("does not fan-out ambiguous first-name mentions", () => {
    const dualAlex = [
      ...team,
      { id: 3, email: "alex.other@example.com", firstName: "Alex", lastName: "Other" },
    ];
    const ids = resolveMentionTokensToAdminIds(["alex"], dualAlex);
    expect(ids).toEqual([]);
    const exact = resolveMentionTokensToAdminIds(["alex gomez"], dualAlex);
    expect(exact).toEqual([1]);
  });
});
