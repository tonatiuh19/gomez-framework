import { describe, expect, it } from "vitest";
import {
  allowedNextVersions,
  checkDeployVersion,
  compareSemver,
  formatSemver,
  isConsecutiveBump,
  parseSemver,
} from "./version";

describe("parseSemver", () => {
  it("parses valid MAJOR.MINOR.PATCH", () => {
    expect(parseSemver("1.4.7")).toEqual([1, 4, 7]);
    expect(parseSemver("0.0.0")).toEqual([0, 0, 0]);
  });

  it("rejects invalid shapes", () => {
    expect(parseSemver("1.4")).toBeNull();
    expect(parseSemver("1.4.7-beta")).toBeNull();
    expect(parseSemver("01.4.7")).toBeNull();
    expect(parseSemver("v1.4.7")).toBeNull();
  });
});

describe("compareSemver / consecutive bumps", () => {
  it("orders versions", () => {
    expect(compareSemver([1, 4, 7], [1, 4, 8])).toBe(-1);
    expect(compareSemver([1, 4, 7], [1, 4, 7])).toBe(0);
    expect(compareSemver([2, 0, 0], [1, 9, 9])).toBe(1);
  });

  it("lists allowed next versions", () => {
    expect(allowedNextVersions([1, 4, 7]).map(formatSemver)).toEqual([
      "1.4.8",
      "1.5.0",
      "2.0.0",
    ]);
  });

  it("detects consecutive bumps", () => {
    expect(isConsecutiveBump([1, 4, 7], [1, 4, 8])).toBe(true);
    expect(isConsecutiveBump([1, 4, 7], [1, 5, 0])).toBe(true);
    expect(isConsecutiveBump([1, 4, 7], [2, 0, 0])).toBe(true);
    expect(isConsecutiveBump([1, 4, 7], [1, 4, 9])).toBe(false);
  });
});

describe("checkDeployVersion", () => {
  it("policy any accepts non-empty freeform", () => {
    expect(checkDeployVersion("hotfix-42", "1.0.0", "any")).toEqual({
      ok: true,
      version: "hotfix-42",
    });
    expect(checkDeployVersion("  ", null, "any").ok).toBe(false);
  });

  it("semver-consecutive rejects equal / older / skip", () => {
    expect(checkDeployVersion("1.4.7", "1.4.7", "semver-consecutive").ok).toBe(
      false,
    );
    expect(checkDeployVersion("1.4.6", "1.4.7", "semver-consecutive").ok).toBe(
      false,
    );
    expect(checkDeployVersion("1.4.9", "1.4.7", "semver-consecutive").ok).toBe(
      false,
    );
  });

  it("semver-consecutive accepts next patch/minor/major", () => {
    expect(checkDeployVersion("1.4.8", "1.4.7", "semver-consecutive")).toEqual({
      ok: true,
      version: "1.4.8",
    });
    expect(checkDeployVersion("1.5.0", "1.4.7", "semver-consecutive")).toEqual({
      ok: true,
      version: "1.5.0",
    });
    expect(checkDeployVersion("2.0.0", "1.4.7", "semver-consecutive")).toEqual({
      ok: true,
      version: "2.0.0",
    });
  });

  it("semver-consecutive allows any valid semver when production unset", () => {
    expect(checkDeployVersion("0.1.0", null, "semver-consecutive")).toEqual({
      ok: true,
      version: "0.1.0",
    });
  });
});
