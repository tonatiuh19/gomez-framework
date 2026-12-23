/**
 * Social (Meta) — pure helper tests (no DB, no network).
 */
import { describe, expect, it } from "vitest";
import {
  socialBackoffSeconds,
  socialClassifyGraphError,
  socialInitialStatus,
  socialRollupStatus,
  socialSignState,
  socialValidatePost,
  socialVerifyState,
} from "./index";

const img = (mimeType = "image/jpeg") => ({ kind: "image" as const, url: "https://x.public.blob.vercel-storage.com/a.jpg", mimeType });
const vid = () => ({ kind: "video" as const, url: "https://x.public.blob.vercel-storage.com/a.mp4", mimeType: "video/mp4" });
const base = { caption: "Hola", linkUrl: null, media: [], networks: ["facebook", "instagram"] };

describe("socialValidatePost", () => {
  it("accepts a single-image post on both networks", () => {
    expect(socialValidatePost({ ...base, postType: "post", media: [img()] })).toBeNull();
  });
  it("rejects text-only posts on Instagram but allows them on Facebook", () => {
    expect(socialValidatePost({ ...base, postType: "post" })).toMatch(/Instagram/);
    expect(socialValidatePost({ ...base, postType: "post", networks: ["facebook"] })).toBeNull();
  });
  it("rejects PNG for Instagram only", () => {
    expect(socialValidatePost({ ...base, postType: "post", media: [img("image/png")] })).toMatch(/JPEG/);
    expect(socialValidatePost({ ...base, postType: "post", media: [img("image/png")], networks: ["facebook"] })).toBeNull();
  });
  it("enforces carousel size and Facebook image-only carousels", () => {
    expect(socialValidatePost({ ...base, postType: "carousel", media: [img()] })).toMatch(/2 to 10/);
    expect(socialValidatePost({ ...base, postType: "carousel", media: Array(11).fill(img()) })).toMatch(/2 to 10/);
    expect(socialValidatePost({ ...base, postType: "carousel", media: [img(), vid()] })).toMatch(/Facebook/);
    expect(socialValidatePost({ ...base, postType: "carousel", media: [img(), vid()], networks: ["instagram"] })).toBeNull();
  });
  it("needs exactly one video for a Reel and one item for a Story", () => {
    expect(socialValidatePost({ ...base, postType: "reel", media: [img()] })).toMatch(/Reel/);
    expect(socialValidatePost({ ...base, postType: "reel", media: [vid()] })).toBeNull();
    expect(socialValidatePost({ ...base, postType: "story", media: [img(), img()] })).toMatch(/Story/);
    expect(socialValidatePost({ ...base, postType: "story", media: [vid()] })).toBeNull();
  });
  it("limits Instagram hashtags and caption length", () => {
    const tags = Array.from({ length: 31 }, (_, i) => `#t${i}`).join(" ");
    expect(socialValidatePost({ ...base, postType: "post", media: [img()], caption: tags })).toMatch(/hashtags/);
    expect(socialValidatePost({ ...base, postType: "post", media: [img()], caption: "a".repeat(2201) })).toMatch(/2200/);
  });
  it("only allows links on Facebook text posts and https media", () => {
    expect(socialValidatePost({ ...base, postType: "post", linkUrl: "https://go-mez.com", networks: ["facebook"] })).toBeNull();
    expect(socialValidatePost({ ...base, postType: "post", linkUrl: "https://go-mez.com" })).toMatch(/link/i);
    expect(socialValidatePost({ ...base, postType: "post", media: [{ ...img(), url: "http://a/b.jpg" }] })).toMatch(/https/);
  });
  it("requires at least one account", () => {
    expect(socialValidatePost({ ...base, postType: "post", media: [img()], networks: [] })).toMatch(/account/);
  });
});

describe("socialSignState / socialVerifyState", () => {
  const p = { ws: "ws-1", admin: 7, exp: 2_000_000_000, n: "abc" };
  it("round-trips", () => {
    expect(socialVerifyState(socialSignState(p, "s3cret"), "s3cret", 1_000)).toEqual(p);
  });
  it("rejects a wrong secret, tampering and expiry", () => {
    const s = socialSignState(p, "s3cret");
    expect(socialVerifyState(s, "other", 1_000)).toBeNull();
    const [body, mac] = s.split(".");
    const forged = Buffer.from(JSON.stringify({ ...p, admin: 1 })).toString("base64url");
    expect(socialVerifyState(`${forged}.${mac}`, "s3cret", 1_000)).toBeNull();
    expect(socialVerifyState(`${body}.${mac}`, "s3cret", 2_000_000_001)).toBeNull();
    expect(socialVerifyState("garbage", "s3cret")).toBeNull();
  });
});

describe("socialClassifyGraphError", () => {
  it("asks to reconnect on token / permission errors", () => {
    expect(socialClassifyGraphError({ httpStatus: 400, code: 190 })).toEqual({ retryable: false, reconnect: true });
    expect(socialClassifyGraphError({ httpStatus: 403, code: 200 })).toEqual({ retryable: false, reconnect: true });
  });
  it("retries rate limits, 5xx and network errors", () => {
    expect(socialClassifyGraphError({ httpStatus: 400, code: 4 }).retryable).toBe(true);
    expect(socialClassifyGraphError({ httpStatus: 500, code: 0 }).retryable).toBe(true);
    expect(socialClassifyGraphError({ httpStatus: 0 }).retryable).toBe(true);
  });
  it("does not retry invalid requests", () => {
    expect(socialClassifyGraphError({ httpStatus: 400, code: 100 })).toEqual({ retryable: false, reconnect: false });
  });
});

describe("socialBackoffSeconds", () => {
  it("doubles and caps at one hour", () => {
    expect([1, 2, 3, 10].map(socialBackoffSeconds)).toEqual([60, 120, 240, 3600]);
  });
});

describe("socialRollupStatus", () => {
  it("rolls targets up into a post status", () => {
    expect(socialRollupStatus(["published", "processing"])).toBe("publishing");
    expect(socialRollupStatus(["published", "published"])).toBe("published");
    expect(socialRollupStatus(["published", "failed"])).toBe("partially_failed");
    expect(socialRollupStatus(["failed", "canceled"])).toBe("failed");
    expect(socialRollupStatus(["canceled"])).toBe("canceled");
  });
});

describe("socialInitialStatus", () => {
  const b = { saveAsDraft: false, publishNow: false, scheduledAt: new Date(), requireApproval: true, isOwner: false };
  it("drafts without a time, approval for non-owners, scheduled for owners", () => {
    expect(socialInitialStatus({ ...b, scheduledAt: null })).toBe("draft");
    expect(socialInitialStatus({ ...b, saveAsDraft: true })).toBe("draft");
    expect(socialInitialStatus(b)).toBe("pending_approval");
    expect(socialInitialStatus({ ...b, isOwner: true })).toBe("scheduled");
    expect(socialInitialStatus({ ...b, requireApproval: false })).toBe("scheduled");
  });
});
