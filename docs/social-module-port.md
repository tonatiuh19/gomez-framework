# Social Module (Meta) — Port Bundle

Complete phase 1 of the social module built in gomez-framework, so it can be ported into a new
project (gompilot.com). Every new file is included in full; changes to existing files are included as
the exact code (API) or as diffs (small wiring changes).

## Contents
1. Overview and architecture
2. Porting checklist
3. Setup guide (Meta app, env vars, App Review)
4. Database migration
5. Shared types
6. API — pure helpers
7. API — routes, Meta OAuth, publish worker, cron
8. API wiring (imports, vercel.json cron)
9. Swagger additions
10. Redux slice
11. Admin page (React)
12. Wiring diffs (App routes, nav, store)
13. Translations (en / es)
14. Tests
15. Roadmap (phases 2–5)

## 1. Overview and architecture

- **Workspaces** = one client/brand. Members have roles `owner | editor | viewer`; platform owners see all.
  Setting `require_approval`: editor posts go to `pending_approval`; owners auto-approve.
- **Connect Meta**: Facebook Login (optionally Login for Business `config_id`). Callback exchanges code →
  long-lived user token → `/me/accounts` → stores each Page + linked Instagram Business account with the
  **Page token** (non-expiring) sealed with AES-256-GCM (`SOCIAL_KEYS_JSON` key ring, `iv|tag|ciphertext`).
  OAuth `state` is HMAC-signed (workspace, admin id, 15-min expiry) and must match the logged-in admin.
- **Media**: browser uploads directly to Vercel Blob with a server-issued client token (bypasses the 4.5 MB
  serverless body limit; images ≤ 8 MB JPEG/PNG, videos ≤ 300 MB MP4/MOV).
- **Posts**: `post | carousel | reel | story`, validated per network (`socialValidatePost`).
  One `social_post_targets` row per account.
- **Publisher** (`/api/cron/social-publish`, every minute + inline for "Publish now"):
  promotes due `scheduled` posts → `publishing`; claims targets with a 3-minute lock; runs one step:
  - Facebook: `/feed` (text/link), `/photos`, `/videos`, carousel = unpublished photos + `attached_media`,
    Reels = `video_reels` start → rupload `file_url` → finish, Stories = `photo_stories` / `video_stories`.
  - Instagram: checks `content_publishing_limit`, creates container (`image_url`, `REELS`, `STORIES`, `CAROUSEL`
    with children), polls `status_code` every 30 s, `media_publish`, fetches permalink.
  - Errors: token/permission (190, 102, 10, 200–299) → account `reconnect_required`; rate limit/5xx/network →
    retry with backoff 1,2,4… min (max 6 attempts); otherwise fail with Meta's message. Stuck processing > 2 h fails.
  - Post status rolls up from targets (`published | partially_failed | failed | canceled`).
  - Every Graph step logged in `social_publish_log`. All Graph calls send `appsecret_proof`.
- **Daily token check**: 3 accounts per cron run whose `last_checked_at` is > 24 h old.

## 2. Porting checklist

1. Run the migration (section 4) on the new database.
2. Copy shared types (section 5).
3. Copy API helpers + routes into the new API. Dependencies used: `express`, `zod`, `mysql2/promise`,
   `crypto`, `@vercel/blob` (client token + browser `put`), and these host-project helpers you must provide:
   `requireAdmin` (sets `req.admin` with `id` and `role`), `getPool()`, `releasePool()`, `siteOrigin()`,
   `toMysqlUtcDatetime(d)`, `assertCronAuthorized(req,res)` (checks `CRON_SECRET` bearer/x-cron-secret),
   and the crypto helpers `hubParseKeyring`, `hubEncrypt`, `hubDecrypt` (included below in section 6).
4. Adjust the role model: gomez-framework uses `admins.role = platform_owner | admin`. In a SaaS (gompilot),
   map "platform_owner" to your super-admin and let customers own workspaces.
5. Copy the Redux slice + page; uses shadcn/ui (button, input, label, textarea, switch, checkbox, dialog,
   select), lucide-react, react-i18next, axios instance `api` with `baseURL: "/api"` and `formatAxiosError`.
6. Add env vars and the Vercel cron (section 3 / 8). Register the redirect URI
   `https://<domain>/api/social/meta/callback` in the Meta app.
7. Update the callback redirect path (`/admin/social`) if the new app uses a different route.

## 3. Setup guide


What phase 1 does: each client workspace clicks **Connect Meta**, picks their Facebook Pages and linked
Instagram professional accounts, and staff create / approve / schedule / publish posts, carousels,
Reels and Stories. A Vercel cron (`/api/cron/social-publish`, every minute) publishes due posts.

## 1. Create the Meta app (once, owned by your verified business)

1. <https://developers.facebook.com/apps> → **Create app** → use case **"Manage everything on your Page"**
   (plus **Instagram API → "Manage messaging & content on Instagram"**). Business portfolio: your verified business.
2. **App settings → Basic**: add privacy policy URL, terms URL, user-data-deletion instructions URL,
   app icon, category. App domain: `go-mez.com`.
3. **Facebook Login for Business → Settings**: Valid OAuth Redirect URI
   `https://www.go-mez.com/api/social/meta/callback`.
4. Optional but recommended: **Facebook Login for Business → Configurations → Create** with
   permissions below and token type *User access token*. Put its id in `META_LOGIN_CONFIG_ID`.
   Without it the app requests the scopes directly.

Permissions requested:
`pages_show_list, pages_read_engagement, pages_manage_posts, business_management, instagram_basic, instagram_content_publish`

## 2. Vercel environment variables (Production)

| Variable | Value |
|---|---|
| `META_APP_ID` | App ID |
| `META_APP_SECRET` | App secret |
| `META_LOGIN_CONFIG_ID` | Optional — Login for Business configuration id |
| `META_GRAPH_VERSION` | Optional — defaults to `v24.0` |
| `SOCIAL_KEYS_JSON` | `{"k1":"<base64 32 bytes>"}` — encrypts Page tokens |
| `SOCIAL_ACTIVE_KEY_ID` | `k1` |
| `CRON_SECRET`, `BLOB_READ_WRITE_TOKEN` | Already set |

Generate the key: `node -e "console.log(JSON.stringify({k1:require('crypto').randomBytes(32).toString('base64')}))"`

Rotating: add `k2` to the JSON, set `SOCIAL_ACTIVE_KEY_ID=k2`; old tokens still open with `k1`
until accounts reconnect. Never remove a key that tokens still use.

The every-minute cron needs the Vercel Pro plan (already used by `hub-maintenance`).

## 3. Testing before App Review

Until Meta approves the app (Live mode + Advanced Access), only people with a role on the app
(Admin / Developer / Tester under **App roles**) can connect. Add yourself, connect your own
Page + Instagram Business account, and test every post type.

## 4. App Review (for real clients)

1. Business Verification of the owning business (done).
2. Request **Advanced Access** for each permission above. For each, Meta wants:
   - why the app needs it (e.g. "Agencies schedule and publish posts to their clients' Pages and Instagram accounts");
   - a screencast: log in to go-mez.com → Social → Connect Meta → choose Page/IG → create a post →
     publish → show it live on Facebook / Instagram.
3. Switch the app to **Live**. Expect 1–4 weeks, sometimes a resubmission.

## 5. Platform rules the API enforces

- Instagram must be a **Business or Creator** account linked to a Facebook Page.
- Instagram images: **JPEG only**. Captions ≤ 2,200 chars, ≤ 30 hashtags. Carousel 2–10 items.
- Facebook carousels: images only. Links only on Facebook text posts.
- Reels / Stories: vertical 9:16 video recommended; Meta fetches media from the public Blob URL.
- Instagram has a rolling 24-hour publishing limit per account; the worker waits and retries when it is reached.
- The API cannot add Instagram-library music, stickers, polls or collaborators.

## 6. How publishing works

`social_posts` → one `social_post_targets` row per account. The worker claims due targets with a
3-minute lock, creates Instagram containers, polls video processing every 30 s, publishes, and
stores the permalink. Errors: token/permission → account marked **Needs reconnecting**; rate limits
and 5xx → retried with backoff (1, 2, 4… min, max 6 attempts); invalid media → failed with Meta's
message. Every Graph step is logged in `social_publish_log`.

## 4. Database migration

`database/migrations/20261222_120000_social_meta.sql`

```sql
-- Social module (phase 1): client workspaces, connected Meta accounts (Facebook Pages +
-- Instagram professional accounts), posts and the publish queue.
-- Network columns are VARCHAR so TikTok / LinkedIn / YouTube can be added later without ALTERs.
-- Idempotent (IF NOT EXISTS) so it can be re-run safely.

CREATE TABLE IF NOT EXISTS `social_workspaces` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `require_approval` TINYINT(1) NOT NULL DEFAULT 1,
  `timezone` VARCHAR(64) NOT NULL DEFAULT 'America/Mexico_City',
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_social_workspaces_public` (`public_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Who may use a workspace. Platform owners see every workspace.
CREATE TABLE IF NOT EXISTS `social_workspace_members` (
  `workspace_id` INT UNSIGNED NOT NULL,
  `admin_id` INT UNSIGNED NOT NULL,
  `role` ENUM('owner','editor','viewer') NOT NULL DEFAULT 'editor',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`workspace_id`, `admin_id`),
  KEY `idx_social_members_admin` (`admin_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per publishable account. Tokens are AES-256-GCM sealed (SOCIAL_KEYS_JSON).
CREATE TABLE IF NOT EXISTS `social_accounts` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `workspace_id` INT UNSIGNED NOT NULL,
  `network` VARCHAR(20) NOT NULL COMMENT 'facebook | instagram',
  `external_id` VARCHAR(64) NOT NULL,
  `parent_external_id` VARCHAR(64) DEFAULT NULL COMMENT 'Instagram: the linked Facebook Page id',
  `name` VARCHAR(255) NOT NULL DEFAULT '',
  `username` VARCHAR(255) DEFAULT NULL,
  `picture_url` VARCHAR(1024) DEFAULT NULL,
  `token_enc` VARBINARY(4096) DEFAULT NULL,
  `token_key_id` VARCHAR(16) DEFAULT NULL,
  `token_expires_at` DATETIME DEFAULT NULL COMMENT 'NULL = Page token without expiry',
  `scopes_json` JSON DEFAULT NULL,
  `status` ENUM('active','reconnect_required','disconnected') NOT NULL DEFAULT 'active',
  `last_error` VARCHAR(500) DEFAULT NULL,
  `connected_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `last_checked_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_social_accounts_public` (`public_id`),
  UNIQUE KEY `uq_social_accounts_ext` (`workspace_id`, `network`, `external_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `social_posts` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `workspace_id` INT UNSIGNED NOT NULL,
  `post_type` VARCHAR(20) NOT NULL COMMENT 'post | carousel | reel | story',
  `caption` TEXT,
  `link_url` VARCHAR(1024) DEFAULT NULL,
  `status` ENUM('draft','pending_approval','scheduled','publishing','published','partially_failed','failed','canceled') NOT NULL DEFAULT 'draft',
  `scheduled_at` DATETIME DEFAULT NULL COMMENT 'UTC',
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `approved_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `approved_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_social_posts_public` (`public_id`),
  KEY `idx_social_posts_ws_sched` (`workspace_id`, `scheduled_at`),
  KEY `idx_social_posts_status` (`status`, `scheduled_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Ordered media for a post (Meta fetches these public URLs).
CREATE TABLE IF NOT EXISTS `social_post_media` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `post_id` INT UNSIGNED NOT NULL,
  `position` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `kind` ENUM('image','video') NOT NULL,
  `url` VARCHAR(1024) NOT NULL,
  `mime_type` VARCHAR(100) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_social_media_post` (`post_id`, `position`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One publish unit per (post, account). The cron worker drives this state machine.
CREATE TABLE IF NOT EXISTS `social_post_targets` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `post_id` INT UNSIGNED NOT NULL,
  `account_id` INT UNSIGNED NOT NULL,
  `status` ENUM('pending','processing','published','failed','canceled') NOT NULL DEFAULT 'pending',
  `container_id` VARCHAR(64) DEFAULT NULL COMMENT 'Instagram container / Facebook upload session',
  `remote_id` VARCHAR(64) DEFAULT NULL,
  `permalink` VARCHAR(1024) DEFAULT NULL,
  `attempts` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `next_attempt_at` DATETIME DEFAULT NULL,
  `locked_until` DATETIME DEFAULT NULL,
  `last_error` VARCHAR(500) DEFAULT NULL,
  `published_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_social_targets_post_account` (`post_id`, `account_id`),
  KEY `idx_social_targets_due` (`status`, `next_attempt_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Append-only log of every Graph API step (debugging + support).
CREATE TABLE IF NOT EXISTS `social_publish_log` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `target_id` INT UNSIGNED NOT NULL,
  `at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `step` VARCHAR(40) NOT NULL,
  `ok` TINYINT(1) NOT NULL DEFAULT 1,
  `detail` VARCHAR(1000) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_social_log_target` (`target_id`, `at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

## 5. Shared types

```ts
// ============================================================
// SOCIAL (Meta: Facebook Pages + Instagram professional accounts)
// ============================================================

export type SocialNetwork = "facebook" | "instagram";
export type SocialPostType = "post" | "carousel" | "reel" | "story";
export type SocialPostStatus =
  | "draft"
  | "pending_approval"
  | "scheduled"
  | "publishing"
  | "published"
  | "partially_failed"
  | "failed"
  | "canceled";
export type SocialTargetStatus = "pending" | "processing" | "published" | "failed" | "canceled";
export type SocialAccountStatus = "active" | "reconnect_required" | "disconnected";
export type SocialMemberRole = "owner" | "editor" | "viewer";

export interface SocialWorkspace {
  id: string;
  name: string;
  requireApproval: boolean;
  timezone: string;
  myRole: SocialMemberRole;
  accountCount: number;
  createdAt: string;
}

export interface SocialAccount {
  id: string;
  network: SocialNetwork;
  externalId: string;
  name: string;
  username: string | null;
  pictureUrl: string | null;
  status: SocialAccountStatus;
  lastError: string | null;
  tokenExpiresAt: string | null;
  lastCheckedAt: string | null;
}

export interface SocialMediaItem {
  kind: "image" | "video";
  url: string;
  mimeType?: string | null;
}

export interface SocialPostTarget {
  accountId: string;
  network: SocialNetwork;
  accountName: string;
  status: SocialTargetStatus;
  permalink: string | null;
  lastError: string | null;
  attempts: number;
  publishedAt: string | null;
}

export interface SocialPost {
  id: string;
  postType: SocialPostType;
  caption: string;
  linkUrl: string | null;
  status: SocialPostStatus;
  scheduledAt: string | null;
  media: SocialMediaItem[];
  targets: SocialPostTarget[];
  createdAt: string;
  approvedAt: string | null;
}

export interface SocialStatusResponse {
  metaConfigured: boolean;
  encryptionConfigured: boolean;
  blobConfigured: boolean;
  graphVersion: string;
}

export interface SocialWorkspacesResponse {
  workspaces: SocialWorkspace[];
}

export interface SocialCreateWorkspaceRequest {
  name: string;
  requireApproval?: boolean;
  timezone?: string;
}

export interface SocialUpdateWorkspaceRequest {
  name?: string;
  requireApproval?: boolean;
  timezone?: string;
}

export interface SocialAccountsResponse {
  accounts: SocialAccount[];
}

export interface SocialConnectUrlResponse {
  url: string;
}

export interface SocialPostsResponse {
  posts: SocialPost[];
}

/** Create or update a post. `scheduledAt` null + `publishNow` false = draft. */
export interface SocialUpsertPostRequest {
  postType: SocialPostType;
  caption?: string;
  linkUrl?: string | null;
  media?: SocialMediaItem[];
  accountIds: string[];
  scheduledAt?: string | null;
  publishNow?: boolean;
  saveAsDraft?: boolean;
}

export interface SocialPostResponse {
  post: SocialPost;
}


/** Ask for a short-lived Vercel Blob client token to upload media straight from the browser. */
export interface SocialMediaTokenRequest {
  filename: string;
  contentType: string;
  size: number;
}

export interface SocialMediaTokenResponse {
  token: string;
  pathname: string;
  kind: "image" | "video";
}
```

## 6. API — pure helpers

Key-ring + AES-256-GCM helpers reused from the hub (rename freely, e.g. `parseKeyring`, `encrypt`, `decrypt`):

```ts
/** HUB_KEYS_JSON = {"k1":"<base64 32 bytes>"} → key ring. Throws on malformed input. */
export function hubParseKeyring(json: string | undefined | null): Record<string, Buffer> {
  if (!json || !json.trim()) throw new Error("HUB_KEYS_JSON is empty");
  const parsed = JSON.parse(json) as Record<string, unknown>;
  const ring: Record<string, Buffer> = {};
  for (const [id, val] of Object.entries(parsed)) {
    if (!/^[A-Za-z0-9_-]{1,16}$/.test(id)) throw new Error(`HUB_KEYS_JSON: bad key id ${id}`);
    const buf = Buffer.from(String(val), "base64");
    if (buf.length !== 32) throw new Error(`HUB_KEYS_JSON: key ${id} must be 32 bytes (base64)`);
    ring[id] = buf;
  }
  if (!Object.keys(ring).length) throw new Error("HUB_KEYS_JSON has no keys");
  return ring;
}

/** AES-256-GCM. Output = iv(12) | tag(16) | ciphertext. */
export function hubEncrypt(plain: Buffer | string, key: Buffer): Buffer {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(typeof plain === "string" ? Buffer.from(plain, "utf8") : plain), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ct]);
}

