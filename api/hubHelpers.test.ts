/**
 * Report Hub — pure helper tests (no DB, no network).
 * Fixture: the 2011 RAV4 pulled by Cesar's Claude (docs/autocheck-hub-audit.md §1).
 * The odometer values are a TEST FIXTURE until the AutoCheck source is confirmed.
 */
import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  hubComputeAutoCheckFlags,
  hubParseWatcherSessions,
  hubComputeVehicleSignals,
  hubDecrypt,
  hubEncrypt,
  hubErrorRetryable,
  hubGenerateApiKey,
  hubHourWindow,
  hubIsPrivateAddress,
  hubLooksLikeApiKey,
  hubNextWebhookDelay,
  hubNormalizeInspections,
  hubNormalizeResult,
  hubNormalizeVin,
  hubParseDate,
  hubParseKeyring,
  hubParseMiles,
  hubSignWebhook,
  hubStableStringify,
  hubVerifyWebhook,
  hubVinIsValid,
  HUB_SESSION_ERROR_CODES,
} from "./index";

const RAV4_VIN = "2T3BF4DV1BW085448";
const RAV4_ROWS = [
  { date: "10/07/2026", odometer: "194,826", result: "Passed" },
  { date: "10/02/2026", odometer: "194,730", result: "Failed" },
  { date: "09/21/2024", odometer: "189,791", result: "Passed" },
  { date: "06/27/2023", odometer: "187,330", result: "Passed" },
  { date: "06/16/2020", odometer: "132,968", result: "Passed" },
  { date: "10/05/2019", odometer: "128,196", result: "Passed" },
  { date: "10/09/2017", odometer: "107,147", result: "Passed" },
];
const NOW = new Date("2026-12-15T12:00:00Z");

describe("VIN", () => {
  it("accepts the real RAV4 VIN (check digit 1)", () => {
    expect(hubVinIsValid(RAV4_VIN)).toBe(true);
  });
  it("normalizes case, spaces and dashes", () => {
    expect(hubNormalizeVin(" 2t3bf4dv1-bw085448 ")).toBe(RAV4_VIN);
    expect(hubVinIsValid("2t3bf4dv1bw085448")).toBe(true);
  });
  it("rejects a wrong check digit, bad length and forbidden letters", () => {
    expect(hubVinIsValid("2T3BF4DV2BW085448")).toBe(false);
    expect(hubVinIsValid("INVALIDVIN123")).toBe(false);
    expect(hubVinIsValid("2T3BF4DV1BW08544O")).toBe(false); // O not allowed
    expect(hubVinIsValid("")).toBe(false);
  });
  it("handles an X check digit", () => {
    // 1M8GDM9AXKP042788 is the canonical check-digit-X example
    expect(hubVinIsValid("1M8GDM9AXKP042788")).toBe(true);
  });
});

describe("parsers", () => {
  it("parses US and ISO dates, rejects impossible ones", () => {
    expect(hubParseDate("10/02/2026")).toBe("2026-10-02");
    expect(hubParseDate("10/02/2026 01:45 PM")).toBe("2026-10-02");
    expect(hubParseDate("2026-10-02")).toBe("2026-10-02");
    expect(hubParseDate("2026-10-02T13:45:00Z")).toBe("2026-10-02");
    expect(hubParseDate("02/30/2026")).toBeNull();
    expect(hubParseDate("yesterday")).toBeNull();
  });
  it("parses miles with commas/units; null for missing; NaN for garbage", () => {
    expect(hubParseMiles("194,826")).toBe(194826);
    expect(hubParseMiles("194826 mi")).toBe(194826);
    expect(hubParseMiles(107147)).toBe(107147);
    expect(hubParseMiles(null)).toBeNull();
    expect(hubParseMiles("N/A")).toBeNull();
    expect(Number.isNaN(hubParseMiles("about 190k") as number)).toBe(true);
  });
  it("normalizes results", () => {
    expect(hubNormalizeResult("Passed")).toBe("pass");
    expect(hubNormalizeResult("FAIL")).toBe("fail");
    expect(hubNormalizeResult("Incomplete")).toBe("other");
  });
});

