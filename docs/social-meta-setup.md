# Social module — Meta setup (phase 1)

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