export function hubDecrypt(blob: Buffer, key: Buffer): Buffer {
  if (blob.length < 28) throw new Error("ciphertext too short");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, blob.subarray(0, 12));
  decipher.setAuthTag(blob.subarray(12, 28));
  return Buffer.concat([decipher.update(blob.subarray(28)), decipher.final()]);
}

```

Social helpers (exported for unit tests):

```ts
// ============================================================
// SOCIAL (Meta) — pure helpers (exported for unit tests)
// ============================================================

/** Permissions asked for when the client clicks "Connect Meta" (when no Login-for-Business config id is set). */
export const SOCIAL_META_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "business_management",
  "instagram_basic",
  "instagram_content_publish",
] as const;

export const SOCIAL_POST_TYPES = ["post", "carousel", "reel", "story"] as const;
export const SOCIAL_IG_CAPTION_MAX = 2200;
export const SOCIAL_FB_CAPTION_MAX = 63206;
export const SOCIAL_IG_HASHTAG_MAX = 30;
export const SOCIAL_IMAGE_MAX_BYTES = 8 * 1024 * 1024;
export const SOCIAL_VIDEO_MAX_BYTES = 300 * 1024 * 1024;
export const SOCIAL_IMAGE_TYPES = ["image/jpeg", "image/png"] as const;
export const SOCIAL_VIDEO_TYPES = ["video/mp4", "video/quicktime"] as const;

export interface SocialValidateInput {
  postType: string;
  caption: string;
  linkUrl: string | null;
  media: { kind: "image" | "video"; url: string; mimeType?: string | null }[];
  networks: string[];
}