describe("inspections", () => {
  it("normalizes the RAV4 rows newest-first", () => {
    const r = hubNormalizeInspections(RAV4_ROWS, NOW);
    expect(r.ok).toBe(true);
    expect(r.rows).toHaveLength(7);
    expect(r.rows[0]).toEqual({ date: "2026-10-07", odometer: 194826, result: "pass" });
    expect(r.rows[1].result).toBe("fail");
    expect(r.rows[6].date).toBe("2017-10-09");
  });
  it("sorts unordered input", () => {
    const r = hubNormalizeInspections([...RAV4_ROWS].reverse(), NOW);
    expect(r.rows.map((x) => x.date)).toEqual([...r.rows.map((x) => x.date)].sort().reverse());
  });
  it("reports path-specific errors and fails the whole set", () => {
    const r = hubNormalizeInspections(
      [
        { date: "13/40/2026", odometer: "1", result: "Passed" },
        { date: "01/01/2030", odometer: "1", result: "Passed" },
        { date: "01/01/2020", odometer: "-5", result: "Passed" },
        { date: "01/01/2020", odometer: "1" },
      ],
      NOW,
    );
    expect(r.ok).toBe(false);
    expect(r.errors.join("\n")).toMatch(/inspections\[0\]\.date/);
    expect(r.errors.join("\n")).toMatch(/inspections\[1\]\.date: in the future/);
    expect(r.errors.join("\n")).toMatch(/inspections\[2\]\.odometer/);
    expect(r.errors.join("\n")).toMatch(/inspections\[3\]\.result: required/);
  });
  it("rejects duplicate rows and non-arrays", () => {
    expect(hubNormalizeInspections([RAV4_ROWS[0], RAV4_ROWS[0]], NOW).ok).toBe(false);
    expect(hubNormalizeInspections({ not: "array" }, NOW).ok).toBe(false);
    expect(hubNormalizeInspections(undefined, NOW)).toEqual({ ok: true, rows: [], errors: [] });
  });
  it("maps N/A certificates to null", () => {
    const r = hubNormalizeInspections([{ date: "10/02/2026", result: "FAIL", certificate: "N/A" }], NOW);
    expect(r.rows[0].certificate).toBeNull();
    expect(r.rows[0].odometer).toBeNull();
  });
});

describe("vehicle signals (RAV4 fixture)", () => {
  const rows = hubNormalizeInspections(RAV4_ROWS, NOW).rows;

  it("computes the documented flags", () => {
    const s = hubComputeVehicleSignals(rows, { now: NOW });
    expect(s.testCount).toBe(7);
    expect(s.lastResult).toBe("pass");
    expect(s.lastTestDate).toBe("2026-10-07");
    expect(s.daysSinceLastTest).toBe(69);
    expect(s.recentFail).toBe(true);
    expect(s.unresolvedFail).toBe(false);
    expect(s.failThenPass).toEqual([{ failDate: "2026-10-02", passDate: "2026-10-07", days: 5, miles: 96 }]);
    expect(s.odometerRollback).toEqual([]);
    expect(s.avgMilesPerYear).toBeGreaterThan(9_500);
    expect(s.avgMilesPerYear).toBeLessThan(10_000);
    expect(s.maxGapMilesPerYear?.from).toBe("2020-06-16");
    expect(s.maxGapMilesPerYear?.to).toBe("2023-06-27");
    expect(s.maxGapMilesPerYear!.milesPerYear).toBeGreaterThan(17_500);
    expect(s.milesSinceLastTest).toBeNull();
  });

  it("uses the check-in odometer when given", () => {
    expect(hubComputeVehicleSignals(rows, { now: NOW, currentOdometer: 196_000 }).milesSinceLastTest).toBe(1_174);
    const below = hubComputeVehicleSignals(rows, { now: NOW, currentOdometer: 150_000 });
    expect(below.currentOdometerBelowLastTest).toBe(true);
  });

  it("flags an unresolved fail and a rollback", () => {
    const s = hubComputeVehicleSignals(
      [
        { date: "2026-11-01", odometer: 120_000, result: "fail" },
        { date: "2024-01-01", odometer: 150_000, result: "pass" },
      ],
      { now: NOW },
    );
    expect(s.unresolvedFail).toBe(true);
    expect(s.odometerRollback).toEqual([{ date: "2026-11-01", odometer: 120_000, previousMax: 150_000 }]);
  });

  it("does not pair a fail with a pass outside the retest window", () => {
    const s = hubComputeVehicleSignals(
      [
        { date: "2026-03-01", odometer: null, result: "pass" },
        { date: "2026-01-01", odometer: null, result: "fail" },
      ],
      { now: NOW },
    );
    expect(s.failThenPass).toEqual([]);
    expect(s.avgMilesPerYear).toBeNull();
  });

  it("is empty-safe", () => {
    const s = hubComputeVehicleSignals([], { now: NOW });
    expect(s.testCount).toBe(0);
    expect(s.lastResult).toBeNull();
    expect(s.recentFail).toBe(false);
  });
});

describe("crypto", () => {
  const key = crypto.randomBytes(32);
  it("round-trips and never stores plaintext", () => {
    const blob = hubEncrypt('{"vin":"2T3BF4DV1BW085448"}', key);
    expect(blob.toString("utf8")).not.toContain("2T3BF4DV1BW085448");
    expect(hubDecrypt(blob, key).toString("utf8")).toBe('{"vin":"2T3BF4DV1BW085448"}');
  });
  it("uses a fresh IV each time", () => {
    expect(hubEncrypt("same", key).equals(hubEncrypt("same", key))).toBe(false);
  });
  it("detects tampering and wrong keys", () => {
    const blob = hubEncrypt("secret", key);
    blob[blob.length - 1] ^= 1;
    expect(() => hubDecrypt(blob, key)).toThrow();
    expect(() => hubDecrypt(hubEncrypt("x", key), crypto.randomBytes(32))).toThrow();
  });
  it("parses a key ring and rejects bad keys", () => {
    const k1 = crypto.randomBytes(32).toString("base64");
    expect(Object.keys(hubParseKeyring(JSON.stringify({ k1 })))).toEqual(["k1"]);
    expect(() => hubParseKeyring(JSON.stringify({ k1: "short" }))).toThrow(/32 bytes/);
    expect(() => hubParseKeyring("")).toThrow();
    expect(() => hubParseKeyring("{}")).toThrow();
  });
});

describe("API keys", () => {
  it("generates live/test keys that match the format and hash", () => {
    const live = hubGenerateApiKey("live");
    expect(live.key).toMatch(/^gmzk_live_[0-9A-Za-z]{40}$/);
    expect(live.prefix).toBe(live.key.slice(0, 16));
    expect(live.hash).toBe(crypto.createHash("sha256").update(live.key).digest("hex"));
    expect(hubLooksLikeApiKey(live.key)).toBe(true);
    expect(hubLooksLikeApiKey(hubGenerateApiKey("test").key)).toBe(true);
    expect(hubGenerateApiKey("live").key).not.toBe(live.key);
  });
  it("rejects look-alikes", () => {
    expect(hubLooksLikeApiKey("gmzk_live_short")).toBe(false);
    expect(hubLooksLikeApiKey("Bearer gmzk_live_x")).toBe(false);
    expect(hubLooksLikeApiKey(null)).toBe(false);
  });
});

describe("webhooks", () => {
  const secret = "whsec_test";
  const body = '{"id":"evt_1","type":"report.ready"}';
  it("signs and verifies", () => {
    const header = hubSignWebhook(secret, 1_700_000_000, body);
    expect(header).toMatch(/^t=1700000000,v1=[0-9a-f]{64}$/);
    expect(hubVerifyWebhook(secret, header, body, 300, 1_700_000_100)).toBe(true);
  });
  it("rejects altered body, wrong secret and stale timestamps", () => {
    const header = hubSignWebhook(secret, 1_700_000_000, body);
    expect(hubVerifyWebhook(secret, header, body + " ", 300, 1_700_000_000)).toBe(false);
    expect(hubVerifyWebhook("other", header, body, 300, 1_700_000_000)).toBe(false);
    expect(hubVerifyWebhook(secret, header, body, 300, 1_700_000_301)).toBe(false);
    expect(hubVerifyWebhook(secret, "garbage", body)).toBe(false);
  });
  it("retries on the documented schedule, then stops", () => {
    expect([1, 2, 3, 4, 5, 6].map(hubNextWebhookDelay)).toEqual([60, 300, 1800, 7200, 21600, 43200]);
    expect(hubNextWebhookDelay(7)).toBeNull();
  });
  it("blocks private / loopback / metadata addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) {
      expect(hubIsPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ["8.8.8.8", "76.76.21.21", "2606:4700::1111"]) {
      expect(hubIsPrivateAddress(ip), ip).toBe(false);
    }
  });
});