/** Returns a human-readable reason when Meta would reject this post, else null. */
export function socialValidatePost(p: SocialValidateInput): string | null {
  if (!(SOCIAL_POST_TYPES as readonly string[]).includes(p.postType)) return "Unknown post type.";
  if (!p.networks.length) return "Pick at least one account.";
  const fb = p.networks.includes("facebook");
  const ig = p.networks.includes("instagram");
  const images = p.media.filter((m) => m.kind === "image");
  const videos = p.media.filter((m) => m.kind === "video");
  for (const m of p.media) {
    if (!/^https:\/\/\S+$/i.test(m.url)) return "Media must be public https URLs.";
  }
  if (ig && images.some((m) => m.mimeType && m.mimeType !== "image/jpeg")) {
    return "Instagram only accepts JPEG images.";
  }
  const caption = p.caption || "";
  if (ig && caption.length > SOCIAL_IG_CAPTION_MAX) return `Instagram captions are limited to ${SOCIAL_IG_CAPTION_MAX} characters.`;
  if (fb && caption.length > SOCIAL_FB_CAPTION_MAX) return "Caption is too long for Facebook.";
  if (ig && (caption.match(/(^|\s)#[^\s#]+/g) || []).length > SOCIAL_IG_HASHTAG_MAX) {
    return `Instagram allows at most ${SOCIAL_IG_HASHTAG_MAX} hashtags.`;
  }
  if (p.linkUrl) {
    if (!/^https?:\/\/\S+$/i.test(p.linkUrl)) return "Link must be a valid URL.";
    if (p.postType !== "post" || p.media.length) return "A link can only be attached to a text post.";
    if (ig) return "Instagram does not support link posts.";
  }
  switch (p.postType) {
    case "post":
      if (p.media.length > 1) return "Use a carousel for more than one media item.";
      if (ig && images.length !== 1) return "An Instagram post needs exactly one image (use a Reel for video).";
      if (!p.media.length && !caption.trim() && !p.linkUrl) return "Write a caption, add a link or add media.";
      return null;
    case "carousel":
      if (p.media.length < 2 || p.media.length > 10) return "A carousel needs 2 to 10 media items.";
      if (fb && videos.length) return "Facebook carousels support images only.";
      return null;
    case "reel":
      if (videos.length !== 1 || images.length) return "A Reel needs exactly one video.";
      return null;
    case "story":
      if (p.media.length !== 1) return "A Story needs exactly one image or video.";
      return null;
  }
  return null;
}

/** OAuth `state`: base64url(payload).hmac — binds the callback to workspace + admin + expiry. */
export function socialSignState(payload: { ws: string; admin: number; exp: number; n: string }, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const mac = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${mac}`;
}

export function socialVerifyState(
  state: string,
  secret: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): { ws: string; admin: number; exp: number; n: string } | null {
  const [body, mac] = String(state || "").split(".");
  if (!body || !mac) return null;
  const expected = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (typeof p?.ws !== "string" || typeof p?.admin !== "number" || typeof p?.exp !== "number") return null;
    if (p.exp < nowSec) return null;
    return p;
  } catch {
    return null;
  }
}

/** How the worker should react to a Graph API error. */
export function socialClassifyGraphError(e: { httpStatus?: number; code?: number; subcode?: number }): {
  retryable: boolean;
  reconnect: boolean;
} {
  const code = Number(e.code || 0);
  // 190 = token invalid/expired; 102 = session; 10/200-299 = permission revoked.
  if (code === 190 || code === 102 || code === 10 || (code >= 200 && code <= 299)) {
    return { retryable: false, reconnect: true };
  }
  // Rate limits, transient platform errors, media not ready yet.
  if ([1, 2, 4, 17, 32, 341, 613, 80001, 9004, 9007].includes(code)) return { retryable: true, reconnect: false };
  if ((e.httpStatus || 0) >= 500 || !e.httpStatus) return { retryable: true, reconnect: false };
  return { retryable: false, reconnect: false };
}

/** Retry delay after the n-th failed attempt: 1, 2, 4 … minutes, capped at 1 hour. */
export function socialBackoffSeconds(attempts: number): number {
  return Math.min(3600, 60 * 2 ** Math.max(0, attempts - 1));
}

export const SOCIAL_MAX_ATTEMPTS = 6;

/** Post status from its targets' statuses. */
export function socialRollupStatus(targets: string[]): "publishing" | "published" | "partially_failed" | "failed" | "canceled" {
  if (!targets.length) return "failed";
  if (targets.some((s) => s === "pending" || s === "processing")) return "publishing";
  const pub = targets.filter((s) => s === "published").length;
  const failed = targets.filter((s) => s === "failed").length;
  if (pub === targets.length) return "published";
  if (pub > 0) return "partially_failed";
  if (failed > 0) return "failed";
  return "canceled";
}

/** Status a new/edited post gets. Approval only applies to staff who are not workspace owners. */
export function socialInitialStatus(opts: {
  saveAsDraft: boolean;
  publishNow: boolean;
  scheduledAt: Date | null;
  requireApproval: boolean;
  isOwner: boolean;
}): "draft" | "pending_approval" | "scheduled" {
  if (opts.saveAsDraft || (!opts.publishNow && !opts.scheduledAt)) return "draft";
  if (opts.requireApproval && !opts.isOwner) return "pending_approval";
  return "scheduled";
}

```

## 7. API — routes, Meta OAuth, publish worker, cron

Place inside the Express app builder (`app` in scope).

```ts
  // ============================================================
  // SOCIAL (Meta) — workspaces, Meta connect, posts, publish worker
  // ============================================================

  function socialGraphVersion(): string {
    const v = process.env.META_GRAPH_VERSION?.trim();
    return v && /^v\d+\.\d+$/.test(v) ? v : "v24.0";
  }

  function socialMetaApp(): { appId: string; appSecret: string; configId: string | null } | null {
    const appId = process.env.META_APP_ID?.trim();
    const appSecret = process.env.META_APP_SECRET?.trim();
    if (!appId || !appSecret) return null;
    return { appId, appSecret, configId: process.env.META_LOGIN_CONFIG_ID?.trim() || null };
  }

  let socialKeyringCache: { raw: string; ring: Record<string, Buffer> } | null = null;
  function socialCrypto(): { ring: Record<string, Buffer>; activeId: string } | null {
    const raw = process.env.SOCIAL_KEYS_JSON?.trim();
    const activeId = process.env.SOCIAL_ACTIVE_KEY_ID?.trim();
    if (!raw || !activeId) return null;
    try {
      if (!socialKeyringCache || socialKeyringCache.raw !== raw) {
        socialKeyringCache = { raw, ring: hubParseKeyring(raw) };
      }
    } catch (err) {
      console.error("[social] SOCIAL_KEYS_JSON invalid", err instanceof Error ? err.message : err);
      return null;
    }
    if (!socialKeyringCache.ring[activeId]) return null;
    return { ring: socialKeyringCache.ring, activeId };
  }

  function socialSeal(plain: string): { blob: Buffer; keyId: string } {
    const c = socialCrypto();
    if (!c) throw new Error("social_not_configured");
    return { blob: hubEncrypt(plain, c.ring[c.activeId]), keyId: c.activeId };
  }

  function socialOpen(blob: Buffer | null, keyId: string | null): string | null {
    if (!blob || !keyId) return null;
    const key = socialCrypto()?.ring[keyId];
    if (!key) throw new Error(`social key ${keyId} not in SOCIAL_KEYS_JSON`);
    return hubDecrypt(Buffer.from(blob), key).toString("utf8");
  }

  class MetaGraphError extends Error {
    constructor(
      message: string,
      public httpStatus: number,
      public code: number,
      public subcode: number,
    ) {
      super(message);
    }
  }

  /** Graph API call. Params go as form fields; token is always sent with appsecret_proof. */
  async function metaGraph<T = Record<string, unknown>>(
    method: "GET" | "POST" | "DELETE",
    path: string,
    params: Record<string, string | number | boolean | undefined | null>,
    token: string | null,
  ): Promise<T> {
    const app = socialMetaApp();
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) q.set(k, String(v));
    if (token) {
      q.set("access_token", token);
      if (app) q.set("appsecret_proof", crypto.createHmac("sha256", app.appSecret).update(token).digest("hex"));
    }
    const base = `https://graph.facebook.com/${socialGraphVersion()}/${path.replace(/^\/+/, "")}`;
    let resp: globalThis.Response;
    try {
      resp =
        method === "GET"
          ? await fetch(`${base}?${q}`, { signal: AbortSignal.timeout(25_000) })
          : await fetch(base, {
              method,
              body: q,
              headers: { "Content-Type": "application/x-www-form-urlencoded" },
              signal: AbortSignal.timeout(25_000),
            });
    } catch (err) {
      throw new MetaGraphError(`Network error calling Meta: ${err instanceof Error ? err.message : "unknown"}`, 0, 0, 0);
    }
    const json = (await resp.json().catch(() => ({}))) as Record<string, any>;
    if (!resp.ok || json.error) {
      const e = json.error || {};
      throw new MetaGraphError(
        String(e.error_user_msg || e.message || `Meta returned HTTP ${resp.status}`).slice(0, 400),
        resp.status,
        Number(e.code || 0),
        Number(e.error_subcode || 0),
      );
    }
    return json as T;
  }

  /** Facebook resumable upload from a hosted file (Reels + video Stories). */
  async function metaRuploadFromUrl(videoId: string, fileUrl: string, token: string): Promise<void> {
    const resp = await fetch(`https://rupload.facebook.com/video-upload/${socialGraphVersion()}/${videoId}`, {
      method: "POST",
      headers: { Authorization: `OAuth ${token}`, file_url: fileUrl },
      signal: AbortSignal.timeout(40_000),
    });
    const json = (await resp.json().catch(() => ({}))) as Record<string, any>;
    if (!resp.ok || json.error || json.success === false) {
      const e = json.error || json.debug_info || {};
      throw new MetaGraphError(String(e.message || `Video upload failed (HTTP ${resp.status})`).slice(0, 400), resp.status, Number(e.code || 0), 0);
    }
  }

  type SocialRole = "owner" | "editor" | "viewer";
  const SOCIAL_ROLE_RANK: Record<SocialRole, number> = { viewer: 1, editor: 2, owner: 3 };

  /** Resolves a workspace public id the admin may use with at least `minRole`; sends 404/403 otherwise. */
  async function socialWorkspaceFor(
    req: AuthedRequest,
    res: Response,
    minRole: SocialRole,
  ): Promise<{ id: number; publicId: string; role: SocialRole; requireApproval: boolean; row: RowDataPacket } | null> {
    const admin = req.admin!;
    const [rows] = await getPool().query<RowDataPacket[]>(
      `SELECT w.*, m.role AS my_role
         FROM social_workspaces w
         LEFT JOIN social_workspace_members m ON m.workspace_id = w.id AND m.admin_id = ?
        WHERE w.public_id = ? LIMIT 1`,
      [admin.id, String(req.params.ws || "")],
    );
    const row = rows[0];
    const role: SocialRole | null =
      admin.role === "platform_owner" ? "owner" : row?.my_role ? (row.my_role as SocialRole) : null;
    if (!row || !role) {
      res.status(404).json({ error: "Workspace not found." });
      return null;
    }
    if (SOCIAL_ROLE_RANK[role] < SOCIAL_ROLE_RANK[minRole]) {
      res.status(403).json({ error: "You do not have permission for this action in this workspace." });
      return null;
    }
    return { id: Number(row.id), publicId: String(row.public_id), role, requireApproval: !!row.require_approval, row };
  }

  function socialIso(v: unknown): string | null {
    return v ? new Date(v as string).toISOString() : null;
  }

  function mapSocialAccount(r: RowDataPacket): SocialAccount {
    return {
      id: String(r.public_id),
      network: r.network as SocialNetwork,
      externalId: String(r.external_id),
      name: String(r.name || ""),
      username: r.username ? String(r.username) : null,
      pictureUrl: r.picture_url ? String(r.picture_url) : null,
      status: r.status as SocialAccountStatus,
      lastError: r.last_error ? String(r.last_error) : null,
      tokenExpiresAt: socialIso(r.token_expires_at),
      lastCheckedAt: socialIso(r.last_checked_at),
    };
  }

  async function loadSocialPosts(where: string, params: unknown[]): Promise<SocialPost[]> {
    const [posts] = await getPool().query<RowDataPacket[]>(
      `SELECT * FROM social_posts WHERE ${where} ORDER BY COALESCE(scheduled_at, created_at) DESC LIMIT 200`,
      params,
    );
    if (!posts.length) return [];
    const ids = posts.map((p) => Number(p.id));
    const [media] = await getPool().query<RowDataPacket[]>(
      `SELECT * FROM social_post_media WHERE post_id IN (?) ORDER BY post_id, position`,
      [ids],
    );
    const [targets] = await getPool().query<RowDataPacket[]>(
      `SELECT t.*, a.public_id AS account_public_id, a.network, a.name AS account_name
         FROM social_post_targets t JOIN social_accounts a ON a.id = t.account_id
        WHERE t.post_id IN (?) ORDER BY t.id`,
      [ids],
    );
    return posts.map((p) => ({
      id: String(p.public_id),
      postType: p.post_type as SocialPostType,
      caption: String(p.caption || ""),
      linkUrl: p.link_url ? String(p.link_url) : null,
      status: p.status as SocialPostStatus,
      scheduledAt: socialIso(p.scheduled_at),
      createdAt: socialIso(p.created_at)!,
      approvedAt: socialIso(p.approved_at),
      media: media
        .filter((m) => Number(m.post_id) === Number(p.id))
        .map((m) => ({ kind: m.kind as "image" | "video", url: String(m.url), mimeType: m.mime_type ? String(m.mime_type) : null })),
      targets: targets
        .filter((t) => Number(t.post_id) === Number(p.id))
        .map((t) => ({
          accountId: String(t.account_public_id),
          network: t.network as SocialNetwork,
          accountName: String(t.account_name || ""),
          status: t.status as SocialTargetStatus,
          permalink: t.permalink ? String(t.permalink) : null,
          lastError: t.last_error ? String(t.last_error) : null,
          attempts: Number(t.attempts || 0),
          publishedAt: socialIso(t.published_at),
        })),
    }));
  }

  // ---------- status + workspaces ----------

  app.get("/api/admin/social/status", requireAdmin, (_req, res) => {
    const body: SocialStatusResponse = {
      metaConfigured: !!socialMetaApp(),
      encryptionConfigured: !!socialCrypto(),
      blobConfigured: !!process.env.BLOB_READ_WRITE_TOKEN?.trim(),
      graphVersion: socialGraphVersion(),
    };
    res.json(body);
  });

  app.get("/api/admin/social/workspaces", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const admin = req.admin!;
      const all = admin.role === "platform_owner";
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT w.*, m.role AS my_role,
                (SELECT COUNT(*) FROM social_accounts a WHERE a.workspace_id = w.id AND a.status <> 'disconnected') AS account_count
           FROM social_workspaces w
           LEFT JOIN social_workspace_members m ON m.workspace_id = w.id AND m.admin_id = ?
          ${all ? "" : "WHERE m.admin_id IS NOT NULL"}
          ORDER BY w.name`,
        [admin.id],
      );
      const body: SocialWorkspacesResponse = {
        workspaces: rows.map((r) => ({
          id: String(r.public_id),
          name: String(r.name),
          requireApproval: !!r.require_approval,
          timezone: String(r.timezone),
          myRole: (all ? "owner" : r.my_role) as SocialMemberRole,
          accountCount: Number(r.account_count || 0),
          createdAt: socialIso(r.created_at)!,
        })),
      };
      res.json(body);
    } catch (err) {
      console.error("[social] workspaces list", err);
      res.status(500).json({ error: "Could not load workspaces." });
    }
  });

  const socialWorkspaceSchema = z.object({
    name: z.string().trim().min(1).max(120),
    requireApproval: z.boolean().optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
  });

  function socialValidTimezone(tz: string): boolean {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }

  app.post("/api/admin/social/workspaces", requireAdmin, async (req: AuthedRequest, res) => {
    const parsed = socialWorkspaceSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Name is required (max 120 characters)." });
    const tz = parsed.data.timezone || "America/Mexico_City";
    if (!socialValidTimezone(tz)) return res.status(400).json({ error: "Unknown timezone." });
    const conn = await getPool().getConnection();
    try {
      await conn.beginTransaction();
      const publicId = crypto.randomUUID();
      const [ins] = await conn.execute<ResultSetHeader>(
        `INSERT INTO social_workspaces (public_id, name, require_approval, timezone, created_by_admin_id) VALUES (?,?,?,?,?)`,
        [publicId, parsed.data.name, parsed.data.requireApproval === false ? 0 : 1, tz, req.admin!.id],
      );
      await conn.execute(
        `INSERT INTO social_workspace_members (workspace_id, admin_id, role) VALUES (?,?, 'owner')`,
        [ins.insertId, req.admin!.id],
      );
      await conn.commit();
      const ws: SocialWorkspace = {
        id: publicId,
        name: parsed.data.name,
        requireApproval: parsed.data.requireApproval !== false,
        timezone: tz,
        myRole: "owner",
        accountCount: 0,
        createdAt: new Date().toISOString(),
      };
      res.status(201).json(ws);
    } catch (err) {
      await conn.rollback().catch(() => {});
      console.error("[social] workspace create", err);
      res.status(500).json({ error: "Could not create the workspace." });
    } finally {
      conn.release();
    }
  });

  app.patch("/api/admin/social/workspaces/:ws", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const ws = await socialWorkspaceFor(req, res, "owner");
      if (!ws) return;
      const parsed = socialWorkspaceSchema.partial().safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: "Invalid workspace settings." });
      const d = parsed.data;
      if (d.timezone && !socialValidTimezone(d.timezone)) return res.status(400).json({ error: "Unknown timezone." });
      await getPool().execute(
        `UPDATE social_workspaces
            SET name = COALESCE(?, name), require_approval = COALESCE(?, require_approval), timezone = COALESCE(?, timezone)
          WHERE id = ?`,
        [d.name ?? null, d.requireApproval === undefined ? null : d.requireApproval ? 1 : 0, d.timezone ?? null, ws.id],
      );
      res.json({ ok: true });
    } catch (err) {
      console.error("[social] workspace update", err);
      res.status(500).json({ error: "Could not update the workspace." });
    }
  });

  // ---------- accounts + Meta connect ----------

  app.get("/api/admin/social/workspaces/:ws/accounts", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const ws = await socialWorkspaceFor(req, res, "viewer");
      if (!ws) return;
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT * FROM social_accounts WHERE workspace_id = ? AND status <> 'disconnected' ORDER BY network, name`,
        [ws.id],
      );
      const body: SocialAccountsResponse = { accounts: rows.map(mapSocialAccount) };
      res.json(body);
    } catch (err) {
      console.error("[social] accounts list", err);
      res.status(500).json({ error: "Could not load accounts." });
    }
  });

  app.delete("/api/admin/social/workspaces/:ws/accounts/:accountId", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const ws = await socialWorkspaceFor(req, res, "owner");
      if (!ws) return;
      const [r] = await getPool().execute<ResultSetHeader>(
        `UPDATE social_accounts SET status = 'disconnected', token_enc = NULL, token_key_id = NULL
          WHERE workspace_id = ? AND public_id = ?`,
        [ws.id, String(req.params.accountId)],
      );
      if (!r.affectedRows) return res.status(404).json({ error: "Account not found." });
      // Anything still waiting to go out on this account can no longer publish.
      await getPool().execute(
        `UPDATE social_post_targets t JOIN social_accounts a ON a.id = t.account_id
            SET t.status = 'canceled', t.last_error = 'Account disconnected'
          WHERE a.public_id = ? AND t.status IN ('pending','processing')`,
        [String(req.params.accountId)],
      );
      res.json({ ok: true });
    } catch (err) {
      console.error("[social] account disconnect", err);
      res.status(500).json({ error: "Could not disconnect the account." });
    }
  });

  function socialCallbackUrl(): string {
    return `${siteOrigin()}/api/social/meta/callback`;
  }

  app.get("/api/admin/social/workspaces/:ws/meta/connect-url", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const ws = await socialWorkspaceFor(req, res, "owner");
      if (!ws) return;
      const meta = socialMetaApp();
      if (!meta) return res.status(503).json({ error: "Meta is not configured on the server (META_APP_ID / META_APP_SECRET)." });
      if (!socialCrypto()) return res.status(503).json({ error: "Token encryption is not configured (SOCIAL_KEYS_JSON / SOCIAL_ACTIVE_KEY_ID)." });
      const state = socialSignState(
        { ws: ws.publicId, admin: req.admin!.id, exp: Math.floor(Date.now() / 1000) + 900, n: crypto.randomBytes(8).toString("hex") },
        meta.appSecret,
      );
      const q = new URLSearchParams({
        client_id: meta.appId,
        redirect_uri: socialCallbackUrl(),
        state,
        response_type: "code",
      });
      if (meta.configId) q.set("config_id", meta.configId);
      else q.set("scope", SOCIAL_META_SCOPES.join(","));
      const body: SocialConnectUrlResponse = { url: `https://www.facebook.com/${socialGraphVersion()}/dialog/oauth?${q}` };
      res.json(body);
    } catch (err) {
      console.error("[social] connect url", err);
      res.status(500).json({ error: "Could not start the Meta connection." });
    }
  });

  /** Meta redirects the browser here. Always answers with a redirect back to the Social page. */
  app.get("/api/social/meta/callback", requireAdmin, async (req: AuthedRequest, res) => {
    const back = (params: Record<string, string>) =>
      res.redirect(302, `/admin/social?${new URLSearchParams(params).toString()}`);
    const meta = socialMetaApp();
    if (!meta) return back({ connectError: "Meta is not configured on the server." });
    const state = socialVerifyState(String(req.query.state || ""), meta.appSecret);
    if (!state || state.admin !== req.admin!.id) return back({ connectError: "The connection link expired. Please try again." });
    if (req.query.error) {
      return back({ ws: state.ws, connectError: String(req.query.error_description || "Connection was canceled.").slice(0, 200) });
    }
    const code = String(req.query.code || "");
    if (!code) return back({ ws: state.ws, connectError: "Meta did not return an authorization code." });
    const [wsRows] = await getPool().query<RowDataPacket[]>(`SELECT id FROM social_workspaces WHERE public_id = ? LIMIT 1`, [state.ws]);
    if (!wsRows[0]) return back({ connectError: "Workspace not found." });
    const wsId = Number(wsRows[0].id);
    try {
      const short = await metaGraph<{ access_token: string }>(
        "GET",
        "oauth/access_token",
        { client_id: meta.appId, client_secret: meta.appSecret, redirect_uri: socialCallbackUrl(), code },
        null,
      );
      const long = await metaGraph<{ access_token: string; expires_in?: number }>(
        "GET",
        "oauth/access_token",
        { grant_type: "fb_exchange_token", client_id: meta.appId, client_secret: meta.appSecret, fb_exchange_token: short.access_token },
        null,
      );
      const perms = await metaGraph<{ data: { permission: string; status: string }[] }>("GET", "me/permissions", {}, long.access_token);
      const granted = perms.data.filter((p) => p.status === "granted").map((p) => p.permission);
      // Page tokens fetched with a long-lived user token do not expire.
      const pages = await metaGraph<{ data: Record<string, any>[] }>(
        "GET",
        "me/accounts",
        {
          fields: "id,name,access_token,picture{url},instagram_business_account{id,username,name,profile_picture_url}",
          limit: 100,
        },
        long.access_token,
      );
      let connected = 0;
      for (const pg of pages.data || []) {
        if (!pg.access_token) continue;
        const sealed = socialSeal(String(pg.access_token));
        const upsert = async (network: SocialNetwork, externalId: string, name: string, username: string | null, picture: string | null, parent: string | null) => {
          await getPool().execute(
            `INSERT INTO social_accounts
               (public_id, workspace_id, network, external_id, parent_external_id, name, username, picture_url,
                token_enc, token_key_id, token_expires_at, scopes_json, status, last_error, connected_by_admin_id, last_checked_at)
             VALUES (?,?,?,?,?,?,?,?,?,?,NULL,?, 'active', NULL, ?, UTC_TIMESTAMP())
             ON DUPLICATE KEY UPDATE
               parent_external_id = VALUES(parent_external_id), name = VALUES(name), username = VALUES(username),
               picture_url = VALUES(picture_url), token_enc = VALUES(token_enc), token_key_id = VALUES(token_key_id),
               token_expires_at = NULL, scopes_json = VALUES(scopes_json), status = 'active', last_error = NULL,
               connected_by_admin_id = VALUES(connected_by_admin_id), last_checked_at = UTC_TIMESTAMP()`,
            [crypto.randomUUID(), wsId, network, externalId, parent, name.slice(0, 255), username, picture,
              sealed.blob, sealed.keyId, JSON.stringify(granted), req.admin!.id],
          );
          connected++;
        };
        await upsert("facebook", String(pg.id), String(pg.name || ""), null, pg.picture?.data?.url || null, null);
        const ig = pg.instagram_business_account;
        if (ig?.id) {
          await upsert("instagram", String(ig.id), String(ig.name || ig.username || ""), ig.username || null, ig.profile_picture_url || null, String(pg.id));
        }
      }
      return back({ ws: state.ws, connected: String(connected) });
    } catch (err) {
      console.error("[social] meta callback", err instanceof Error ? err.message : err);
      const msg = err instanceof MetaGraphError ? err.message : "Could not finish connecting Meta.";
      return back({ ws: state.ws, connectError: msg.slice(0, 200) });
    }
  });

  // ---------- media upload (browser → Vercel Blob directly) ----------

  const socialMediaTokenSchema = z.object({
    filename: z.string().trim().min(1).max(200),
    contentType: z.string().trim().min(1).max(100),
    size: z.number().int().positive(),
  });

  app.post("/api/admin/social/workspaces/:ws/media/token", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const ws = await socialWorkspaceFor(req, res, "editor");
      if (!ws) return;
      const parsed = socialMediaTokenSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: "filename, contentType and size are required." });
      const { filename, contentType, size } = parsed.data;
      const isImage = (SOCIAL_IMAGE_TYPES as readonly string[]).includes(contentType);
      const isVideo = (SOCIAL_VIDEO_TYPES as readonly string[]).includes(contentType);
      if (!isImage && !isVideo) return res.status(400).json({ error: "Use JPEG/PNG images or MP4/MOV videos." });
      const max = isImage ? SOCIAL_IMAGE_MAX_BYTES : SOCIAL_VIDEO_MAX_BYTES;
      if (size > max) return res.status(400).json({ error: `File is too large (max ${Math.round(max / 1024 / 1024)} MB).` });
      const rw = process.env.BLOB_READ_WRITE_TOKEN?.trim();
      if (!rw) return res.status(502).json({ error: "BLOB_READ_WRITE_TOKEN is not configured. Connect Vercel Blob before uploading." });
      const safe = filename.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 100);
      const pathname = `social/${ws.publicId}/${Date.now()}-${crypto.randomBytes(4).toString("hex")}-${safe}`;
      const { generateClientTokenFromReadWriteToken } = await import("@vercel/blob/client");
      const token = await generateClientTokenFromReadWriteToken({
        token: rw,
        pathname,
        allowedContentTypes: [contentType],
        maximumSizeInBytes: max,
        validUntil: Date.now() + 30 * 60 * 1000,
      });
      const body: SocialMediaTokenResponse = { token, pathname, kind: isImage ? "image" : "video" };
      res.json(body);
    } catch (err) {
      console.error("[social] media token", err);
      res.status(500).json({ error: "Could not prepare the upload." });
    }
  });

  // ---------- posts ----------

  const socialPostSchema = z.object({
    postType: z.enum(SOCIAL_POST_TYPES),
    caption: z.string().max(SOCIAL_FB_CAPTION_MAX).optional().default(""),
    linkUrl: z.string().trim().max(1024).nullable().optional(),
    media: z
      .array(z.object({ kind: z.enum(["image", "video"]), url: z.string().trim().max(1024), mimeType: z.string().max(100).nullable().optional() }))
      .max(10)
      .optional()
      .default([]),
    accountIds: z.array(z.string().max(64)).min(1).max(20),
    scheduledAt: z.string().datetime({ offset: true }).nullable().optional(),
    publishNow: z.boolean().optional().default(false),
    saveAsDraft: z.boolean().optional().default(false),
  });

  app.get("/api/admin/social/workspaces/:ws/posts", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const ws = await socialWorkspaceFor(req, res, "viewer");
      if (!ws) return;
      const conds = ["workspace_id = ?"];
      const params: unknown[] = [ws.id];
      const status = String(req.query.status || "");
      if (status) {
        conds.push("status = ?");
        params.push(status);
      }
      const body: SocialPostsResponse = { posts: await loadSocialPosts(conds.join(" AND "), params) };
      res.json(body);
    } catch (err) {
      console.error("[social] posts list", err);
      res.status(500).json({ error: "Could not load posts." });
    }
  });

  /** Shared by create + update: validates, writes post/media/targets, returns post id. */
  async function socialSavePost(
    req: AuthedRequest,
    res: Response,
    ws: { id: number; role: SocialRole; requireApproval: boolean },
    existingId: number | null,
  ): Promise<number | null> {
    const parsed = socialPostSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid post." });
      return null;
    }
    const d = parsed.data;
    const [accts] = await getPool().query<RowDataPacket[]>(
      `SELECT id, public_id, network, status FROM social_accounts WHERE workspace_id = ? AND public_id IN (?)`,
      [ws.id, d.accountIds],
    );
    if (accts.length !== new Set(d.accountIds).size) {
      res.status(400).json({ error: "One or more accounts do not belong to this workspace." });
      return null;
    }
    if (accts.some((a) => a.status !== "active")) {
      res.status(400).json({ error: "One or more accounts need to be reconnected first." });
      return null;
    }
    const reason = socialValidatePost({
      postType: d.postType,
      caption: d.caption,
      linkUrl: d.linkUrl || null,
      media: d.media,
      networks: [...new Set(accts.map((a) => String(a.network)))],
    });
    if (reason) {
      res.status(400).json({ error: reason });
      return null;
    }
    let scheduledAt: Date | null = d.scheduledAt ? new Date(d.scheduledAt) : null;
    if (d.publishNow) scheduledAt = new Date();
    else if (scheduledAt && !d.saveAsDraft && scheduledAt.getTime() < Date.now() - 60_000) {
      res.status(400).json({ error: "The scheduled time is in the past." });
      return null;
    }
    const status = socialInitialStatus({
      saveAsDraft: d.saveAsDraft,
      publishNow: d.publishNow,
      scheduledAt,
      requireApproval: ws.requireApproval,
      isOwner: ws.role === "owner",
    });
    const autoApproved = status === "scheduled";
    const conn = await getPool().getConnection();
    try {
      await conn.beginTransaction();
      let postId = existingId;
      const sched = scheduledAt ? toMysqlUtcDatetime(scheduledAt) : null;
      if (postId) {
        await conn.execute(
          `UPDATE social_posts SET post_type = ?, caption = ?, link_url = ?, status = ?, scheduled_at = ?,
                  approved_by_admin_id = ?, approved_at = ${autoApproved ? "UTC_TIMESTAMP()" : "NULL"}
            WHERE id = ?`,
          [d.postType, d.caption, d.linkUrl || null, status, sched, autoApproved ? req.admin!.id : null, postId],
        );
        await conn.execute(`DELETE FROM social_post_media WHERE post_id = ?`, [postId]);
        await conn.execute(`DELETE FROM social_post_targets WHERE post_id = ?`, [postId]);
      } else {
        const [ins] = await conn.execute<ResultSetHeader>(
          `INSERT INTO social_posts (public_id, workspace_id, post_type, caption, link_url, status, scheduled_at,
                                     created_by_admin_id, approved_by_admin_id, approved_at)
           VALUES (?,?,?,?,?,?,?,?,?, ${autoApproved ? "UTC_TIMESTAMP()" : "NULL"})`,
          [crypto.randomUUID(), ws.id, d.postType, d.caption, d.linkUrl || null, status, sched, req.admin!.id, autoApproved ? req.admin!.id : null],
        );
        postId = ins.insertId;
      }
      for (const [i, m] of d.media.entries()) {
        await conn.execute(
          `INSERT INTO social_post_media (post_id, position, kind, url, mime_type) VALUES (?,?,?,?,?)`,
          [postId, i, m.kind, m.url, m.mimeType || null],
        );
      }
      for (const a of accts) {
        await conn.execute(`INSERT INTO social_post_targets (post_id, account_id, status) VALUES (?,?, 'pending')`, [postId, a.id]);
      }
      await conn.commit();
      return postId;
    } catch (err) {
      await conn.rollback().catch(() => {});
      throw err;
    } finally {
      conn.release();
    }
  }

  async function socialRespondPost(res: Response, postId: number, status = 200) {
    const [post] = await loadSocialPosts("id = ?", [postId]);
    const body: SocialPostResponse = { post };
    res.status(status).json(body);
  }

  app.post("/api/admin/social/workspaces/:ws/posts", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const ws = await socialWorkspaceFor(req, res, "editor");
      if (!ws) return;
      const postId = await socialSavePost(req, res, ws, null);
      if (!postId) return;
      if (req.body?.publishNow) await socialRunPublisher({ postId, budgetMs: 35_000 });
      await socialRespondPost(res, postId, 201);
    } catch (err) {
      console.error("[social] post create", err);
      res.status(500).json({ error: "Could not save the post." });
    }
  });

  async function socialPostRow(wsId: number, publicId: string): Promise<RowDataPacket | null> {
    const [rows] = await getPool().query<RowDataPacket[]>(
      `SELECT * FROM social_posts WHERE workspace_id = ? AND public_id = ? LIMIT 1`,
      [wsId, publicId],
    );
    return rows[0] || null;
  }

  const SOCIAL_EDITABLE = ["draft", "pending_approval", "scheduled", "failed"];

  app.put("/api/admin/social/workspaces/:ws/posts/:postId", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const ws = await socialWorkspaceFor(req, res, "editor");
      if (!ws) return;
      const row = await socialPostRow(ws.id, String(req.params.postId));
      if (!row) return res.status(404).json({ error: "Post not found." });
      if (!SOCIAL_EDITABLE.includes(String(row.status))) {
        return res.status(409).json({ error: "This post is publishing or already published and can no longer be edited." });
      }
      const postId = await socialSavePost(req, res, ws, Number(row.id));
      if (!postId) return;
      if (req.body?.publishNow) await socialRunPublisher({ postId, budgetMs: 35_000 });
      await socialRespondPost(res, postId);
    } catch (err) {
      console.error("[social] post update", err);
      res.status(500).json({ error: "Could not save the post." });
    }
  });

  app.post("/api/admin/social/workspaces/:ws/posts/:postId/approve", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const ws = await socialWorkspaceFor(req, res, "owner");
      if (!ws) return;
      const row = await socialPostRow(ws.id, String(req.params.postId));
      if (!row) return res.status(404).json({ error: "Post not found." });
      if (row.status !== "pending_approval") return res.status(409).json({ error: "Only posts waiting for approval can be approved." });
      // A past scheduled time publishes on the next worker run.
      await getPool().execute(
        `UPDATE social_posts SET status = 'scheduled', approved_by_admin_id = ?, approved_at = UTC_TIMESTAMP(),
                scheduled_at = COALESCE(scheduled_at, UTC_TIMESTAMP())
          WHERE id = ? AND status = 'pending_approval'`,
        [req.admin!.id, row.id],
      );
      await socialRespondPost(res, Number(row.id));
    } catch (err) {
      console.error("[social] post approve", err);
      res.status(500).json({ error: "Could not approve the post." });
    }
  });

  app.post("/api/admin/social/workspaces/:ws/posts/:postId/reject", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const ws = await socialWorkspaceFor(req, res, "owner");
      if (!ws) return;
      const row = await socialPostRow(ws.id, String(req.params.postId));
      if (!row) return res.status(404).json({ error: "Post not found." });
      if (row.status !== "pending_approval") return res.status(409).json({ error: "Only posts waiting for approval can be sent back." });
      await getPool().execute(`UPDATE social_posts SET status = 'draft' WHERE id = ?`, [row.id]);
      await socialRespondPost(res, Number(row.id));
    } catch (err) {
      console.error("[social] post reject", err);
      res.status(500).json({ error: "Could not update the post." });
    }
  });

  app.post("/api/admin/social/workspaces/:ws/posts/:postId/retry", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const ws = await socialWorkspaceFor(req, res, "editor");
      if (!ws) return;
      const row = await socialPostRow(ws.id, String(req.params.postId));
      if (!row) return res.status(404).json({ error: "Post not found." });
      if (!["failed", "partially_failed"].includes(String(row.status))) {
        return res.status(409).json({ error: "Only failed posts can be retried." });
      }
      // Only the failed targets go again; published ones are never re-sent.
      await getPool().execute(
        `UPDATE social_post_targets SET status = 'pending', attempts = 0, container_id = NULL, next_attempt_at = NULL, last_error = NULL
          WHERE post_id = ? AND status = 'failed'`,
        [row.id],
      );
      await getPool().execute(`UPDATE social_posts SET status = 'publishing' WHERE id = ?`, [row.id]);
      await socialRunPublisher({ postId: Number(row.id), budgetMs: 35_000 });
      await socialRespondPost(res, Number(row.id));
    } catch (err) {
      console.error("[social] post retry", err);
      res.status(500).json({ error: "Could not retry the post." });
    }
  });

  app.delete("/api/admin/social/workspaces/:ws/posts/:postId", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const ws = await socialWorkspaceFor(req, res, "editor");
      if (!ws) return;
      const row = await socialPostRow(ws.id, String(req.params.postId));
      if (!row) return res.status(404).json({ error: "Post not found." });
      if (row.status === "publishing") return res.status(409).json({ error: "This post is publishing right now." });
      if (["published", "partially_failed"].includes(String(row.status))) {
        // Keep the record of what went out; only stop anything still pending.
        await getPool().execute(`UPDATE social_post_targets SET status = 'canceled' WHERE post_id = ? AND status IN ('pending','failed')`, [row.id]);
        return res.json({ ok: true, archived: true });
      }
      await getPool().execute(`DELETE FROM social_post_media WHERE post_id = ?`, [row.id]);
      await getPool().execute(`DELETE FROM social_post_targets WHERE post_id = ?`, [row.id]);
      await getPool().execute(`DELETE FROM social_posts WHERE id = ?`, [row.id]);
      res.json({ ok: true });
    } catch (err) {
      console.error("[social] post delete", err);
      res.status(500).json({ error: "Could not delete the post." });
    }
  });

  // ---------- publish worker ----------

  async function socialLog(targetId: number, step: string, ok: boolean, detail?: string) {
    await getPool()
      .execute(`INSERT INTO social_publish_log (target_id, step, ok, detail) VALUES (?,?,?,?)`, [targetId, step, ok ? 1 : 0, detail ? detail.slice(0, 1000) : null])
      .catch(() => {});
  }

  type SocialStep = { done: true; remoteId: string | null; permalink: string | null } | { done: false; containerId: string; recheckSec: number };

  /** Waits for Instagram containers to finish (carousel children with video). */
  async function socialWaitIgContainers(ids: string[], token: string, maxMs: number): Promise<boolean> {
    const until = Date.now() + maxMs;
    for (;;) {
      let allDone = true;
      for (const id of ids) {
        const s = await metaGraph<{ status_code?: string }>("GET", id, { fields: "status_code" }, token);
        if (s.status_code === "ERROR" || s.status_code === "EXPIRED") throw new MetaGraphError(`Instagram could not process a carousel item (${s.status_code}).`, 400, 0, 0);
        if (s.status_code !== "FINISHED") allDone = false;
      }
      if (allDone) return true;
      if (Date.now() > until) return false;
      await new Promise((r) => setTimeout(r, 4000));
    }
  }

  async function socialFacebookPermalink(id: string, token: string): Promise<string | null> {
    try {
      const r = await metaGraph<{ permalink_url?: string }>("GET", id, { fields: "permalink_url" }, token);
      return r.permalink_url || null;
    } catch {
      return null;
    }
  }

  async function socialPublishFacebook(t: RowDataPacket, media: RowDataPacket[], token: string): Promise<SocialStep> {
    const page = String(t.external_id);
    const caption = String(t.caption || "");
    const type = String(t.post_type);
    const one = media[0];
    const done = async (id: string | undefined | null): Promise<SocialStep> => ({
      done: true,
      remoteId: id || null,
      permalink: id ? await socialFacebookPermalink(id, token) : null,
    });
    if (type === "post") {
      if (!one) {
        const r = await metaGraph<{ id: string }>("POST", `${page}/feed`, { message: caption || undefined, link: t.link_url || undefined }, token);
        return done(r.id);
      }
      if (one.kind === "image") {
        const r = await metaGraph<{ id: string; post_id?: string }>("POST", `${page}/photos`, { url: one.url, message: caption || undefined }, token);
        return done(r.post_id || r.id);
      }
      const r = await metaGraph<{ id: string }>("POST", `${page}/videos`, { file_url: one.url, description: caption || undefined }, token);
      return done(r.id);
    }
    if (type === "carousel") {
      const ids: string[] = [];
      for (const m of media) {
        const r = await metaGraph<{ id: string }>("POST", `${page}/photos`, { url: m.url, published: false }, token);
        ids.push(r.id);
      }
      const r = await metaGraph<{ id: string }>(
        "POST",
        `${page}/feed`,
        { message: caption || undefined, attached_media: JSON.stringify(ids.map((media_fbid) => ({ media_fbid }))) },
        token,
      );
      return done(r.id);
    }
    if (type === "reel" || (type === "story" && one?.kind === "video")) {
      const edge = type === "reel" ? "video_reels" : "video_stories";
      let videoId = t.container_id ? String(t.container_id) : "";
      if (!videoId) {
        const s = await metaGraph<{ video_id: string }>("POST", `${page}/${edge}`, { upload_phase: "start" }, token);
        videoId = s.video_id;
        await getPool().execute(`UPDATE social_post_targets SET container_id = ? WHERE id = ?`, [videoId, t.target_id]);
        await metaRuploadFromUrl(videoId, String(one.url), token);
      }
      const fin = await metaGraph<{ success?: boolean; post_id?: string }>(
        "POST",
        `${page}/${edge}`,
        type === "reel"
          ? { upload_phase: "finish", video_id: videoId, video_state: "PUBLISHED", description: caption || undefined }
          : { upload_phase: "finish", video_id: videoId },
        token,
      );
      return done(fin.post_id || videoId);
    }
    if (type === "story") {
      const photo = await metaGraph<{ id: string }>("POST", `${page}/photos`, { url: one.url, published: false }, token);
      const r = await metaGraph<{ post_id?: string; id?: string }>("POST", `${page}/photo_stories`, { photo_id: photo.id }, token);
      return { done: true, remoteId: r.post_id || r.id || null, permalink: null };
    }
    throw new MetaGraphError(`Unsupported post type ${type} for Facebook.`, 400, 0, 0);
  }

  async function socialPublishInstagram(t: RowDataPacket, media: RowDataPacket[], token: string): Promise<SocialStep> {
    const ig = String(t.external_id);
    const type = String(t.post_type);
    const caption = String(t.caption || "") || undefined;
    let container = t.container_id ? String(t.container_id) : "";

    if (!container) {
      const limit = await metaGraph<{ data?: { quota_usage?: number; config?: { quota_total?: number } }[] }>(
        "GET",
        `${ig}/content_publishing_limit`,
        { fields: "quota_usage,config" },
        token,
      ).catch(() => null);
      const l = limit?.data?.[0];
      if (l?.config?.quota_total && (l.quota_usage || 0) >= l.config.quota_total) {
        throw new MetaGraphError("Instagram daily publishing limit reached; will retry later.", 429, 4, 0);
      }
      const one = media[0];
      let params: Record<string, string | boolean | undefined>;
      if (type === "post") params = { image_url: one.url, caption };
      else if (type === "reel") params = { media_type: "REELS", video_url: one.url, caption, share_to_feed: true };
      else if (type === "story") params = one.kind === "video" ? { media_type: "STORIES", video_url: one.url } : { media_type: "STORIES", image_url: one.url };
      else {
        const children: string[] = [];
        for (const m of media) {
          const c = await metaGraph<{ id: string }>(
            "POST",
            `${ig}/media`,
            m.kind === "video" ? { media_type: "VIDEO", video_url: m.url, is_carousel_item: true } : { image_url: m.url, is_carousel_item: true },
            token,
          );
          children.push(c.id);
        }
        if (media.some((m) => m.kind === "video") && !(await socialWaitIgContainers(children, token, 20_000))) {
          throw new MetaGraphError("Instagram is still processing carousel videos; will retry.", 503, 9007, 0);
        }
        params = { media_type: "CAROUSEL", children: children.join(","), caption };
      }
      const c = await metaGraph<{ id: string }>("POST", `${ig}/media`, params, token);
      container = c.id;
      await getPool().execute(`UPDATE social_post_targets SET container_id = ?, status = 'processing' WHERE id = ?`, [container, t.target_id]);
    }

    const st = await metaGraph<{ status_code?: string }>("GET", container, { fields: "status_code" }, token);
    if (st.status_code === "IN_PROGRESS") return { done: false, containerId: container, recheckSec: 30 };
    if (st.status_code === "ERROR" || st.status_code === "EXPIRED") {
      await getPool().execute(`UPDATE social_post_targets SET container_id = NULL WHERE id = ?`, [t.target_id]);
      throw new MetaGraphError(`Instagram could not process the media (${st.status_code}). Check format and size.`, 400, 0, 0);
    }
    if (st.status_code === "PUBLISHED") return { done: true, remoteId: null, permalink: null };
    const pub = await metaGraph<{ id: string }>("POST", `${ig}/media_publish`, { creation_id: container }, token);
    const link = await metaGraph<{ permalink?: string }>("GET", pub.id, { fields: "permalink" }, token).catch(() => ({ permalink: undefined }));
    return { done: true, remoteId: pub.id, permalink: link.permalink || null };
  }

  /** Advances one claimed target by one step and stores the outcome. */
  async function socialAdvanceTarget(t: RowDataPacket): Promise<void> {
    const targetId = Number(t.target_id);
    const [media] = await getPool().query<RowDataPacket[]>(`SELECT * FROM social_post_media WHERE post_id = ? ORDER BY position`, [t.post_id]);
    try {
      if (t.account_status !== "active") throw new MetaGraphError("The account needs to be reconnected.", 401, 190, 0);
      const token = socialOpen(t.token_enc, t.token_key_id);
      if (!token) throw new MetaGraphError("The account needs to be reconnected.", 401, 190, 0);
      const step = t.network === "instagram" ? await socialPublishInstagram(t, media, token) : await socialPublishFacebook(t, media, token);
      if (!("containerId" in step)) {
        await getPool().execute(
          `UPDATE social_post_targets SET status = 'published', remote_id = ?, permalink = ?, published_at = UTC_TIMESTAMP(),
                  last_error = NULL, locked_until = NULL WHERE id = ?`,
          [step.remoteId, step.permalink, targetId],
        );
        await socialLog(targetId, "published", true, step.remoteId || undefined);
      } else {
        // Media still processing 2 hours after the publish time is treated as stuck.
        const age = Date.now() - new Date(t.scheduled_at || Date.now()).getTime();
        if (age > 2 * 60 * 60 * 1000) throw new MetaGraphError("Instagram took too long to process the media.", 408, 0, 0);
        await getPool().execute(
          `UPDATE social_post_targets SET status = 'processing', container_id = ?, locked_until = NULL,
                  next_attempt_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND) WHERE id = ?`,
          [step.containerId, step.recheckSec, targetId],
        );
      }
    } catch (err) {
      const e = err instanceof MetaGraphError ? err : new MetaGraphError(err instanceof Error ? err.message : "Unknown error", 0, 0, 0);
      const cls = socialClassifyGraphError(e);
      const attempts = Number(t.attempts || 0) + 1;
      const giveUp = !cls.retryable || attempts >= SOCIAL_MAX_ATTEMPTS;
      await getPool().execute(
        `UPDATE social_post_targets SET attempts = ?, last_error = ?, locked_until = NULL,
                status = ?, next_attempt_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND) WHERE id = ?`,
        [attempts, e.message.slice(0, 500), giveUp ? "failed" : t.container_id ? "processing" : "pending", socialBackoffSeconds(attempts), targetId],
      );
      if (cls.reconnect) {
        await getPool().execute(
          `UPDATE social_accounts SET status = 'reconnect_required', last_error = ? WHERE id = ?`,
          [e.message.slice(0, 500), t.account_id],
        );
      }
      await socialLog(targetId, giveUp ? "failed" : "retry", false, `${e.code || e.httpStatus}: ${e.message}`);
    }
  }

  async function socialRollupPost(postId: number) {
    const [rows] = await getPool().query<RowDataPacket[]>(`SELECT status FROM social_post_targets WHERE post_id = ?`, [postId]);
    const status = socialRollupStatus(rows.map((r) => String(r.status)));
    await getPool().execute(`UPDATE social_posts SET status = ? WHERE id = ? AND status = 'publishing'`, [status, postId]);
  }

  /** Moves due posts to publishing and advances due targets within a time budget. */
  async function socialRunPublisher(opts: { postId?: number; budgetMs: number }): Promise<{ advanced: number }> {
    const started = Date.now();
    await getPool().execute(
      `UPDATE social_posts SET status = 'publishing'
        WHERE status = 'scheduled' AND scheduled_at <= UTC_TIMESTAMP() ${opts.postId ? "AND id = ?" : ""}`,
      opts.postId ? [opts.postId] : [],
    );
    let advanced = 0;
    const touched = new Set<number>();
    while (Date.now() - started < opts.budgetMs) {
      const [due] = await getPool().query<RowDataPacket[]>(
        `SELECT t.id AS target_id, t.post_id, t.account_id, t.status AS target_status, t.container_id, t.attempts,
                p.post_type, p.scheduled_at, p.caption, p.link_url,
                a.network, a.external_id, a.token_enc, a.token_key_id, a.status AS account_status
           FROM social_post_targets t
           JOIN social_posts p ON p.id = t.post_id
           JOIN social_accounts a ON a.id = t.account_id
          WHERE p.status = 'publishing' AND t.status IN ('pending','processing')
            AND (t.next_attempt_at IS NULL OR t.next_attempt_at <= UTC_TIMESTAMP())
            AND (t.locked_until IS NULL OR t.locked_until < UTC_TIMESTAMP())
            ${opts.postId ? "AND t.post_id = ?" : ""}
          ORDER BY t.next_attempt_at IS NULL DESC, t.next_attempt_at, t.id
          LIMIT 5`,
        opts.postId ? [opts.postId] : [],
      );
      if (!due.length) break;
      let claimedAny = false;
      for (const t of due) {
        if (Date.now() - started >= opts.budgetMs) break;
        // Claim: only one worker (cron or "publish now") may run a target at a time.
        const [claim] = await getPool().execute<ResultSetHeader>(
          `UPDATE social_post_targets SET locked_until = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 3 MINUTE)
            WHERE id = ? AND (locked_until IS NULL OR locked_until < UTC_TIMESTAMP())`,
          [t.target_id],
        );
        if (claim.affectedRows !== 1) continue;
        claimedAny = true;
        await socialAdvanceTarget(t);
        touched.add(Number(t.post_id));
        advanced++;
      }
      if (!claimedAny) break;
    }
    for (const id of touched) await socialRollupPost(id);
    return { advanced };
  }

  /** Daily token check per account: flags accounts whose access was revoked. */
  async function socialCheckAccounts(limit: number): Promise<number> {
    const [rows] = await getPool().query<RowDataPacket[]>(
      `SELECT * FROM social_accounts
        WHERE status = 'active' AND (last_checked_at IS NULL OR last_checked_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY))
        ORDER BY last_checked_at LIMIT ?`,
      [limit],
    );
    for (const a of rows) {
      try {
        const token = socialOpen(a.token_enc, a.token_key_id);
        if (!token) throw new MetaGraphError("Token missing.", 401, 190, 0);
        await metaGraph("GET", String(a.external_id), { fields: "id" }, token);
        await getPool().execute(`UPDATE social_accounts SET last_checked_at = UTC_TIMESTAMP(), last_error = NULL WHERE id = ?`, [a.id]);
      } catch (err) {
        const e = err instanceof MetaGraphError ? err : new MetaGraphError("Unknown error", 0, 0, 0);
        const reconnect = socialClassifyGraphError(e).reconnect;
        await getPool().execute(
          `UPDATE social_accounts SET last_checked_at = UTC_TIMESTAMP(), last_error = ?, status = IF(?, 'reconnect_required', status) WHERE id = ?`,
          [e.message.slice(0, 500), reconnect ? 1 : 0, a.id],
        );
      }
    }
    return rows.length;
  }

  const handleSocialPublish = async (req: Request, res: Response) => {
    try {
      if (!assertCronAuthorized(req, res)) return;
      if (!socialMetaApp() || !socialCrypto()) return res.json({ ok: true, skipped: "social_not_configured" });
      const out = await socialRunPublisher({ budgetMs: 45_000 });
      const checked = await socialCheckAccounts(3);
      return res.json({ ok: true, ...out, accountsChecked: checked });
    } catch (err) {
      console.error("[cron] social-publish", err);
      return res.status(500).json({ error: "Social publish failed." });
    } finally {
      await releasePool();
    }
  };

  app.get("/api/cron/social-publish", handleSocialPublish);
  app.post("/api/cron/social-publish", handleSocialPublish);

```

## 8. API wiring

Type imports added to `api/index.ts`:

```ts
import type {
  SocialAccount, SocialAccountStatus, SocialAccountsResponse, SocialConnectUrlResponse,
  SocialMediaTokenResponse, SocialMemberRole, SocialNetwork, SocialPost, SocialPostResponse,
  SocialPostStatus, SocialPostType, SocialPostsResponse, SocialStatusResponse, SocialTargetStatus,
  SocialWorkspace, SocialWorkspacesResponse,
} from "../shared/api";
```

`vercel.json` crons:

```json
{ "path": "/api/cron/social-publish", "schedule": "* * * * *" }
```

## 9. Swagger additions

```diff
diff --git a/api/swagger.yaml b/api/swagger.yaml
index 076932d..a614847 100644
--- a/api/swagger.yaml
+++ b/api/swagger.yaml
@@ -35,6 +35,8 @@ tags:
       by the Mac agent through MCP `hub_*` tools and delivered by HMAC-signed webhooks
       (`X-Gomez-Signature: t=<unix>,v1=<hex hmac_sha256(secret, t + "." + rawBody)>`).
       Errors: `{ error, code }`. Returns 503 `hub_not_configured` until HUB_KEYS_JSON is set.
+  - name: Social
+    description: Social module — Meta (Facebook Pages + Instagram) connect, posts, scheduling and publishing
   - name: Report Hub Admin
     description: Platform-owner management of hub apps, keys, jobs and agents
 