describe("misc", () => {
  it("stable stringify ignores key order and undefined", () => {
    expect(hubStableStringify({ b: 1, a: { d: 2, c: undefined } })).toBe(hubStableStringify({ a: { d: 2 }, b: 1 }));
  });
  it("hour window is a UTC DATETIME string", () => {
    expect(hubHourWindow(new Date("2026-12-15T07:37:12Z"))).toBe("2026-12-15 07:00:00");
  });
  it("session errors are never auto-retried", () => {
    for (const c of HUB_SESSION_ERROR_CODES) expect(hubErrorRetryable(c)).toBe(false);
    expect(hubErrorRetryable("provider_timeout")).toBe(true);
    expect(hubErrorRetryable("vin_not_found")).toBe(false);
  });
});

describe("MCP argument schema (SDK registration)", () => {
  it("keeps nested objects intact for hub_jobs_complete.data", async () => {
    const { mcpJsonSchemaToZod } = await import("./index");
    const schema = mcpJsonSchemaToZod({
      type: "object",
      required: ["jobId", "leaseToken", "data"],
      properties: {
        jobId: { type: "string" },
        leaseToken: { type: "string" },
        data: { type: "object" },
        links: { type: "array", items: { type: "object" } },
      },
    });
    const data = { vin: RAV4_VIN, inspections: RAV4_ROWS, vehicle: { year: 2011 } };
    const parsed = schema.parse({ jobId: "j", leaseToken: "l", data, links: [{ entityType: "task" }] });
    expect(parsed.data).toEqual(data);
    expect(parsed.links).toEqual([{ entityType: "task" }]);
    expect(() => schema.parse({ jobId: "j", leaseToken: "l", data: "not an object" })).toThrow();
  });
});

import {
  hubClampWaitSeconds,
  hubComputeAlerts,
  hubEstimateEtaSeconds,
  hubGenerateAgentToken,
  hubJobIsTerminal,
  hubLooksLikeAgentToken,
  hubLooksLikeHubCredential,
} from "./index";

describe("hub queue v2 helpers", () => {
  it("watcher tokens are distinct from app keys and stored as hashes", () => {
    const t = hubGenerateAgentToken();
    expect(t.token).toMatch(/^gmza_[0-9A-Za-z]{40}$/);
    expect(t.hash).toHaveLength(64);
    expect(t.hash).not.toContain(t.token.slice(5));
    expect(hubLooksLikeAgentToken(t.token)).toBe(true);
    expect(hubLooksLikeAgentToken(`gmzk_live_${"A".repeat(40)}`)).toBe(false);
    expect(hubLooksLikeHubCredential(t.token)).toBe(true);
    expect(hubLooksLikeHubCredential(`gmzk_test_${"A".repeat(40)}`)).toBe(true);
    expect(hubLooksLikeHubCredential("eyJhbGciOi")).toBe(false);
  });

  it("estimates ETA from jobs ahead, average pull and start-up", () => {
    expect(hubEstimateEtaSeconds({ ahead: 0, running: 0, avgPullSeconds: null })).toBe(60 + 150);
    expect(hubEstimateEtaSeconds({ ahead: 2, running: 1, avgPullSeconds: 120 })).toBe(3 * 120);
    expect(hubEstimateEtaSeconds({ ahead: 0, running: 0, avgPullSeconds: 5 })).toBe(60 + 45); // clamped
  });

  it("clamps wait mode and knows terminal states", () => {
    expect(hubClampWaitSeconds(undefined)).toBe(0);
    expect(hubClampWaitSeconds("abc")).toBe(0);
    expect(hubClampWaitSeconds("10")).toBe(10);
    expect(hubClampWaitSeconds(999)).toBe(25);
    expect(hubJobIsTerminal("completed")).toBe(true);
    expect(hubJobIsTerminal("queued")).toBe(false);
  });

  it("raises health alerts", () => {
    const base = {
      configured: true,
      queued: 0,
      oldestQueuedMinutes: null,
      agentSeenMinutesAgo: 1,
      watcherSeenMinutesAgo: 0.2,
      sessions: { autocheck: "ok" },
      failed24h: 0,
      finished24h: 0,
      deadWebhooks7d: 0,
    };
    expect(hubComputeAlerts(base)).toEqual([]);
    const codes = (o: Partial<typeof base>) => hubComputeAlerts({ ...base, ...o }).map((a) => a.code);
    expect(codes({ sessions: { autocheck: "login_required" } })).toContain("login_required");
    expect(codes({ agentSeenMinutesAgo: null, watcherSeenMinutesAgo: null })).toContain("agent_never_seen");
    const offline = hubComputeAlerts({ ...base, agentSeenMinutesAgo: 60, watcherSeenMinutesAgo: 40, queued: 3 });
    expect(offline[0]).toMatchObject({ code: "agent_offline", level: "critical" });
    expect(codes({ oldestQueuedMinutes: 45 })).toContain("queue_stuck");
    expect(codes({ failed24h: 4, finished24h: 10 })).toContain("high_failure_rate");
    expect(codes({ configured: false })).toContain("not_configured");
  });
});