@@ -799,6 +801,244 @@ paths:
         "200": { description: OK }
         "401": { description: Unauthorized }
 
+  /cron/social-publish:
+    get:
+      tags: [Cron]
+      summary: Social publish worker (every minute) — publishes due posts to Facebook/Instagram, polls media processing, checks account tokens
+      security: []
+      parameters:
+        - in: header
+          name: Authorization
+          schema: { type: string }
+          description: "Bearer CRON_SECRET (or x-cron-secret)"
+      responses:
+        "200": { description: "OK (or skipped: social_not_configured)" }
+        "401": { description: Unauthorized }
+    post:
+      tags: [Cron]
+      summary: Same as GET (Vercel Cron compatible)
+      security: []
+      responses:
+        "200": { description: OK }
+        "401": { description: Unauthorized }
+
+  # ---------------- Social (Meta) ----------------
+  /admin/social/status:
+    get:
+      tags: [Social]
+      summary: Which server settings are configured (Meta app, token encryption, Blob)
+      responses:
+        "200":
+          description: OK
+          content:
+            application/json:
+              schema:
+                type: object
+                properties:
+                  metaConfigured: { type: boolean }
+                  encryptionConfigured: { type: boolean }
+                  blobConfigured: { type: boolean }
+                  graphVersion: { type: string, example: v24.0 }
+        "401": { description: Unauthorized }
+  /admin/social/workspaces:
+    get:
+      tags: [Social]
+      summary: Workspaces (client brands) the admin can use — platform owners see all
+      responses:
+        "200":
+          description: OK
+          content:
+            application/json:
+              schema:
+                type: object
+                properties:
+                  workspaces: { type: array, items: { $ref: "#/components/schemas/SocialWorkspace" } }
+    post:
+      tags: [Social]
+      summary: Create a workspace; the creator becomes its owner
+      requestBody:
+        required: true
+        content:
+          application/json:
+            schema:
+              type: object
+              required: [name]
+              properties:
+                name: { type: string, maxLength: 120 }
+                requireApproval: { type: boolean, default: true }
+                timezone: { type: string, example: America/Mexico_City }
+      responses:
+        "201": { description: Created, content: { application/json: { schema: { $ref: "#/components/schemas/SocialWorkspace" } } } }
+        "400": { description: Invalid input }
+  /admin/social/workspaces/{ws}:
+    patch:
+      tags: [Social]
+      summary: Update name, approval rule or timezone (owner)
+      parameters: [{ $ref: "#/components/parameters/SocialWs" }]
+      requestBody:
+        content:
+          application/json:
+            schema:
+              type: object
+              properties:
+                name: { type: string }
+                requireApproval: { type: boolean }
+                timezone: { type: string }
+      responses:
+        "200": { description: OK }
+        "403": { description: Not an owner }
+        "404": { description: Not found }
+  /admin/social/workspaces/{ws}/accounts:
+    get:
+      tags: [Social]
+      summary: Connected Facebook Pages and Instagram accounts
+      parameters: [{ $ref: "#/components/parameters/SocialWs" }]
+      responses:
+        "200":
+          description: OK
+          content:
+            application/json:
+              schema:
+                type: object
+                properties:
+                  accounts: { type: array, items: { $ref: "#/components/schemas/SocialAccount" } }
+  /admin/social/workspaces/{ws}/accounts/{accountId}:
+    delete:
+      tags: [Social]
+      summary: Disconnect an account (owner) — deletes its token and cancels its pending publishes
+      parameters:
+        - { $ref: "#/components/parameters/SocialWs" }
+        - { in: path, name: accountId, required: true, schema: { type: string } }
+      responses:
+        "200": { description: OK }
+        "404": { description: Not found }
+  /admin/social/workspaces/{ws}/meta/connect-url:
+    get:
+      tags: [Social]
+      summary: Facebook Login URL for the "Connect Meta" button (owner). State is HMAC-signed and expires in 15 min.
+      parameters: [{ $ref: "#/components/parameters/SocialWs" }]
+      responses:
+        "200": { description: OK, content: { application/json: { schema: { type: object, properties: { url: { type: string } } } } } }
+        "503": { description: META_APP_ID/META_APP_SECRET or SOCIAL_KEYS_JSON missing }
+  /social/meta/callback:
+    get:
+      tags: [Social]
+      summary: OAuth redirect from Meta. Stores every Page and linked Instagram account (encrypted Page tokens) and redirects to /admin/social.
+      parameters:
+        - { in: query, name: code, schema: { type: string } }
+        - { in: query, name: state, schema: { type: string } }
+        - { in: query, name: error, schema: { type: string } }
+      responses:
+        "302": { description: "Redirect to /admin/social?ws=…&connected=N or ?connectError=…" }
+        "401": { description: No admin session }
+  /admin/social/workspaces/{ws}/media/token:
+    post:
+      tags: [Social]
+      summary: Short-lived Vercel Blob client token so the browser uploads media directly (images ≤ 8 MB JPEG/PNG, videos ≤ 300 MB MP4/MOV)
+      parameters: [{ $ref: "#/components/parameters/SocialWs" }]
+      requestBody:
+        required: true
+        content:
+          application/json:
+            schema:
+              type: object
+              required: [filename, contentType, size]
+              properties:
+                filename: { type: string }
+                contentType: { type: string, example: image/jpeg }
+                size: { type: integer }
+      responses:
+        "200":
+          description: OK
+          content:
+            application/json:
+              schema:
+                type: object
+                properties:
+                  token: { type: string }
+                  pathname: { type: string }
+                  kind: { type: string, enum: [image, video] }
+        "400": { description: Unsupported type or too large }
+  /admin/social/workspaces/{ws}/posts:
+    get:
+      tags: [Social]
+      summary: Posts (latest 200), optionally filtered by status
+      parameters:
+        - { $ref: "#/components/parameters/SocialWs" }
+        - { in: query, name: status, schema: { type: string } }
+      responses:
+        "200":
+          description: OK
+          content:
+            application/json:
+              schema:
+                type: object
+                properties:
+                  posts: { type: array, items: { $ref: "#/components/schemas/SocialPost" } }
+    post:
+      tags: [Social]
+      summary: |
+        Create a post. Draft when saveAsDraft or no time; `pending_approval` when the workspace requires
+        approval and the author is not an owner; otherwise `scheduled`. publishNow publishes immediately.
+      parameters: [{ $ref: "#/components/parameters/SocialWs" }]
+      requestBody:
+        required: true
+        content: { application/json: { schema: { $ref: "#/components/schemas/SocialUpsertPost" } } }
+      responses:
+        "201": { description: Created, content: { application/json: { schema: { type: object, properties: { post: { $ref: "#/components/schemas/SocialPost" } } } } } }
+        "400": { description: "Validation error (Meta rules per network, e.g. Instagram JPEG only, carousel 2–10)" }
+  /admin/social/workspaces/{ws}/posts/{postId}:
+    put:
+      tags: [Social]
+      summary: Replace a draft / pending / scheduled / failed post
+      parameters:
+        - { $ref: "#/components/parameters/SocialWs" }
+        - { $ref: "#/components/parameters/SocialPostId" }
+      requestBody:
+        required: true
+        content: { application/json: { schema: { $ref: "#/components/schemas/SocialUpsertPost" } } }
+      responses:
+        "200": { description: OK }
+        "409": { description: Already publishing or published }
+    delete:
+      tags: [Social]
+      summary: Delete a post (published posts are kept and only their pending targets canceled)
+      parameters:
+        - { $ref: "#/components/parameters/SocialWs" }
+        - { $ref: "#/components/parameters/SocialPostId" }
+      responses:
+        "200": { description: OK }
+        "409": { description: Publishing right now }
+  /admin/social/workspaces/{ws}/posts/{postId}/approve:
+    post:
+      tags: [Social]
+      summary: Approve a pending post (owner) — it becomes scheduled
+      parameters:
+        - { $ref: "#/components/parameters/SocialWs" }
+        - { $ref: "#/components/parameters/SocialPostId" }
+      responses:
+        "200": { description: OK }
+        "409": { description: Not pending approval }
+  /admin/social/workspaces/{ws}/posts/{postId}/reject:
+    post:
+      tags: [Social]
+      summary: Send a pending post back to draft (owner)
+      parameters:
+        - { $ref: "#/components/parameters/SocialWs" }
+        - { $ref: "#/components/parameters/SocialPostId" }
+      responses:
+        "200": { description: OK }
+  /admin/social/workspaces/{ws}/posts/{postId}/retry:
+    post:
+      tags: [Social]
+      summary: Retry only the failed accounts of a failed / partially failed post
+      parameters:
+        - { $ref: "#/components/parameters/SocialWs" }
+        - { $ref: "#/components/parameters/SocialPostId" }
+      responses:
+        "200": { description: OK }
+        "409": { description: Not failed }
+
   # ---------------- Report Hub (consumer API) ----------------
   /hub/v1/status:
     get:
@@ -1115,7 +1355,77 @@ components:
               error: { type: string }
               code: { type: string, example: invalid_vin }
               details: { type: array, items: { type: string } }
+  parameters:
+    SocialWs: { in: path, name: ws, required: true, schema: { type: string }, description: Workspace public id }
+    SocialPostId: { in: path, name: postId, required: true, schema: { type: string } }
   schemas:
+    SocialWorkspace:
+      type: object
+      properties:
+        id: { type: string }
+        name: { type: string }
+        requireApproval: { type: boolean }
+        timezone: { type: string }
+        myRole: { type: string, enum: [owner, editor, viewer] }
+        accountCount: { type: integer }
+        createdAt: { type: string, format: date-time }
+    SocialAccount:
+      type: object
+      properties:
+        id: { type: string }
+        network: { type: string, enum: [facebook, instagram] }
+        externalId: { type: string }
+        name: { type: string }
+        username: { type: string, nullable: true }
+        pictureUrl: { type: string, nullable: true }
+        status: { type: string, enum: [active, reconnect_required, disconnected] }
+        lastError: { type: string, nullable: true }
+        tokenExpiresAt: { type: string, nullable: true }
+        lastCheckedAt: { type: string, nullable: true }
+    SocialMediaItem:
+      type: object
+      required: [kind, url]
+      properties:
+        kind: { type: string, enum: [image, video] }
+        url: { type: string, description: Public https URL }
+        mimeType: { type: string, nullable: true }
+    SocialUpsertPost:
+      type: object
+      required: [postType, accountIds]
+      properties:
+        postType: { type: string, enum: [post, carousel, reel, story] }
+        caption: { type: string }
+        linkUrl: { type: string, nullable: true, description: Facebook text posts only }
+        media: { type: array, maxItems: 10, items: { $ref: "#/components/schemas/SocialMediaItem" } }
+        accountIds: { type: array, items: { type: string } }
+        scheduledAt: { type: string, format: date-time, nullable: true }
+        publishNow: { type: boolean }
+        saveAsDraft: { type: boolean }
+    SocialPost:
+      type: object
+      properties:
+        id: { type: string }
+        postType: { type: string, enum: [post, carousel, reel, story] }
+        caption: { type: string }
+        linkUrl: { type: string, nullable: true }
+        status: { type: string, enum: [draft, pending_approval, scheduled, publishing, published, partially_failed, failed, canceled] }
+        scheduledAt: { type: string, nullable: true }
+        media: { type: array, items: { $ref: "#/components/schemas/SocialMediaItem" } }
+        targets:
+          type: array
+          items:
+            type: object
+            properties:
+              accountId: { type: string }
+              network: { type: string }
+              accountName: { type: string }
+              status: { type: string, enum: [pending, processing, published, failed, canceled] }
+              permalink: { type: string, nullable: true }
+              lastError: { type: string, nullable: true }
+              attempts: { type: integer }
+              publishedAt: { type: string, nullable: true }
+        createdAt: { type: string }
+        approvedAt: { type: string, nullable: true }
     HubJobStatus:
       type: string
       enum: [queued, claimed, completed, failed, cancelled, expired]
```

## 10. Redux slice

`client/store/slices/socialSlice.ts`

```ts
import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { api, formatAxiosError } from "@/lib/api";
import type {
  SocialAccount,
  SocialAccountsResponse,
  SocialConnectUrlResponse,
  SocialCreateWorkspaceRequest,
  SocialMediaItem,
  SocialMediaTokenResponse,
  SocialPost,
  SocialPostResponse,
  SocialPostsResponse,
  SocialStatusResponse,
  SocialUpdateWorkspaceRequest,
  SocialUpsertPostRequest,
  SocialWorkspace,
  SocialWorkspacesResponse,
} from "@shared/api";

interface SocialState {
  status: SocialStatusResponse | null;
  workspaces: SocialWorkspace[];
  activeWorkspaceId: string | null;
  accounts: SocialAccount[];
  posts: SocialPost[];
  loading: boolean;
  saving: boolean;
  uploading: number;
  error: string | null;
}

const initialState: SocialState = {
  status: null,
  workspaces: [],
  activeWorkspaceId: null,
  accounts: [],
  posts: [],
  loading: false,
  saving: false,
  uploading: 0,
  error: null,
};

type Rej = { rejectValue: string };

export const fetchSocialStatus = createAsyncThunk<SocialStatusResponse, void, Rej>("social/status", async (_, { rejectWithValue }) => {
  try {
    return (await api.get<SocialStatusResponse>("/admin/social/status")).data;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load social settings"));
  }
});

export const fetchSocialWorkspaces = createAsyncThunk<SocialWorkspace[], void, Rej>("social/workspaces", async (_, { rejectWithValue }) => {
  try {
    return (await api.get<SocialWorkspacesResponse>("/admin/social/workspaces")).data.workspaces;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load workspaces"));
  }
});

export const createSocialWorkspace = createAsyncThunk<SocialWorkspace, SocialCreateWorkspaceRequest, Rej>(
  "social/createWorkspace",
  async (body, { rejectWithValue }) => {
    try {
      return (await api.post<SocialWorkspace>("/admin/social/workspaces", body)).data;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not create the workspace"));
    }
  },
);

export const updateSocialWorkspace = createAsyncThunk<
  { id: string; changes: SocialUpdateWorkspaceRequest },
  { id: string; changes: SocialUpdateWorkspaceRequest },
  Rej
>("social/updateWorkspace", async ({ id, changes }, { rejectWithValue }) => {
  try {
    await api.patch(`/admin/social/workspaces/${id}`, changes);
    return { id, changes };
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not update the workspace"));
  }
});

export const fetchSocialAccounts = createAsyncThunk<SocialAccount[], string, Rej>("social/accounts", async (ws, { rejectWithValue }) => {
  try {
    return (await api.get<SocialAccountsResponse>(`/admin/social/workspaces/${ws}/accounts`)).data.accounts;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load accounts"));
  }
});

export const disconnectSocialAccount = createAsyncThunk<string, { ws: string; accountId: string }, Rej>(
  "social/disconnect",
  async ({ ws, accountId }, { rejectWithValue }) => {
    try {
      await api.delete(`/admin/social/workspaces/${ws}/accounts/${accountId}`);
      return accountId;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not disconnect the account"));
    }
  },
);

/** Gets the Facebook Login URL; the page then navigates the browser to it. */
export const fetchMetaConnectUrl = createAsyncThunk<string, string, Rej>("social/connectUrl", async (ws, { rejectWithValue }) => {
  try {
    return (await api.get<SocialConnectUrlResponse>(`/admin/social/workspaces/${ws}/meta/connect-url`)).data.url;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not start the Meta connection"));
  }
});

export const fetchSocialPosts = createAsyncThunk<SocialPost[], string, Rej>("social/posts", async (ws, { rejectWithValue }) => {
  try {
    return (await api.get<SocialPostsResponse>(`/admin/social/workspaces/${ws}/posts`)).data.posts;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not load posts"));
  }
});

/** Uploads a file straight from the browser to Vercel Blob with a server-issued client token. */
export const uploadSocialMedia = createAsyncThunk<SocialMediaItem, { ws: string; file: File }, Rej>(
  "social/upload",
  async ({ ws, file }, { rejectWithValue }) => {
    try {
      const { data } = await api.post<SocialMediaTokenResponse>(`/admin/social/workspaces/${ws}/media/token`, {
        filename: file.name,
        contentType: file.type,
        size: file.size,
      });
      const { put } = await import("@vercel/blob/client");
      const blob = await put(data.pathname, file, {
        access: "public",
        token: data.token,
        contentType: file.type,
        multipart: file.size > 20 * 1024 * 1024,
      });
      return { kind: data.kind, url: blob.url, mimeType: file.type };
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Upload failed"));
    }
  },
);

export const saveSocialPost = createAsyncThunk<SocialPost, { ws: string; postId?: string; body: SocialUpsertPostRequest }, Rej>(
  "social/savePost",
  async ({ ws, postId, body }, { rejectWithValue }) => {
    try {
      const url = `/admin/social/workspaces/${ws}/posts${postId ? `/${postId}` : ""}`;
      const { data } = postId ? await api.put<SocialPostResponse>(url, body) : await api.post<SocialPostResponse>(url, body);
      return data.post;
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not save the post"));
    }
  },
);

export const socialPostAction = createAsyncThunk<
  SocialPost,
  { ws: string; postId: string; action: "approve" | "reject" | "retry" },
  Rej
>("social/postAction", async ({ ws, postId, action }, { rejectWithValue }) => {
  try {
    return (await api.post<SocialPostResponse>(`/admin/social/workspaces/${ws}/posts/${postId}/${action}`)).data.post;
  } catch (e) {
    return rejectWithValue(formatAxiosError(e, "Could not update the post"));
  }
});

export const deleteSocialPost = createAsyncThunk<{ postId: string; archived: boolean }, { ws: string; postId: string }, Rej>(
  "social/deletePost",
  async ({ ws, postId }, { rejectWithValue }) => {
    try {
      const { data } = await api.delete<{ ok: boolean; archived?: boolean }>(`/admin/social/workspaces/${ws}/posts/${postId}`);
      return { postId, archived: !!data.archived };
    } catch (e) {
      return rejectWithValue(formatAxiosError(e, "Could not delete the post"));
    }
  },
);

function upsertPost(list: SocialPost[], post: SocialPost): SocialPost[] {
  const i = list.findIndex((p) => p.id === post.id);
  if (i === -1) return [post, ...list];
  const next = list.slice();
  next[i] = post;
  return next;
}

const socialSlice = createSlice({
  name: "social",
  initialState,
  reducers: {
    setActiveWorkspace(state, action: { payload: string | null }) {
      state.activeWorkspaceId = action.payload;
      state.accounts = [];
      state.posts = [];
    },
    clearSocialError(state) {
      state.error = null;
    },
  },
  extraReducers: (b) => {
    const fail = (state: SocialState, action: { payload?: string; error: { message?: string } }) => {
      state.loading = false;
      state.saving = false;
      state.error = action.payload || action.error.message || "Something went wrong";
    };
    b.addCase(fetchSocialStatus.fulfilled, (s, a) => {
      s.status = a.payload;
    })
      .addCase(fetchSocialWorkspaces.pending, (s) => {
        s.loading = true;
      })
      .addCase(fetchSocialWorkspaces.fulfilled, (s, a) => {
        s.loading = false;
        s.workspaces = a.payload;
        if (!s.activeWorkspaceId || !a.payload.some((w) => w.id === s.activeWorkspaceId)) {
          s.activeWorkspaceId = a.payload[0]?.id ?? null;
        }
      })
      .addCase(fetchSocialWorkspaces.rejected, fail)
      .addCase(createSocialWorkspace.pending, (s) => {
        s.saving = true;
      })
      .addCase(createSocialWorkspace.fulfilled, (s, a) => {
        s.saving = false;
        s.workspaces = [...s.workspaces, a.payload].sort((x, y) => x.name.localeCompare(y.name));
        s.activeWorkspaceId = a.payload.id;
        s.accounts = [];
        s.posts = [];
      })
      .addCase(createSocialWorkspace.rejected, fail)
      .addCase(updateSocialWorkspace.fulfilled, (s, a) => {
        const w = s.workspaces.find((x) => x.id === a.payload.id);
        if (w) Object.assign(w, a.payload.changes);
      })
      .addCase(updateSocialWorkspace.rejected, fail)
      .addCase(fetchSocialAccounts.fulfilled, (s, a) => {
        s.accounts = a.payload;
      })
      .addCase(fetchSocialAccounts.rejected, fail)
      .addCase(disconnectSocialAccount.fulfilled, (s, a) => {
        s.accounts = s.accounts.filter((x) => x.id !== a.payload);
      })
      .addCase(disconnectSocialAccount.rejected, fail)
      .addCase(fetchMetaConnectUrl.rejected, fail)
      .addCase(fetchSocialPosts.pending, (s) => {
        s.loading = true;
      })
      .addCase(fetchSocialPosts.fulfilled, (s, a) => {
        s.loading = false;
        s.posts = a.payload;
      })
      .addCase(fetchSocialPosts.rejected, fail)
      .addCase(uploadSocialMedia.pending, (s) => {
        s.uploading += 1;
      })
      .addCase(uploadSocialMedia.fulfilled, (s) => {
        s.uploading = Math.max(0, s.uploading - 1);
      })
      .addCase(uploadSocialMedia.rejected, (s, a) => {
        s.uploading = Math.max(0, s.uploading - 1);
        s.error = a.payload || "Upload failed";
      })
      .addCase(saveSocialPost.pending, (s) => {
        s.saving = true;
        s.error = null;
      })
      .addCase(saveSocialPost.fulfilled, (s, a) => {
        s.saving = false;
        s.posts = upsertPost(s.posts, a.payload);
      })
      .addCase(saveSocialPost.rejected, fail)
      .addCase(socialPostAction.pending, (s) => {
        s.saving = true;
      })
      .addCase(socialPostAction.fulfilled, (s, a) => {
        s.saving = false;
        s.posts = upsertPost(s.posts, a.payload);
      })
      .addCase(socialPostAction.rejected, fail)
      .addCase(deleteSocialPost.fulfilled, (s, a) => {
        if (!a.payload.archived) s.posts = s.posts.filter((p) => p.id !== a.payload.postId);
      })
      .addCase(deleteSocialPost.rejected, fail);
  },
});

export const { setActiveWorkspace, clearSocialError } = socialSlice.actions;
export default socialSlice.reducer;
```

## 11. Admin page

`client/pages/admin/Social.tsx`

```tsx
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  ImagePlus,
  Link2,
  Loader2,
  Megaphone,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import PageMeta from "@/components/PageMeta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  clearSocialError,
  createSocialWorkspace,
  deleteSocialPost,
  disconnectSocialAccount,
  fetchMetaConnectUrl,
  fetchSocialAccounts,
  fetchSocialPosts,
  fetchSocialStatus,
  fetchSocialWorkspaces,
  saveSocialPost,
  setActiveWorkspace,
  socialPostAction,
  updateSocialWorkspace,
  uploadSocialMedia,
} from "@/store/slices/socialSlice";
import type { SocialMediaItem, SocialPost, SocialPostStatus, SocialPostType } from "@shared/api";

const POST_TYPES: SocialPostType[] = ["post", "carousel", "reel", "story"];

const STATUS_STYLE: Record<SocialPostStatus, string> = {
  draft: "border-navy/15 bg-navy/5 text-navy/70",
  pending_approval: "border-gold/50 bg-gold/15 text-navy",
  scheduled: "border-sky-200 bg-sky-50 text-sky-800",
  publishing: "border-indigo-200 bg-indigo-50 text-indigo-800",
  published: "border-emerald-200 bg-emerald-50 text-emerald-800",
  partially_failed: "border-orange-200 bg-orange-50 text-orange-800",
  failed: "border-red-200 bg-red-50 text-red-800",
  canceled: "border-navy/10 bg-white text-navy/40",
};

function Facebook({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.7 4.53-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.96.93-1.96 1.89v2.26h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07z" />
    </svg>
  );
}