describe("hubComputeAutoCheckFlags (real RAV4 pull, 2026-12-16)", () => {
  const v0 = {
    vin: "2T3BF4DV1BW085448",
    sections: {
      "Report Header": { Description: "SUV 4D (2.5L I4 SEFI Gasoline)", "Vehicle Use": "Rental" },
      "AutoCheck Score": { Score: "63", "Similar vehicles range": "61 and 79" },
      "Vehicle History at a Glance": {
        "State Title Brand": "Clean",
        "Accident / Damage": "No Accidents or Damage Reported",
        "Open Recall Check": "No Open Recalls",
        "Odometer Check": "No Issue (Last reported odometer: 194,826 (10/07/2026))",
        "Additional History": "Lien Reported",
        "Buyback Protection": "This vehicle is eligible for Buyback Protection",
      },
      "Accident & Damage": { "Airbag Deployed": "No", "Structural Damage": "No" },
    },
  };
  const expected = {
    score: 63,
    scoreRange: { low: 61, high: 79 },
    titleBrandClean: true,
    lienReported: true,
    rentalUse: true,
    accidentReported: false,
    structuralDamage: false,
    airbagDeployed: false,
    openRecall: false,
    odometerIssue: false,
    buybackEligible: true,
  };

  it("reads v0-draft sections", () => {
    expect(hubComputeAutoCheckFlags(v0)).toEqual(expected);
  });

  it("reads v1 fields and prefers them over sections", () => {
    const v1 = {
      vin: v0.vin,
      vehicle: { vehicleUse: "Rental" },
      score: { value: 63, rangeLow: 61, rangeHigh: 79 },
      glance: {
        titleBrand: "Clean",
        accidentDamage: "No Accidents or Damage Reported",
        openRecall: "No Open Recalls",
        odometerCheck: "No Issue",
        additionalHistory: "Lien Reported",
        buybackProtection: "This vehicle is eligible for Buyback Protection",
      },
      damage: { airbagDeployed: "No", structuralDamage: "No" },
      sections: { "Vehicle History at a Glance": { "State Title Brand": "Salvage" } },
    };
    expect(hubComputeAutoCheckFlags(v1)).toEqual(expected);
  });

  it("detects problems and leaves unknowns null", () => {
    const f = hubComputeAutoCheckFlags({
      vin: "x",
      glance: { titleBrand: "Salvage", accidentDamage: "1 Accident Reported", openRecall: "1 Open Recall", odometerCheck: "Rollback reported" },
      damage: { structuralDamage: "Yes", airbagDeployed: "Yes" },
      events: [{ details: "Registration Event/Renewal" }],
    });
    expect(f).toMatchObject({
      titleBrandClean: false,
      accidentReported: true,
      openRecall: true,
      odometerIssue: true,
      structuralDamage: true,
      airbagDeployed: true,
      lienReported: false,
      rentalUse: null,
      score: null,
      scoreRange: null,
      buybackEligible: null,
    });
    expect(hubComputeAutoCheckFlags(null).titleBrandClean).toBeNull();
  });
});

describe("hubParseWatcherSessions", () => {
  it("keeps enabled providers with observable states only", () => {
    expect(hubParseWatcherSessions("autocheck=ok", ["autocheck"])).toEqual({ autocheck: "ok" });
    expect(hubParseWatcherSessions(" AutoCheck = login_required , mfsn=ok", ["autocheck"])).toEqual({ autocheck: "login_required" });
    expect(hubParseWatcherSessions("autocheck=ok,mfsn=login_required", ["autocheck", "mfsn"])).toEqual({ autocheck: "ok", mfsn: "login_required" });
    expect(hubParseWatcherSessions("autocheck=unknown", ["autocheck"])).toEqual({});
    expect(hubParseWatcherSessions("", ["autocheck"])).toEqual({});
    expect(hubParseWatcherSessions("garbage", ["autocheck"])).toEqual({});
  });
});