function Instagram({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function NetworkIcon({ network, className = "h-4 w-4" }: { network: string; className?: string }) {
  return network === "instagram" ? <Instagram className={className} /> : <Facebook className={className} />;
}

/** "2026-12-22T10:30" in the browser's local time for <input type="datetime-local">. */
function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fmt(iso: string | null, lang: string): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(lang === "es" ? "es-MX" : "en-US", { dateStyle: "medium", timeStyle: "short" });
}

interface ComposerState {
  postId?: string;
  postType: SocialPostType;
  caption: string;
  linkUrl: string;
  media: SocialMediaItem[];
  accountIds: string[];
  when: string;
}

const emptyComposer = (accountIds: string[]): ComposerState => ({
  postType: "post",
  caption: "",
  linkUrl: "",
  media: [],
  accountIds,
  when: toLocalInput(new Date(Date.now() + 60 * 60 * 1000)),
});

export default function AdminSocial() {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const [params, setParams] = useSearchParams();
  const { status, workspaces, activeWorkspaceId, accounts, posts, loading, saving, uploading, error } = useAppSelector((s) => s.social);
  const ws = workspaces.find((w) => w.id === activeWorkspaceId) || null;
  const isOwner = ws?.myRole === "owner";
  const canEdit = ws?.myRole === "owner" || ws?.myRole === "editor";
  const activeAccounts = accounts.filter((a) => a.status === "active");

  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [newWsOpen, setNewWsOpen] = useState(false);
  const [newWsName, setNewWsName] = useState("");
  const [composer, setComposer] = useState<ComposerState | null>(null);
  const [connecting, setConnecting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Initial load + result of the Meta redirect (?ws=…&connected=N | ?connectError=…).
  useEffect(() => {
    dispatch(fetchSocialStatus());
    dispatch(fetchSocialWorkspaces());
    const wsParam = params.get("ws");
    if (wsParam) dispatch(setActiveWorkspace(wsParam));
    const connected = params.get("connected");
    const connectError = params.get("connectError");
    if (connected !== null) {
      setNotice(
        Number(connected) > 0
          ? { kind: "ok", text: t("social.connect.success", { count: Number(connected) }) }
          : { kind: "error", text: t("social.connect.none") },
      );
    } else if (connectError) {
      setNotice({ kind: "error", text: connectError });
    }
    if (wsParam || connected !== null || connectError) setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!activeWorkspaceId) return;
    dispatch(fetchSocialAccounts(activeWorkspaceId));
    dispatch(fetchSocialPosts(activeWorkspaceId));
  }, [activeWorkspaceId, dispatch]);

  // While something is publishing, refresh every 15 s so statuses update on their own.
  const anyPublishing = posts.some((p) => p.status === "publishing");
  useEffect(() => {
    if (!anyPublishing || !activeWorkspaceId) return;
    const id = window.setInterval(() => dispatch(fetchSocialPosts(activeWorkspaceId)), 15_000);
    return () => window.clearInterval(id);
  }, [anyPublishing, activeWorkspaceId, dispatch]);

  const notConfigured = status && (!status.metaConfigured || !status.encryptionConfigured || !status.blobConfigured);

  async function connectMeta() {
    if (!ws) return;
    setConnecting(true);
    const r = await dispatch(fetchMetaConnectUrl(ws.id));
    if (fetchMetaConnectUrl.fulfilled.match(r)) window.location.href = r.payload;
    else setConnecting(false);
  }

  async function createWs() {
    const name = newWsName.trim();
    if (!name) return;
    const r = await dispatch(createSocialWorkspace({ name, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }));
    if (createSocialWorkspace.fulfilled.match(r)) {
      setNewWsOpen(false);
      setNewWsName("");
    }
  }

  function openEdit(p: SocialPost) {
    setComposer({
      postId: p.id,
      postType: p.postType,
      caption: p.caption,
      linkUrl: p.linkUrl || "",
      media: p.media,
      accountIds: p.targets.map((x) => x.accountId),
      when: toLocalInput(p.scheduledAt ? new Date(p.scheduledAt) : new Date(Date.now() + 60 * 60 * 1000)),
    });
  }

  async function onFiles(files: FileList | null) {
    if (!files || !ws || !composer) return;
    for (const file of Array.from(files)) {
      const r = await dispatch(uploadSocialMedia({ ws: ws.id, file }));
      if (uploadSocialMedia.fulfilled.match(r)) {
        setComposer((c) => (c ? { ...c, media: [...c.media, r.payload].slice(0, 10) } : c));
      }
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  async function submit(mode: "draft" | "schedule" | "now") {
    if (!ws || !composer) return;
    const r = await dispatch(
      saveSocialPost({
        ws: ws.id,
        postId: composer.postId,
        body: {
          postType: composer.postType,
          caption: composer.caption,
          linkUrl: composer.linkUrl.trim() || null,
          media: composer.media,
          accountIds: composer.accountIds,
          scheduledAt: mode === "schedule" && composer.when ? new Date(composer.when).toISOString() : null,
          publishNow: mode === "now",
          saveAsDraft: mode === "draft",
        },
      }),
    );
    if (saveSocialPost.fulfilled.match(r)) {
      setComposer(null);
      const st = r.payload.status;
      setNotice({ kind: st === "failed" ? "error" : "ok", text: t(`social.saved.${st}`, { defaultValue: t("social.saved.default") }) });
    }
  }

  const selectedNetworks = useMemo(() => {
    if (!composer) return new Set<string>();
    return new Set(accounts.filter((a) => composer.accountIds.includes(a.id)).map((a) => a.network));
  }, [composer, accounts]);

  const captionMax = selectedNetworks.has("instagram") ? 2200 : 63206;

  return (
    <div>
      <PageMeta title={t("social.title")} description={t("social.description")} canonical="/admin/social" noIndex />

      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-gold/40 bg-navy text-gold">
            <Megaphone className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold uppercase tracking-[-0.03em] text-navy sm:text-3xl">{t("social.title")}</h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-navy/55">{t("social.description")}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {workspaces.length > 0 && (
            <Select value={activeWorkspaceId || undefined} onValueChange={(v) => dispatch(setActiveWorkspace(v))}>
              <SelectTrigger className="w-56 bg-white" aria-label={t("social.workspace.label")}>
                <SelectValue placeholder={t("social.workspace.label")} />
              </SelectTrigger>
              <SelectContent>
                {workspaces.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button type="button" variant="outline" onClick={() => setNewWsOpen(true)}>
            <Plus className="h-4 w-4" />
            {t("social.workspace.new")}
          </Button>
          {ws && canEdit && (
            <Button type="button" variant="navy" onClick={() => setComposer(emptyComposer(activeAccounts.map((a) => a.id)))} disabled={!activeAccounts.length}>
              <Pencil className="h-4 w-4" />
              {t("social.newPost")}
            </Button>
          )}
        </div>
      </div>

      {notice && (
        <div
          className={`mb-4 flex items-start justify-between gap-3 border px-4 py-3 text-sm ${
            notice.kind === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label={t("social.dismiss")}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {error && (
        <div className="mb-4 flex items-start justify-between gap-3 border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <span>{error}</span>
          <button type="button" onClick={() => dispatch(clearSocialError())} aria-label={t("social.dismiss")}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {notConfigured && (
        <div className="mb-4 border border-gold/40 bg-gold/10 px-4 py-3 text-sm text-navy">
          <div className="font-semibold">{t("social.notConfigured.title")}</div>
          <ul className="mt-1 list-disc pl-5 text-navy/70">
            {!status.metaConfigured && <li>{t("social.notConfigured.meta")}</li>}
            {!status.encryptionConfigured && <li>{t("social.notConfigured.keys")}</li>}
            {!status.blobConfigured && <li>{t("social.notConfigured.blob")}</li>}
          </ul>
        </div>
      )}

      {!loading && workspaces.length === 0 && (
        <div className="border border-navy/10 bg-white p-8 text-center">
          <p className="text-sm text-navy/60">{t("social.workspace.empty")}</p>
          <Button type="button" variant="navy" className="mt-4" onClick={() => setNewWsOpen(true)}>
            <Plus className="h-4 w-4" />
            {t("social.workspace.new")}
          </Button>
        </div>
      )}

      {ws && (
        <>
          {/* Accounts */}
          <section className="mb-6 border border-navy/10 bg-white p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wide text-navy">{t("social.accounts.title")}</h2>
                <p className="mt-1 text-xs text-navy/50">{t("social.accounts.hint")}</p>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                {isOwner && (
                  <label className="flex items-center gap-2 text-sm text-navy/70">
                    <Switch
                      checked={ws.requireApproval}
                      onCheckedChange={(v) => dispatch(updateSocialWorkspace({ id: ws.id, changes: { requireApproval: v } }))}
                    />
                    {t("social.workspace.requireApproval")}
                  </label>
                )}
                {isOwner && (
                  <Button
                    type="button"
                    className="bg-[#1877F2] text-white hover:bg-[#1877F2]/90"
                    onClick={connectMeta}
                    disabled={connecting || !status?.metaConfigured || !status?.encryptionConfigured}
                  >
                    {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Facebook className="h-4 w-4" />}
                    {accounts.length ? t("social.connect.again") : t("social.connect.button")}
                  </Button>
                )}
              </div>
            </div>
            {accounts.length === 0 ? (
              <p className="text-sm text-navy/50">{isOwner ? t("social.accounts.emptyOwner") : t("social.accounts.empty")}</p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {accounts.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 border border-navy/10 p-3">
                    {a.pictureUrl ? (
                      <img src={a.pictureUrl} alt="" className="h-10 w-10 rounded-full object-cover" />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-navy/5 text-navy/50">
                        <NetworkIcon network={a.network} />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                        <NetworkIcon network={a.network} className="h-3.5 w-3.5 shrink-0 text-navy/50" />
                        <span className="truncate">{a.username ? `@${a.username}` : a.name}</span>
                      </div>
                      {a.status === "active" ? (
                        <div className="text-xs text-emerald-700">{t("social.accounts.active")}</div>
                      ) : (
                        <div className="text-xs text-red-700" title={a.lastError || undefined}>
                          {t("social.accounts.reconnect")}
                        </div>
                      )}
                    </div>
                    {isOwner && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t("social.accounts.disconnect")}
                        title={t("social.accounts.disconnect")}
                        onClick={() => {
                          if (window.confirm(t("social.accounts.disconnectConfirm", { name: a.username || a.name }))) {
                            dispatch(disconnectSocialAccount({ ws: ws.id, accountId: a.id }));
                          }
                        }}
                      >
                        <XCircle className="h-4 w-4" />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Posts */}
          <section className="border border-navy/10 bg-white p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-bold uppercase tracking-wide text-navy">{t("social.posts.title")}</h2>
              <Button type="button" variant="outline" size="sm" onClick={() => dispatch(fetchSocialPosts(ws.id))} disabled={loading}>
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                {t("social.refresh")}
              </Button>
            </div>
            {posts.length === 0 ? (
              <p className="text-sm text-navy/50">{t("social.posts.empty")}</p>
            ) : (
              <ul className="divide-y divide-navy/10">
                {posts.map((p) => (
                  <li key={p.id} className="flex flex-wrap gap-4 py-4">
                    <div className="flex w-24 shrink-0 gap-1">
                      {p.media.slice(0, 2).map((m) =>
                        m.kind === "image" ? (
                          <img key={m.url} src={m.url} alt="" className="h-12 w-12 border border-navy/10 object-cover" />
                        ) : (
                          <video key={m.url} src={m.url} className="h-12 w-12 border border-navy/10 object-cover" muted />
                        ),
                      )}
                      {!p.media.length && <div className="flex h-12 w-12 items-center justify-center border border-navy/10 text-navy/30"><Link2 className="h-4 w-4" /></div>}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`border px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[p.status]}`}>{t(`social.status.${p.status}`)}</span>
                        <span className="text-xs font-semibold uppercase text-navy/50">{t(`social.types.${p.postType}`)}</span>
                        <span className="flex items-center gap-1 text-xs text-navy/50">
                          <Clock className="h-3 w-3" />
                          {fmt(p.scheduledAt, i18n.language)}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-sm text-navy/80">{p.caption || p.linkUrl || "—"}</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {p.targets.map((x) => (
                          <span
                            key={x.accountId}
                            className="flex items-center gap-1 border border-navy/10 px-2 py-0.5 text-xs text-navy/70"
                            title={x.lastError || undefined}
                          >
                            <NetworkIcon network={x.network} className="h-3 w-3" />
                            {x.accountName}
                            {x.status === "published" && <CheckCircle2 className="h-3 w-3 text-emerald-600" />}
                            {x.status === "failed" && <XCircle className="h-3 w-3 text-red-600" />}
                            {x.status === "processing" && <Loader2 className="h-3 w-3 animate-spin text-indigo-600" />}
                            {x.permalink && (
                              <a href={x.permalink} target="_blank" rel="noreferrer" aria-label={t("social.posts.view")}>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </span>
                        ))}
                      </div>
                      {p.targets.some((x) => x.status === "failed" && x.lastError) && (
                        <p className="mt-2 text-xs text-red-700">{p.targets.find((x) => x.status === "failed")?.lastError}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-wrap items-start gap-1">
                      {isOwner && p.status === "pending_approval" && (
                        <>
                          <Button type="button" size="sm" variant="navy" disabled={saving} onClick={() => dispatch(socialPostAction({ ws: ws.id, postId: p.id, action: "approve" }))}>
                            <CheckCircle2 className="h-4 w-4" />
                            {t("social.posts.approve")}
                          </Button>
                          <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => dispatch(socialPostAction({ ws: ws.id, postId: p.id, action: "reject" }))}>
                            {t("social.posts.reject")}
                          </Button>
                        </>
                      )}
                      {canEdit && (p.status === "failed" || p.status === "partially_failed") && (
                        <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => dispatch(socialPostAction({ ws: ws.id, postId: p.id, action: "retry" }))}>
                          <RotateCcw className="h-4 w-4" />
                          {t("social.posts.retry")}
                        </Button>
                      )}
                      {canEdit && ["draft", "pending_approval", "scheduled", "failed"].includes(p.status) && (
                        <Button type="button" size="icon" variant="ghost" aria-label={t("social.posts.edit")} onClick={() => openEdit(p)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                      )}
                      {canEdit && p.status !== "publishing" && p.status !== "published" && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={t("social.posts.delete")}
                          onClick={() => {
                            if (window.confirm(t("social.posts.deleteConfirm"))) dispatch(deleteSocialPost({ ws: ws.id, postId: p.id }));
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {/* New workspace */}
      <Dialog open={newWsOpen} onOpenChange={setNewWsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("social.workspace.new")}</DialogTitle>
            <DialogDescription>{t("social.workspace.newHint")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="social-ws-name">{t("social.workspace.name")}</Label>
            <Input id="social-ws-name" value={newWsName} maxLength={120} onChange={(e) => setNewWsName(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setNewWsOpen(false)}>
              {t("social.cancel")}
            </Button>
            <Button type="button" variant="navy" onClick={createWs} disabled={saving || !newWsName.trim()}>
              {t("social.create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Composer */}
      <Dialog open={!!composer} onOpenChange={(o) => !o && setComposer(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{composer?.postId ? t("social.composer.editTitle") : t("social.composer.title")}</DialogTitle>
            <DialogDescription>
              {ws?.requireApproval && !isOwner ? t("social.composer.needsApproval") : t("social.composer.hint")}
            </DialogDescription>
          </DialogHeader>
          {composer && (
            <div className="space-y-5">
              <div>
                <Label>{t("social.composer.type")}</Label>
                <div className="mt-2 grid grid-cols-4 gap-2">
                  {POST_TYPES.map((pt) => (
                    <button
                      key={pt}
                      type="button"
                      onClick={() => setComposer({ ...composer, postType: pt })}
                      className={`border px-3 py-2 text-sm font-semibold ${
                        composer.postType === pt ? "border-navy bg-navy text-stone" : "border-navy/15 bg-white text-navy hover:bg-navy/5"
                      }`}
                    >
                      {t(`social.types.${pt}`)}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-xs text-navy/50">{t(`social.typeHints.${composer.postType}`)}</p>
              </div>

              <div>
                <Label>{t("social.composer.accounts")}</Label>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {activeAccounts.map((a) => (
                    <label key={a.id} className="flex items-center gap-2 border border-navy/10 px-3 py-2 text-sm text-navy">
                      <Checkbox
                        checked={composer.accountIds.includes(a.id)}
                        onCheckedChange={(v) =>
                          setComposer({
                            ...composer,
                            accountIds: v ? [...composer.accountIds, a.id] : composer.accountIds.filter((x) => x !== a.id),
                          })
                        }
                      />
                      <NetworkIcon network={a.network} className="h-3.5 w-3.5 text-navy/50" />
                      <span className="truncate">{a.username ? `@${a.username}` : a.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <Label>{t("social.composer.media")}</Label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {composer.media.map((m, i) => (
                    <div key={m.url} className="relative">
                      {m.kind === "image" ? (
                        <img src={m.url} alt="" className="h-20 w-20 border border-navy/10 object-cover" />
                      ) : (
                        <video src={m.url} className="h-20 w-20 border border-navy/10 object-cover" muted />
                      )}
                      <span className="absolute left-1 top-1 bg-navy/80 px-1 text-[10px] text-stone">{i + 1}</span>
                      <button
                        type="button"
                        className="absolute right-1 top-1 rounded-full bg-white/90 p-0.5 text-navy"
                        aria-label={t("social.composer.removeMedia")}
                        onClick={() => setComposer({ ...composer, media: composer.media.filter((_, j) => j !== i) })}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                  {composer.media.length < 10 && (
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={uploading > 0}
                      className="flex h-20 w-20 flex-col items-center justify-center gap-1 border border-dashed border-navy/25 text-xs text-navy/60 hover:bg-navy/5"
                    >
                      {uploading > 0 ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
                      {uploading > 0 ? t("social.composer.uploading") : t("social.composer.add")}
                    </button>
                  )}
                  <input
                    ref={fileRef}
                    type="file"
                    className="hidden"
                    accept="image/jpeg,image/png,video/mp4,video/quicktime"
                    multiple={composer.postType === "carousel"}
                    onChange={(e) => onFiles(e.target.files)}
                  />
                </div>
                {selectedNetworks.has("instagram") && <p className="mt-1 text-xs text-navy/50">{t("social.composer.igJpeg")}</p>}
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="social-caption">{t("social.composer.caption")}</Label>
                  <span className={`text-xs ${composer.caption.length > captionMax ? "text-red-600" : "text-navy/40"}`}>
                    {composer.caption.length}/{captionMax}
                  </span>
                </div>
                <Textarea
                  id="social-caption"
                  rows={5}
                  className="mt-2"
                  value={composer.caption}
                  onChange={(e) => setComposer({ ...composer, caption: e.target.value })}
                />
              </div>

              {composer.postType === "post" && !composer.media.length && !selectedNetworks.has("instagram") && (
                <div>
                  <Label htmlFor="social-link">{t("social.composer.link")}</Label>
                  <Input
                    id="social-link"
                    className="mt-2"
                    placeholder="https://"
                    value={composer.linkUrl}
                    onChange={(e) => setComposer({ ...composer, linkUrl: e.target.value })}
                  />
                </div>
              )}

              <div>
                <Label htmlFor="social-when">{t("social.composer.when")}</Label>
                <Input
                  id="social-when"
                  type="datetime-local"
                  className="mt-2 w-64"
                  value={composer.when}
                  onChange={(e) => setComposer({ ...composer, when: e.target.value })}
                />
              </div>
            </div>
          )}
          <DialogFooter className="flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={saving || uploading > 0} onClick={() => submit("draft")}>
              {t("social.composer.saveDraft")}
            </Button>
            <Button type="button" variant="outline" disabled={saving || uploading > 0 || !composer?.accountIds.length} onClick={() => submit("now")}>
              <Send className="h-4 w-4" />
              {t("social.composer.publishNow")}
            </Button>
            <Button type="button" variant="navy" disabled={saving || uploading > 0 || !composer?.accountIds.length || !composer?.when} onClick={() => submit("schedule")}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clock className="h-4 w-4" />}
              {ws?.requireApproval && !isOwner ? t("social.composer.submitApproval") : t("social.composer.schedule")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
```

## 12. Wiring diffs

```diff
diff --git a/client/App.tsx b/client/App.tsx
index 439be44..8e8803f 100644
--- a/client/App.tsx
+++ b/client/App.tsx
@@ -23,6 +23,7 @@ import AdminDocuments from "./pages/admin/Documents";
 import AdminReminderFlows from "./pages/admin/ReminderFlows";
 import AdminTeam from "./pages/admin/Team";
 import AdminHub from "./pages/admin/Hub";
+import AdminSocial from "./pages/admin/Social";
 import AdminMcpConsent from "./pages/admin/McpConsent";
 import AdminContacts from "./pages/admin/Contacts";
 import AdminConversations from "./pages/admin/Conversations";
@@ -71,6 +72,7 @@ const App = () => (
                 <Route path="conversations" element={<AdminConversations />} />
                 <Route path="mcp-consent" element={<AdminMcpConsent />} />
                 <Route path="hub" element={<AdminHub />} />
+                <Route path="social" element={<AdminSocial />} />
               </Route>
 
               {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
diff --git a/client/components/layouts/AdminLayout.tsx b/client/components/layouts/AdminLayout.tsx
index 48184d9..43dee4f 100644
--- a/client/components/layouts/AdminLayout.tsx
+++ b/client/components/layouts/AdminLayout.tsx
@@ -17,6 +17,7 @@ import {
   BookUser,
   MessageCircle,
   Lock,
+  Megaphone,
   Network,
 } from "lucide-react";
 import { useTranslation } from "react-i18next";
@@ -52,6 +53,7 @@ const NAV_ITEMS = [
     lockWhen: "conversations" as const,
   },
   { to: "/admin/mcp-consent", labelKey: "adminNav.mcp", icon: Plug },
+  { to: "/admin/social", labelKey: "adminNav.social", icon: Megaphone },
   { to: "/admin/hub", labelKey: "adminNav.hub", icon: Network },
 ] as const;
 
diff --git a/client/store/index.ts b/client/store/index.ts
index 314d57b..cca1a76 100644
--- a/client/store/index.ts
+++ b/client/store/index.ts
@@ -11,6 +11,7 @@ import mcpReducer from "./slices/mcpSlice";
 import contactsReducer from "./slices/contactsSlice";
 import conversationsReducer from "./slices/conversationsSlice";
 import hubReducer from "./slices/hubSlice";
+import socialReducer from "./slices/socialSlice";
 
 export const store = configureStore({
   reducer: {
@@ -26,6 +27,7 @@ export const store = configureStore({
     contacts: contactsReducer,
     conversations: conversationsReducer,
     hub: hubReducer,
+    social: socialReducer,
   },
 });
 
```

## 13. Translations

English (`adminNav.social` = "Social"):

```json
{
  "social": {
    "title": "Social",
    "description": "Connect each client's Facebook Pages and Instagram accounts, then create, approve, schedule and publish posts, carousels, Reels and Stories.",
    "dismiss": "Dismiss",
    "refresh": "Refresh",
    "cancel": "Cancel",
    "create": "Create",
    "newPost": "New post",
    "workspace": {
      "label": "Workspace",
      "new": "New workspace",
      "newHint": "A workspace is one client or brand. Its Meta accounts, posts and approval rules are kept separate.",
      "name": "Client or brand name",
      "empty": "Create a workspace for your first client or brand to get started.",
      "requireApproval": "Require approval"
    },
    "connect": {
      "button": "Connect Meta",
      "again": "Connect more / reconnect",
      "success": "Connected {{count}} account(s) from Meta.",
      "none": "Meta connected, but no Facebook Pages were shared. Try again and select at least one Page (and its Instagram account)."
    },
    "accounts": {
      "title": "Connected accounts",
      "hint": "Instagram must be a Business or Creator account linked to a Facebook Page.",
      "empty": "No accounts connected yet. Ask the workspace owner to connect Meta.",
      "emptyOwner": "Click \"Connect Meta\", sign in with the client's Facebook and select their Pages and Instagram accounts.",
      "active": "Connected",
      "reconnect": "Needs reconnecting",
      "disconnect": "Disconnect",
      "disconnectConfirm": "Disconnect {{name}}? Pending posts for this account will be canceled."
    },
    "posts": {
      "title": "Posts",
      "empty": "No posts yet.",
      "approve": "Approve",
      "reject": "Send back",
      "retry": "Retry",
      "edit": "Edit",
      "delete": "Delete",
      "deleteConfirm": "Delete this post?",
      "view": "View on network"
    },
    "status": {
      "draft": "Draft",
      "pending_approval": "Needs approval",
      "scheduled": "Scheduled",
      "publishing": "Publishing",
      "published": "Published",
      "partially_failed": "Partly failed",
      "failed": "Failed",
      "canceled": "Canceled"
    },
    "types": {
      "post": "Post",
      "carousel": "Carousel",
      "reel": "Reel",
      "story": "Story"
    },
    "typeHints": {
      "post": "One image or video (Facebook also allows text or link posts). Instagram needs one image.",
      "carousel": "2 to 10 images (Instagram also allows videos).",
      "reel": "One vertical video (9:16, up to 90 s recommended).",
      "story": "One vertical image or video (9:16)."
    },
    "composer": {
      "title": "New post",
      "editTitle": "Edit post",
      "hint": "Pick the accounts, add media and a caption, then publish now or schedule.",
      "needsApproval": "This workspace requires approval: an owner must approve before it publishes.",
      "type": "Type",
      "accounts": "Publish to",
      "media": "Media",
      "add": "Add",
      "uploading": "Uploading…",
      "removeMedia": "Remove",
      "igJpeg": "Instagram only accepts JPEG images.",
      "caption": "Caption",
      "link": "Link (Facebook only)",
      "when": "Publish at (your local time)",
      "saveDraft": "Save draft",
      "publishNow": "Publish now",
      "schedule": "Schedule",
      "submitApproval": "Send for approval"
    },
    "saved": {
      "default": "Post saved.",
      "draft": "Draft saved.",
      "pending_approval": "Sent for approval.",
      "scheduled": "Post scheduled.",
      "publishing": "Publishing… statuses update automatically.",
      "published": "Published.",
      "partially_failed": "Published on some accounts; check the errors.",
      "failed": "Publishing failed; check the error on the post."
    },
    "notConfigured": {
      "title": "Server setup needed before connecting Meta:",
      "meta": "META_APP_ID and META_APP_SECRET (Meta developer app)",
      "keys": "SOCIAL_KEYS_JSON and SOCIAL_ACTIVE_KEY_ID (token encryption)",
      "blob": "BLOB_READ_WRITE_TOKEN (media storage)"
    }
  }
}
```

Spanish (`adminNav.social` = "Redes sociales"):

```json
{
  "social": {
    "title": "Redes sociales",
    "description": "Conecta las Páginas de Facebook y cuentas de Instagram de cada cliente, y crea, aprueba, programa y publica posts, carruseles, Reels e Historias.",
    "dismiss": "Cerrar",
    "refresh": "Actualizar",
    "cancel": "Cancelar",
    "create": "Crear",
    "newPost": "Nueva publicación",
    "workspace": {
      "label": "Espacio",
      "new": "Nuevo espacio",
      "newHint": "Un espacio es un cliente o marca. Sus cuentas de Meta, publicaciones y reglas de aprobación se mantienen separadas.",
      "name": "Nombre del cliente o marca",
      "empty": "Crea un espacio para tu primer cliente o marca para empezar.",
      "requireApproval": "Requiere aprobación"
    },
    "connect": {
      "button": "Conectar Meta",
      "again": "Conectar más / reconectar",
      "success": "Se conectaron {{count}} cuenta(s) de Meta.",
      "none": "Meta se conectó, pero no se compartió ninguna Página de Facebook. Intenta de nuevo y selecciona al menos una Página (y su cuenta de Instagram)."
    },
    "accounts": {
      "title": "Cuentas conectadas",
      "hint": "Instagram debe ser cuenta de Empresa o Creador vinculada a una Página de Facebook.",
      "empty": "Aún no hay cuentas conectadas. Pide al dueño del espacio que conecte Meta.",
      "emptyOwner": "Da clic en \"Conectar Meta\", entra con el Facebook del cliente y selecciona sus Páginas y cuentas de Instagram.",
      "active": "Conectada",
      "reconnect": "Necesita reconectar",
      "disconnect": "Desconectar",
      "disconnectConfirm": "¿Desconectar {{name}}? Las publicaciones pendientes de esta cuenta se cancelarán."
    },
    "posts": {
      "title": "Publicaciones",
      "empty": "Aún no hay publicaciones.",
      "approve": "Aprobar",
      "reject": "Regresar",
      "retry": "Reintentar",
      "edit": "Editar",
      "delete": "Eliminar",
      "deleteConfirm": "¿Eliminar esta publicación?",
      "view": "Ver en la red"
    },
    "status": {
      "draft": "Borrador",
      "pending_approval": "Por aprobar",
      "scheduled": "Programada",
      "publishing": "Publicando",
      "published": "Publicada",
      "partially_failed": "Falló en parte",
      "failed": "Falló",
      "canceled": "Cancelada"
    },
    "types": {
      "post": "Post",
      "carousel": "Carrusel",
      "reel": "Reel",
      "story": "Historia"
    },
    "typeHints": {
      "post": "Una imagen o video (Facebook también permite texto o enlace). Instagram necesita una imagen.",
      "carousel": "De 2 a 10 imágenes (Instagram también permite videos).",
      "reel": "Un video vertical (9:16, se recomienda hasta 90 s).",
      "story": "Una imagen o video vertical (9:16)."
    },
    "composer": {
      "title": "Nueva publicación",
      "editTitle": "Editar publicación",
      "hint": "Elige las cuentas, agrega medios y texto, y publica ahora o prográmala.",
      "needsApproval": "Este espacio requiere aprobación: un dueño debe aprobarla antes de publicarse.",
      "type": "Tipo",
      "accounts": "Publicar en",
      "media": "Medios",
      "add": "Agregar",
      "uploading": "Subiendo…",
      "removeMedia": "Quitar",
      "igJpeg": "Instagram solo acepta imágenes JPEG.",
      "caption": "Texto",
      "link": "Enlace (solo Facebook)",
      "when": "Publicar el (tu hora local)",
      "saveDraft": "Guardar borrador",
      "publishNow": "Publicar ahora",
      "schedule": "Programar",
      "submitApproval": "Enviar a aprobación"
    },
    "saved": {
      "default": "Publicación guardada.",
      "draft": "Borrador guardado.",
      "pending_approval": "Enviada a aprobación.",
      "scheduled": "Publicación programada.",
      "publishing": "Publicando… los estados se actualizan solos.",
      "published": "Publicada.",
      "partially_failed": "Se publicó en algunas cuentas; revisa los errores.",
      "failed": "No se pudo publicar; revisa el error en la publicación."
    },
    "notConfigured": {
      "title": "Falta configurar el servidor antes de conectar Meta:",
      "meta": "META_APP_ID y META_APP_SECRET (app de desarrollador de Meta)",
      "keys": "SOCIAL_KEYS_JSON y SOCIAL_ACTIVE_KEY_ID (cifrado de tokens)",
      "blob": "BLOB_READ_WRITE_TOKEN (almacenamiento de medios)"
    }
  }
}
```

## 14. Tests

`api/socialHelpers.test.ts`

```ts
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
```

`api/social.integration.test.ts`

```ts
import { describe, expect, it } from "vitest";
import request from "supertest";
import { createServer } from "./index";

describe("Social API (integration, no DB)", () => {
  const app = createServer();

  it.each([
    ["get", "/api/admin/social/status"],
    ["get", "/api/admin/social/workspaces"],
    ["post", "/api/admin/social/workspaces"],
    ["get", "/api/admin/social/workspaces/x/accounts"],
    ["get", "/api/admin/social/workspaces/x/meta/connect-url"],
    ["post", "/api/admin/social/workspaces/x/media/token"],
    ["post", "/api/admin/social/workspaces/x/posts"],
    ["get", "/api/social/meta/callback"],
  ] as const)("%s %s requires an admin session", async (method, path) => {
    const res = await request(app)[method](path);
    expect(res.status).toBe(401);
  });

  it("cron rejects calls without the cron secret", async () => {
    const prev = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "test-cron-secret";
    try {
      const res = await request(app).get("/api/cron/social-publish");
      expect(res.status).toBe(401);
    } finally {
      if (prev === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = prev;
    }
  });
});
```

## 15. Roadmap (decided)

Decisions: multi-tenant (each client connects own accounts) · fal.ai for AI media · custom react-konva studio ·
configurable approval per workspace · credits per plan · Meta first, designed for TikTok/LinkedIn/YouTube later ·
full scope.

- **Phase 2 — Calendar**: month/week/list, drag-to-reschedule, colors per type, FB/IG phone previews.
- **Phase 3 — Studio**: react-konva canvas (layers, text, shapes, undo, 1:1 / 4:5 / 9:16 presets + safe zones,
  brand kit, templates, export to Blob); fal.ai image gen (Flux, Ideogram for text-in-image, Recraft),
  background removal, upscaling, inpainting; Claude captions/hooks/hashtags/variants; carousel builder;
  credits ledger enforced server-side.
- **Phase 4 — AI video + plans**: fal.ai Veo/Kling Reels from prompt/image, optional ElevenLabs voiceover;
  Claude monthly content plan → drafts into calendar (approval or auto); MCP tools (`social_plan`,
  `social_create_post`, …).
- **Phase 5 — Insights + inbox**: daily reach/engagement per post/account, best-time suggestions, unified FB/IG
  comment inbox with AI replies (extra permissions: `instagram_manage_insights`, `read_insights`,
  `pages_manage_engagement`, `instagram_manage_comments` — separate App Review).
