import dotenv from "dotenv";
dotenv.config({ override: false });

import type { VercelRequest, VercelResponse } from "@vercel/node";
import cookieParser from "cookie-parser";
import cors from "cors";
import crypto from "crypto";
import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import jwt from "jsonwebtoken";
import multer from "multer";
import mysql, { type Pool, type RowDataPacket, type ResultSetHeader } from "mysql2/promise";
import { Resend } from "resend";
import type {
  AdminUser,
  CrmTaskPriority,
  DemoResponse,
  DiscoveryChapterKey,
  DiscoveryContactData,
  DiscoveryCreateResponse,
  DiscoveryMessagingPortalsData,
  DiscoveryOpsData,
  DiscoveryOutcomeData,
  DiscoveryPipelineCrmData,
  DiscoveryStrategyData,
  DiscoverySubmissionPayload,
  DiscoveryUsersData,
  DiscoveryWrapData,
  TeamListResponse,
} from "../shared/api";

// ============================================================================
// INLINED HELPERS (Vercel serverless — do NOT runtime-import sibling api/*.ts)
// Deploy gate: `npm run check:api-inline` (also in deploy:prod pre-checks).
// Shared types: `import type { ... } from "../shared/api"` only.
// ============================================================================

const IS_PROD =
  process.env.VERCEL_ENV === "production" ||
  process.env.NODE_ENV === "production";

const CHAPTER_ORDER: DiscoveryChapterKey[] = [
  "contact",
  "outcome",
  "users",
  "pipeline_crm",
  "messaging_portals",
  "ops",
  "strategy",
  "wrap",
];

function buildCorsAllowedOrigins(): string[] {
  const fromEnv = (process.env.CORS_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const defaults = [
    "http://localhost:8080",
    "https://localhost:8080",
    "http://127.0.0.1:8080",
    "https://127.0.0.1:8080",
    "https://gomezframework.com",
    "https://www.gomezframework.com",
  ];
  return [...new Set([...defaults, ...fromEnv])];
}

const CORS_ALLOWED_ORIGINS = buildCorsAllowedOrigins();

function requireDbEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function createPool(): Pool {
  // TiDB Cloud Starter: small pool + short idle close to cut RU / connection waste.
  // Public endpoint idle timeout ~340s; keepAlive packets do not help and hold sockets.
  const isTest = Boolean(process.env.VITEST);
  return mysql.createPool({
    host: requireDbEnv("DB_HOST"),
    port: Number(requireDbEnv("DB_PORT")),
    user: requireDbEnv("DB_USER"),
    password: requireDbEnv("DB_PASSWORD"),
    database: requireDbEnv("DB_NAME"),
    ssl:
      process.env.DB_SSL === "false"
        ? undefined
        : { minVersion: "TLSv1.2" as const },
    waitForConnections: true,
    connectionLimit: isTest ? 2 : 2,
    maxIdle: 1,
    idleTimeout: 15_000,
    queueLimit: 20,
    enableKeepAlive: false,
    connectTimeout: 15_000,
  });
}

let pool: Pool | null = null;
function getPool(): Pool {
  if (!pool) pool = createPool();
  return pool;
}

/** End the pool so TiDB can drop sockets (used after cron / idle serverless work). */
async function releasePool(): Promise<void> {
  if (!pool) return;
  const current = pool;
  pool = null;
  try {
    await current.end();
  } catch (err) {
    console.error("[db] pool.end", err);
  }
}

let emailClient: Resend | null = null;
function getResend(): Resend | null {
  if (!process.env.RESEND_API_KEY) return null;
  if (!emailClient) emailClient = new Resend(process.env.RESEND_API_KEY);
  return emailClient;
}

function siteOrigin(): string {
  return (
    process.env.VITE_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "") ||
    process.env.SITE_URL?.trim().replace(/\/+$/, "") ||
    "https://gomezframework.com"
  );
}

function mailFrom(): string {
  return (
    process.env.SMTP_FROM?.trim() ||
    "Gomez Framework <no-reply@disruptinglabs.com>"
  );
}

// ============================================================================
// ADMIN AUTH (OTP + HttpOnly session cookie)
// ============================================================================

const JWT_SECRET = () => {
  const s = process.env.JWT_SECRET?.trim();
  if (!s) throw new Error("Missing JWT_SECRET");
  return s;
};

const ADMIN_COOKIE = "gf_admin_session";
const DEVICE_COOKIE = "gf_admin_device";
const OTP_TTL_MIN = 10;
const OTP_MAX_ATTEMPTS = 5;
const SESSION_TTL_DAYS = 7;
const SESSION_TTL_REMEMBER_DAYS = 30;
const DEVICE_TTL_DAYS = 30;

type AdminJwtPayload = {
  actor: "admin";
  id: number;
  email: string;
  jti: string;
};

type AuthedRequest = Request & { admin?: AdminUser };

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function hitRateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const row = rateBuckets.get(key);
  if (!row || row.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  row.count += 1;
  return row.count > limit;
}

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function generateOtpCode(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}

function mapAdminRow(row: RowDataPacket): AdminUser {
  return {
    id: Number(row.id),
    email: String(row.email),
    firstName: String(row.first_name),
    lastName: String(row.last_name),
    role: row.role as AdminUser["role"],
    status: row.status as AdminUser["status"],
    preferredLanguage: (row.preferred_language as "en" | "es") || "en",
    phone: row.phone ? String(row.phone) : null,
    lastLoginAt: row.last_login_at
      ? new Date(row.last_login_at).toISOString()
      : null,
  };
}

function signAdminToken(payload: Omit<AdminJwtPayload, "jti">): {
  token: string;
  jti: string;
} {
  const jti = crypto.randomUUID();
  const token = jwt.sign({ ...payload, jti }, JWT_SECRET(), {
    expiresIn: `${SESSION_TTL_REMEMBER_DAYS}d`,
  });
  return { token, jti };
}

function verifyAdminToken(token: string): AdminJwtPayload | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET()) as AdminJwtPayload;
    if (decoded?.actor !== "admin" || !decoded.jti || !decoded.id) return null;
    return decoded;
  } catch {
    return null;
  }
}

function readAdminToken(req: Request): string | null {
  const cookie = req.cookies?.[ADMIN_COOKIE];
  if (typeof cookie === "string" && cookie) return cookie;
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) return header.slice(7).trim() || null;
  return null;
}

function setAdminSessionCookie(
  res: Response,
  token: string,
  rememberDevice: boolean,
): void {
  const days = rememberDevice ? SESSION_TTL_REMEMBER_DAYS : SESSION_TTL_DAYS;
  res.cookie(ADMIN_COOKIE, token, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax",
    path: "/",
    maxAge: days * 24 * 60 * 60 * 1000,
  });
}

function clearAdminCookies(res: Response): void {
  res.clearCookie(ADMIN_COOKIE, { path: "/" });
  res.clearCookie(DEVICE_COOKIE, { path: "/" });
}

function toMysqlUtcDatetime(d: Date): string {
  return d.toISOString().slice(0, 19).replace("T", " ");
}

function normalizeOtpCode(raw: string): string {
  return String(raw || "").replace(/\D/g, "").slice(0, 6);
}

async function createAdminOtp(
  adminId: number,
  purpose: string,
  ip?: string,
): Promise<string> {
  const code = generateOtpCode();
  // Store UTC wall-clock so TiDB NOW()/UTC_TIMESTAMP() comparisons stay correct.
  const expiresAt = toMysqlUtcDatetime(
    new Date(Date.now() + OTP_TTL_MIN * 60 * 1000),
  );
  await getPool().execute(
    `INSERT INTO admin_otp_codes (admin_id, code_hash, purpose, expires_at, ip_address)
     VALUES (?,?,?,?,?)`,
    [adminId, sha256(code), purpose, expiresAt, ip || null],
  );
  return code;
}

async function consumeAdminOtp(
  adminId: number,
  code: string,
  purpose: string,
): Promise<boolean> {
  const normalized = normalizeOtpCode(code);
  if (!/^\d{6}$/.test(normalized)) return false;
  const hash = sha256(normalized);

  // Match any unexpired unused code (not only the latest) so an earlier email
  // still works if the user requested a second code before opening the first.
  const [matched] = await getPool().query<RowDataPacket[]>(
    `SELECT id, attempts FROM admin_otp_codes
      WHERE admin_id = ? AND purpose = ? AND code_hash = ?
        AND consumed_at IS NULL
        AND expires_at > UTC_TIMESTAMP()
      ORDER BY id DESC LIMIT 1`,
    [adminId, purpose, hash],
  );
  if (matched[0]) {
    if (Number(matched[0].attempts) >= OTP_MAX_ATTEMPTS) {
      await getPool().execute(
        `UPDATE admin_otp_codes SET consumed_at = UTC_TIMESTAMP() WHERE id = ?`,
        [matched[0].id],
      );
      return false;
    }
    await getPool().execute(
      `UPDATE admin_otp_codes SET consumed_at = UTC_TIMESTAMP() WHERE id = ?`,
      [matched[0].id],
    );
    // Invalidate other outstanding codes for this login.
    await getPool().execute(
      `UPDATE admin_otp_codes SET consumed_at = UTC_TIMESTAMP()
        WHERE admin_id = ? AND purpose = ? AND consumed_at IS NULL AND id <> ?`,
      [adminId, purpose, matched[0].id],
    );
    return true;
  }

  // Wrong code — bump attempts on the newest outstanding OTP.
  const [latest] = await getPool().query<RowDataPacket[]>(
    `SELECT id, attempts FROM admin_otp_codes
      WHERE admin_id = ? AND purpose = ?
        AND consumed_at IS NULL AND expires_at > UTC_TIMESTAMP()
      ORDER BY id DESC LIMIT 1`,
    [adminId, purpose],
  );
  if (!latest[0]) return false;
  if (Number(latest[0].attempts) >= OTP_MAX_ATTEMPTS) {
    await getPool().execute(
      `UPDATE admin_otp_codes SET consumed_at = UTC_TIMESTAMP() WHERE id = ?`,
      [latest[0].id],
    );
    return false;
  }
  await getPool().execute(
    `UPDATE admin_otp_codes SET attempts = attempts + 1 WHERE id = ?`,
    [latest[0].id],
  );
  return false;
}

async function createAdminSession(opts: {
  adminId: number;
  email: string;
  rememberDevice: boolean;
  ip?: string;
  userAgent?: string;
}): Promise<string> {
  const { token, jti } = signAdminToken({
    actor: "admin",
    id: opts.adminId,
    email: opts.email,
  });
  const days = opts.rememberDevice
    ? SESSION_TTL_REMEMBER_DAYS
    : SESSION_TTL_DAYS;
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  await getPool().execute(
    `INSERT INTO admin_sessions
      (admin_id, token_hash, remember_device, ip_address, user_agent, expires_at)
     VALUES (?,?,?,?,?,?)`,
    [
      opts.adminId,
      sha256(jti),
      opts.rememberDevice ? 1 : 0,
      opts.ip || null,
      opts.userAgent || null,
      expiresAt,
    ],
  );
  return token;
}

async function revokeAdminSession(token: string): Promise<void> {
  const payload = verifyAdminToken(token);
  if (!payload) return;
  await getPool().execute(
    `UPDATE admin_sessions SET is_active = 0 WHERE token_hash = ?`,
    [sha256(payload.jti)],
  );
}

async function isAdminSessionActive(payload: AdminJwtPayload): Promise<boolean> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT id FROM admin_sessions
      WHERE token_hash = ? AND is_active = 1 AND expires_at > NOW()
      LIMIT 1`,
    [sha256(payload.jti)],
  );
  return rows.length > 0;
}

async function trustAdminDevice(opts: {
  adminId: number;
  res: Response;
  ip?: string;
  userAgent?: string;
}): Promise<void> {
  const raw = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + DEVICE_TTL_DAYS * 24 * 60 * 60 * 1000);
  await getPool().execute(
    `INSERT INTO admin_trusted_devices
      (admin_id, device_token_hash, label, ip_address, user_agent, last_used_at, expires_at)
     VALUES (?,?,?,?,?,NOW(),?)`,
    [
      opts.adminId,
      sha256(raw),
      "Trusted browser",
      opts.ip || null,
      opts.userAgent || null,
      expiresAt,
    ],
  );
  opts.res.cookie(DEVICE_COOKIE, raw, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax",
    path: "/",
    maxAge: DEVICE_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
}

async function requireAdmin(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const bearer = req.headers.authorization?.startsWith("Bearer ")
      ? req.headers.authorization.slice(7).trim()
      : null;

    // MCP OAuth access token (per connected admin — any platform_owner or admin)
    if (bearer) {
      const [mcpRows] = await getPool().query<RowDataPacket[]>(
        `SELECT t.admin_id, a.*
           FROM mcp_oauth_tokens t
           JOIN admins a ON a.id = t.admin_id
          WHERE t.token_hash = ? AND t.revoked_at IS NULL AND t.expires_at > NOW()
            AND a.status = 'active'
          LIMIT 1`,
        [sha256(bearer)],
      );
      if (mcpRows[0]) {
        await getPool().execute(
          `UPDATE mcp_oauth_tokens SET last_used_at = NOW() WHERE token_hash = ?`,
          [sha256(bearer)],
        );
        req.admin = mapAdminRow(mcpRows[0]);
        next();
        return;
      }
    }

    const token = readAdminToken(req);
    if (!token) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const payload = verifyAdminToken(token);
    if (!payload || !(await isAdminSessionActive(payload))) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const [rows] = await getPool().query<RowDataPacket[]>(
      `SELECT * FROM admins WHERE id = ? LIMIT 1`,
      [payload.id],
    );
    if (!rows[0] || rows[0].status !== "active") {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    req.admin = mapAdminRow(rows[0]);
    next();
  } catch (err) {
    console.error("[auth] requireAdmin", err);
    res.status(401).json({ error: "Unauthorized" });
  }
}

function tplAdminOtpLogin(opts: {
  firstName: string;
  code: string;
}): { subject: string; html: string } {
  const name = escapeHtml(opts.firstName || "there");
  const code = escapeHtml(opts.code);
  const body = `<h1 style="margin:0 0 16px;font-size:22px;font-weight:800;color:${GF_COLORS.ink};">Your sign-in code</h1>
<p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:${GF_COLORS.body};">Hi ${name},</p>
<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:${GF_COLORS.body};">
  Use this code to access the Gomez Framework admin console. It expires in ${OTP_TTL_MIN} minutes.
</p>
<p style="margin:0 0 8px;font-size:32px;font-weight:800;letter-spacing:0.28em;color:${GF_COLORS.navy};">${code}</p>
<p style="margin:20px 0 0;font-size:13px;line-height:1.5;color:${GF_COLORS.muted};">If you did not request this, you can ignore this email.</p>`;
  return {
    subject: "Your Gomez Framework sign-in code",
    html: emailLayout({
      title: "Sign-in code",
      preheader: `Code ${opts.code} — expires in ${OTP_TTL_MIN} minutes`,
      bodyHtml: body,
    }),
  };
}

async function nextTaskKey(): Promise<string> {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query<RowDataPacket[]>(
      `SELECT id, prefix, next_number FROM crm_task_key_seq WHERE prefix = 'GF' FOR UPDATE`,
    );
    if (!rows[0]) {
      await conn.execute(
        `INSERT INTO crm_task_key_seq (prefix, next_number) VALUES ('GF', 2)`,
      );
      await conn.commit();
      return "GF-1";
    }
    const n = Number(rows[0].next_number);
    await conn.execute(
      `UPDATE crm_task_key_seq SET next_number = ? WHERE id = ?`,
      [n + 1, rows[0].id],
    );
    await conn.commit();
    return `GF-${n}`;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function createDiscoveryFollowUpTask(opts: {
  companyName: string;
  contactName: string;
  contactEmail: string;
  publicId: string;
  submissionId: number;
}): Promise<void> {
  const [wfRows] = await getPool().query<RowDataPacket[]>(
    `SELECT w.id AS workflow_id, s.id AS status_id
       FROM crm_workflows w
       JOIN crm_workflow_statuses s ON s.workflow_id = w.id AND s.is_initial = 1
      WHERE w.slug = 'default' AND w.is_active = 1
      LIMIT 1`,
  );
  if (!wfRows[0]) {
    console.warn("[crm] no default workflow — skip discovery task");
    return;
  }
  const [ownerRows] = await getPool().query<RowDataPacket[]>(
    `SELECT id FROM admins
      WHERE role = 'platform_owner' AND status = 'active'
      ORDER BY id ASC LIMIT 1`,
  );
  const assigneeId = ownerRows[0] ? Number(ownerRows[0].id) : null;
  const taskKey = await nextTaskKey();
  const publicId = crypto.randomUUID();
  const title = `Discovery follow-up — ${opts.companyName}`.slice(0, 255);
  const description = [
    `New discovery submitted by ${opts.contactName} <${opts.contactEmail}>.`,
    `Company: ${opts.companyName}`,
    `Discovery ID: ${opts.publicId}`,
    `Prepare Phase 1 proposal and schedule confirmation call.`,
  ].join("\n");

  const [result] = await getPool().execute<ResultSetHeader>(
    `INSERT INTO crm_tasks (
      public_id, task_key, title, description, workflow_id, status_id, priority,
      assignee_admin_id, reporter_admin_id, source, source_ref
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [
      publicId,
      taskKey,
      title,
      description,
      wfRows[0].workflow_id,
      wfRows[0].status_id,
      "high",
      assigneeId,
      assigneeId,
      "discovery",
      String(opts.submissionId),
    ],
  );
  const taskId = result.insertId;
  await getPool().execute(
    `INSERT INTO crm_task_links (task_id, entity_type, entity_id, link_role)
     VALUES (?,?,?,?)`,
    [taskId, "discovery_submission", opts.publicId, "about"],
  );
  await getPool().execute(
    `INSERT INTO crm_task_events (task_id, actor_admin_id, event_type, payload_json)
     VALUES (?,?,?,?)`,
    [
      taskId,
      null,
      "created",
      JSON.stringify({ source: "discovery", discoveryPublicId: opts.publicId }),
    ],
  );
}

function jsonCol(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  return JSON.stringify(value);
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (raw == null) return fallback;
  if (typeof raw === "object") return raw as T;
  try {
    return JSON.parse(String(raw)) as T;
  } catch {
    return fallback;
  }
}

function numOrNull(v: unknown): number | null {
  if (v === "" || v === undefined || v === null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function str(v: unknown): string {
  return v == null ? "" : String(v);
}

function newPublicId(): string {
  return crypto.randomUUID();
}

function newResumeToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

function tokenExpiry(days = 30): Date {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

function resumeUrl(publicId: string, token: string): string {
  return `${siteOrigin()}/get-started?id=${encodeURIComponent(publicId)}&token=${encodeURIComponent(token)}`;
}

async function sendEmail(opts: {
  to: string;
  subject: string;
  html: string;
  replyTo?: string | null;
  text?: string;
}): Promise<{ id?: string } | void> {
  if (process.env.VITEST === "true") return { id: "vitest-skip" };
  const client = getResend();
  if (!client) {
    console.warn("[email] RESEND_API_KEY missing — skipped send to", opts.to);
    return;
  }
  const payload: {
    from: string;
    to: string;
    subject: string;
    html: string;
    text?: string;
    replyTo?: string;
  } = {
    from: mailFrom(),
    to: opts.to,
    subject: opts.subject,
    html: opts.html,
  };
  if (opts.text) payload.text = opts.text;
  const replyTo = str(opts.replyTo).trim();
  if (replyTo) payload.replyTo = replyTo;
  const { data, error } = await client.emails.send(payload);
  if (error) throw new Error(error.message || "Resend send failed");
  return { id: data?.id };
}

/** Format "Name <email>" for Resend reply_to from the MCP-connected admin. */
export function formatAdminReplyTo(admin: {
  email: string;
  firstName?: string;
  lastName?: string;
}): string {
  const email = String(admin.email || "").trim();
  // Strip angle brackets / newlines so display names cannot break Reply-To headers.
  const name = `${admin.firstName || ""} ${admin.lastName || ""}`
    .trim()
    .replace(/[<>\r\n]/g, "")
    .replace(/\s+/g, " ");
  if (!email) return "";
  if (!name) return email;
  return `${name} <${email}>`;
}

/** Known first-party MCP client callbacks (Claude / Cursor / loopback). */
const KNOWN_MCP_REDIRECT_URIS = [
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
  "http://localhost/callback",
  "http://127.0.0.1/callback",
  "http://localhost/oauth/callback",
  "http://127.0.0.1/oauth/callback",
  "cursor://anysphere.cursor-mcp/oauth/callback",
  "https://www.cursor.com/agents/mcp/oauth/callback",
  "http://localhost:8787/callback",
  "http://127.0.0.1:8787/callback",
];

export function parseMcpRedirectUris(json: unknown): string[] {
  if (Array.isArray(json)) return json.map(String);
  if (typeof json === "string") {
    try {
      const parsed = JSON.parse(json);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function loopbackRedirectOk(requested: string, registered: string): boolean {
  try {
    const req = new URL(requested);
    const reg = new URL(registered);
    const loopbacks = new Set(["localhost", "127.0.0.1", "[::1]"]);
    if (!loopbacks.has(req.hostname) || !loopbacks.has(reg.hostname)) return false;
    return (
      req.protocol === reg.protocol
      && req.hostname === reg.hostname
      && req.pathname === reg.pathname
      && req.search === reg.search
    );
  } catch {
    return false;
  }
}

export function mcpRedirectUriAllowed(requested: string, registered: string[]): boolean {
  if (!requested) return false;
  if (registered.some((r) => r === requested || loopbackRedirectOk(requested, r))) {
    return true;
  }
  return KNOWN_MCP_REDIRECT_URIS.some(
    (r) => r === requested || loopbackRedirectOk(requested, r),
  );
}

/** DCR: known Claude/Cursor callbacks, loopback http, or cursor: — never arbitrary https. */
export function mcpRedirectUriOkForRegistration(uri: string): boolean {
  try {
    const u = new URL(uri);
    if (u.protocol === "cursor:") return true;
    if (
      u.protocol === "http:"
      && (u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]")
    ) {
      return true;
    }
    if (u.protocol === "https:") {
      return KNOWN_MCP_REDIRECT_URIS.some(
        (r) => r === uri || loopbackRedirectOk(uri, r),
      );
    }
    return false;
  } catch {
    return false;
  }
}

export function verifyPkceS256(verifier: string, challenge: string): boolean {
  if (!verifier || !challenge) return false;
  const dig = crypto.createHash("sha256").update(verifier, "utf8").digest("base64url");
  return dig === challenge;
}

/** Only allow http(s) CTAs in outbound email buttons. */
export function sanitizeEmailCtaUrl(url: string): string | null {
  const raw = String(url || "").trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.toString();
  } catch {
    return null;
  }
}

// Brand tokens (email-safe hex matching site navy / gold)
const GF_COLORS = {
  navy: "#0b1f3a",
  gold: "#C9A24B",
  stone: "#f5f1ea",
  muted: "#64748b",
  body: "#334155",
  ink: "#0f172a",
  pageBg: "#f4f5f9",
  footerBg: "#f8fafc",
  border: "#e2e8f0",
} as const;

function escapeHtml(value: string): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Staff @mention tokens in comments. Supports @"Full Name", @email, @id:123, @First, @First.Last */
export function parseStaffMentionTokens(body: string): string[] {
  const found: string[] = [];
  const re =
    /@(?:"([^"]+)"|id:(\d+)\b|([^\s@]+@[^\s@]+\.[^\s@]+)|([A-Za-z][A-Za-z0-9._-]*))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null) {
    const token = (m[1] || m[2] || m[3] || m[4] || "").trim();
    if (token) found.push(token);
  }
  return [...new Set(found.map((t) => t.toLowerCase()))];
}

export type MentionAdminCandidate = {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
};

export function resolveMentionTokensToAdminIds(
  tokens: string[],
  admins: MentionAdminCandidate[],
  excludeAdminId?: number,
): number[] {
  if (!tokens.length) return [];
  const ids = new Set<number>();

  const isExact = (token: string, a: MentionAdminCandidate): boolean => {
    const email = a.email.toLowerCase();
    const first = a.firstName.toLowerCase();
    const last = a.lastName.toLowerCase();
    const full = `${first} ${last}`.trim();
    const dotted = `${first}.${last}`.replace(/\s+/g, "");
    const underscored = `${first}_${last}`.replace(/\s+/g, "");
    return (
      token === String(a.id)
      || token === `id:${a.id}`
      || token === email
      || token === full
      || token === dotted
      || token === underscored
      || token === `${first}${last}`
    );
  };

  const isShort = (token: string, a: MentionAdminCandidate): boolean => {
    const email = a.email.toLowerCase();
    const first = a.firstName.toLowerCase();
    const last = a.lastName.toLowerCase();
    const local = email.split("@")[0] || "";
    return token === first || token === last || token === local;
  };

  for (const raw of tokens) {
    const token = raw.trim().toLowerCase();
    if (!token) continue;
    const pool = admins.filter((a) => excludeAdminId == null || a.id !== excludeAdminId);
    const exact = pool.filter((a) => isExact(token, a)).map((a) => a.id);
    if (exact.length) {
      for (const id of exact) ids.add(id);
      continue;
    }
    const short = pool.filter((a) => isShort(token, a)).map((a) => a.id);
    // Ambiguous first/last/local tokens only notify when unique.
    if (short.length === 1) ids.add(short[0]);
  }
  return [...ids];
}

function emailLogoUrl(): string {
  return `${siteOrigin()}/logo.png`;
}

function emailButton(url: string, label: string): string {
  const safe = sanitizeEmailCtaUrl(url);
  if (!safe) return "";
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 8px;">
  <tr><td style="border-radius:10px;background:${GF_COLORS.gold};">
    <a href="${escapeHtml(safe)}" style="display:inline-block;padding:14px 28px;color:${GF_COLORS.navy};text-decoration:none;font-weight:700;font-size:15px;border-radius:10px;">${escapeHtml(label)}</a>
  </td></tr></table>`;
}

/** Shared chrome: light page → white card → navy header + gold rule (Optimum-style). */
function emailLayout(opts: {
  title: string;
  preheader?: string;
  bodyHtml: string;
  footerNote?: string;
}): string {
  const year = new Date().getFullYear();
  const tagline = "Same operator. Greater possibilities.";
  const footer =
    opts.footerNote
    || `You're receiving this email from Gomez Framework.<br/>© ${year} Gomez Framework. All rights reserved.`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escapeHtml(opts.title)}</title></head>
<body style="margin:0;padding:0;background:${GF_COLORS.pageBg};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${GF_COLORS.ink};">
${opts.preheader ? `<div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(opts.preheader)}</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${GF_COLORS.pageBg};padding:40px 16px;">
  <tr><td align="center">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 8px 24px rgba(15,23,42,0.06);">
      <tr><td style="background:${GF_COLORS.navy};padding:22px 32px 18px;">
        <table width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
          <td style="vertical-align:middle;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
              <td style="vertical-align:middle;padding-right:12px;">
                <img src="${emailLogoUrl()}" alt="Gomez Framework" width="36" height="36" style="display:block;width:36px;height:36px;border:0;" />
              </td>
              <td style="vertical-align:middle;font-size:13px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#fff;">Gomez Framework</td>
            </tr></table>
          </td>
          <td align="right" style="vertical-align:middle;font-size:12px;color:${GF_COLORS.gold};font-weight:600;letter-spacing:0.02em;padding-left:12px;line-height:1.35;">${tagline}</td>
        </tr></table>
      </td></tr>
      <tr><td style="height:3px;line-height:3px;font-size:0;background:${GF_COLORS.gold};">&nbsp;</td></tr>
      <tr><td style="padding:32px;">${opts.bodyHtml}</td></tr>
      <tr><td style="padding:24px 32px;background:${GF_COLORS.footerBg};border-top:1px solid ${GF_COLORS.border};font-size:12px;color:${GF_COLORS.muted};text-align:center;line-height:1.6;">
        ${footer}
      </td></tr>
    </table>
  </td></tr>
</table></body></html>`;
}

function tplMcpStaffEmail(opts: {
  subject: string;
  body: string;
  recipientFirstName?: string;
  senderName: string;
  ctaUrl?: string | null;
  ctaLabel?: string | null;
}): { subject: string; html: string; text: string } {
  const first =
    (opts.recipientFirstName || "").trim()
    || "there";
  const bodyLooksGreeted = /^(hi|hola|hello|dear)\b/i.test(opts.body.trim());
  const greetingHtml = bodyLooksGreeted
    ? ""
    : `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:${GF_COLORS.body};">Hi ${escapeHtml(first)},</p>`;
  const safeBody = escapeHtml(opts.body).replace(/\r?\n/g, "<br/>");
  const cta =
    opts.ctaUrl
      ? emailButton(
          opts.ctaUrl,
          (opts.ctaLabel || "Open link").slice(0, 60),
        )
      : "";
  const signOff = `<p style="margin:24px 0 0;font-size:14px;line-height:1.6;color:${GF_COLORS.muted};">— ${escapeHtml(opts.senderName)}<br/><span style="font-size:12px;">Reply to this email to reach them directly.</span></p>`;
  const html = emailLayout({
    title: opts.subject,
    preheader: opts.subject,
    bodyHtml: `${greetingHtml}<div style="margin:0 0 8px;font-size:15px;line-height:1.65;color:${GF_COLORS.body};">${safeBody}</div>${cta}${signOff}`,
    footerNote: `Sent via Gomez Framework on behalf of ${escapeHtml(opts.senderName)}. Replies go to their inbox.`,
  });
  const text = `${bodyLooksGreeted ? "" : `Hi ${first},\n\n`}${opts.body}\n\n— ${opts.senderName}${opts.ctaUrl ? `\n\n${opts.ctaUrl}` : ""}`;
  return { subject: opts.subject.slice(0, 200), html, text };
}

function tplDiscoveryWelcome(opts: {
  firstName: string;
  company: string;
  resumeLink: string;
}): { subject: string; html: string } {
  const name = escapeHtml(opts.firstName || "there");
  const company = escapeHtml(opts.company);
  const headline = "You're in. We'll walk with you.";
  const body = `<h1 style="margin:0 0 16px;font-size:22px;font-weight:800;color:${GF_COLORS.ink};">${headline}</h1>
<p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:${GF_COLORS.body};">Hi ${name},</p>
<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:${GF_COLORS.body};">
  Thanks for starting the discovery for <strong>${company}</strong>. Incomplete answers are fine — save your progress and come back anytime.
</p>
${emailButton(opts.resumeLink, "Resume discovery")}
<p style="margin:8px 0 0;font-size:13px;line-height:1.5;color:${GF_COLORS.muted};">This link stays valid for 30 days.</p>`;
  return {
    subject: "Your Gomez Framework discovery — resume anytime",
    html: emailLayout({
      title: headline,
      preheader: `Continue your discovery for ${opts.company}`,
      bodyHtml: body,
    }),
  };
}

function tplDiscoveryThankYou(opts: {
  firstName: string;
  company: string;
}): { subject: string; html: string } {
  const name = escapeHtml(opts.firstName || "there");
  const company = escapeHtml(opts.company);
  const headline = "We have your discovery";
  const body = `<h1 style="margin:0 0 16px;font-size:22px;font-weight:800;color:${GF_COLORS.ink};">Thank you, ${name}.</h1>
<p style="margin:0;font-size:15px;line-height:1.6;color:${GF_COLORS.body};">
  We have your discovery for <strong>${company}</strong>. Next we will send a scoped Phase 1 proposal — modules, timeline, and cost — then schedule a follow-up call to confirm.
</p>`;
  return {
    subject: "We received your Gomez Framework discovery",
    html: emailLayout({
      title: headline,
      preheader: `Discovery received for ${opts.company}`,
      bodyHtml: body,
    }),
  };
}

function tplDiscoveryResume(opts: {
  company: string;
  resumeLink: string;
}): { subject: string; html: string } {
  const company = escapeHtml(opts.company);
  const headline = "Pick up where you left off";
  const body = `<h1 style="margin:0 0 16px;font-size:22px;font-weight:800;color:${GF_COLORS.ink};">${headline}</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:${GF_COLORS.body};">
  Your discovery for <strong>${company}</strong> is saved. Continue when you're ready — incomplete is OK.
</p>
${emailButton(opts.resumeLink, "Resume discovery")}`;
  return {
    subject: "Resume your Gomez Framework discovery",
    html: emailLayout({
      title: headline,
      preheader: `Continue your discovery for ${opts.company}`,
      bodyHtml: body,
    }),
  };
}

function tplDiscoveryAdminNotify(opts: {
  company: string;
  contactName: string;
  contactEmail: string;
  industry: string | null;
  publicId: string;
  payloadJson: string;
}): { subject: string; html: string } {
  const company = escapeHtml(opts.company);
  const contactName = escapeHtml(opts.contactName);
  const contactEmail = escapeHtml(opts.contactEmail);
  const industry = escapeHtml(opts.industry || "—");
  const publicId = escapeHtml(opts.publicId);
  const headline = "New discovery submission";
  const body = `<h1 style="margin:0 0 16px;font-size:22px;font-weight:800;color:${GF_COLORS.ink};">${headline}</h1>
<p style="margin:0 0 8px;font-size:15px;line-height:1.6;color:${GF_COLORS.body};">
  <strong>${company}</strong> — ${contactName} &lt;${contactEmail}&gt;
</p>
<p style="margin:0 0 8px;font-size:14px;line-height:1.6;color:${GF_COLORS.muted};">Industry: ${industry}</p>
<p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:${GF_COLORS.muted};">Public ID: ${publicId}</p>
<pre style="margin:0;padding:14px;background:#f1f5f9;border-radius:10px;overflow:auto;font-size:11px;line-height:1.45;color:${GF_COLORS.ink};">${escapeHtml(opts.payloadJson)}</pre>`;
  return {
    subject: `New discovery submitted — ${opts.company}`.slice(0, 200),
    html: emailLayout({
      title: headline,
      preheader: `${opts.company} — ${opts.contactName}`,
      bodyHtml: body,
    }),
  };
}

type SubmissionRow = RowDataPacket & {
  id: number;
  public_id: string;
  resume_token: string;
  resume_token_expires_at: Date | string;
  status: "draft" | "submitted";
  current_chapter: DiscoveryChapterKey;
  company_name: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string | null;
  industry: string | null;
  prepared_for: string | null;
  target_go_live: string | null;
};

async function findSubmissionByPublicId(
  publicId: string,
): Promise<SubmissionRow | null> {
  const [rows] = await getPool().query<SubmissionRow[]>(
    `SELECT * FROM discovery_submissions WHERE public_id = ? LIMIT 1`,
    [publicId],
  );
  return rows[0] || null;
}

async function assertToken(
  row: SubmissionRow,
  token: string | undefined,
): Promise<void> {
  if (!token || token !== row.resume_token) {
    const err = new Error("Invalid or missing resume token") as Error & {
      status?: number;
    };
    err.status = 401;
    throw err;
  }
  const expires = new Date(row.resume_token_expires_at).getTime();
  if (Number.isFinite(expires) && expires < Date.now()) {
    const err = new Error("Resume link expired — request a new one") as Error & {
      status?: number;
    };
    err.status = 401;
    throw err;
  }
}

async function loadPayload(
  row: SubmissionRow,
): Promise<DiscoverySubmissionPayload> {
  const id = row.id;
  const db = getPool();
  const [[outcome], [users], [pipeline], [crm], [messaging], [portals], [payments], [documents], [scheduling], [field], [integrations], [reporting], [branding], [security], [priority], [attachments]] =
    await Promise.all([
      db.query<RowDataPacket[]>(`SELECT * FROM discovery_outcome WHERE submission_id = ?`, [id]),
      db.query<RowDataPacket[]>(`SELECT * FROM discovery_users WHERE submission_id = ?`, [id]),
      db.query<RowDataPacket[]>(`SELECT * FROM discovery_pipeline WHERE submission_id = ?`, [id]),
      db.query<RowDataPacket[]>(`SELECT * FROM discovery_crm WHERE submission_id = ?`, [id]),
      db.query<RowDataPacket[]>(`SELECT * FROM discovery_messaging WHERE submission_id = ?`, [id]),
      db.query<RowDataPacket[]>(`SELECT * FROM discovery_portals WHERE submission_id = ?`, [id]),
      db.query<RowDataPacket[]>(`SELECT * FROM discovery_payments WHERE submission_id = ?`, [id]),
      db.query<RowDataPacket[]>(`SELECT * FROM discovery_documents WHERE submission_id = ?`, [id]),
      db.query<RowDataPacket[]>(`SELECT * FROM discovery_scheduling WHERE submission_id = ?`, [id]),
      db.query<RowDataPacket[]>(`SELECT * FROM discovery_field WHERE submission_id = ?`, [id]),
      db.query<RowDataPacket[]>(`SELECT * FROM discovery_integrations WHERE submission_id = ?`, [id]),
      db.query<RowDataPacket[]>(`SELECT * FROM discovery_reporting WHERE submission_id = ?`, [id]),
      db.query<RowDataPacket[]>(`SELECT * FROM discovery_branding WHERE submission_id = ?`, [id]),
      db.query<RowDataPacket[]>(`SELECT * FROM discovery_security WHERE submission_id = ?`, [id]),
      db.query<RowDataPacket[]>(`SELECT * FROM discovery_priority WHERE submission_id = ?`, [id]),
      db.query<RowDataPacket[]>(`SELECT * FROM discovery_attachments WHERE submission_id = ?`, [id]),
    ]);

  const o = outcome[0];
  const u = users[0];
  const p = pipeline[0];
  const c = crm[0];
  const m = messaging[0];
  const po = portals[0];
  const pay = payments[0];
  const doc = documents[0];
  const sch = scheduling[0];
  const f = field[0];
  const integ = integrations[0];
  const rep = reporting[0];
  const br = branding[0];
  const sec = security[0];
  const pri = priority[0];
  const att = attachments[0];

  const stages = parseJson<string[]>(p?.stages, []);
  while (stages.length < 9) stages.push("");
  const dashboard = parseJson<string[]>(rep?.dashboard_items, []);
  while (dashboard.length < 5) dashboard.push("");

  return {
    publicId: row.public_id,
    status: row.status,
    currentChapter: row.current_chapter,
    contact: {
      company_name: row.company_name || "",
      contact_name: row.contact_name || "",
      contact_email: row.contact_email || "",
      contact_phone: row.contact_phone || "",
      industry: row.industry || "",
      prepared_for: row.prepared_for || "",
      target_go_live: row.target_go_live || "",
    },
    outcome: {
      primary_pains: parseJson(o?.primary_pains, []),
      secondary_pains: parseJson(o?.secondary_pains, []),
      other_pain: str(o?.other_pain),
      success_90_days: str(o?.success_90_days),
      day_to_day_owner: str(o?.day_to_day_owner),
    },
    users: {
      staff_logins: u?.staff_logins ?? "",
      client_logins: u?.client_logins ?? "",
      partner_logins: u?.partner_logins ?? "",
      roles: parseJson(u?.roles, []),
      other_role: str(u?.other_role),
      role_visibility_notes: str(u?.role_visibility_notes),
      mobile_needs: parseJson(u?.mobile_needs, []),
      languages: parseJson(u?.languages, []),
      other_language: str(u?.other_language),
    },
    pipeline_crm: {
      stages: stages.slice(0, 9),
      all_stages_required: str(p?.all_stages_required),
      optional_stages_note: str(p?.optional_stages_note),
      stage_change_actions: parseJson(p?.stage_change_actions, []),
      other_stage_action: str(p?.other_stage_action),
      people_kinds: parseJson(c?.people_kinds, []),
      other_people_kind: str(c?.other_people_kind),
      pipeline_separate: str(c?.pipeline_separate),
      duplicate_rules: parseJson(c?.duplicate_rules, []),
      source_of_truth: parseJson(c?.source_of_truth, []),
      source_of_truth_detail: str(c?.source_of_truth_detail),
      replace_source: str(c?.replace_source),
    },
    messaging_portals: {
      channels: parseJson(m?.channels, []),
      other_channel: str(m?.other_channel),
      message_audiences: parseJson(m?.message_audiences, []),
      logging_requirement: str(m?.logging_requirement),
      staff_lines_count: m?.staff_lines_count ?? "",
      shared_line_ok: str(m?.shared_line_ok),
      need_templates: str(m?.need_templates),
      portal_types: parseJson(po?.portal_types, []),
      login_preference: str(po?.login_preference),
      portal_features: parseJson(po?.portal_features, []),
      other_portal_feature: str(po?.other_portal_feature),
    },
    ops: {
      payment_needs: parseJson(pay?.payment_needs, []),
      processor_preference: str(pay?.processor_preference),
      other_processor: str(pay?.other_processor),
      collections_workflow: str(pay?.collections_workflow),
      document_types: str(doc?.document_types),
      upload_constraints: str(doc?.upload_constraints),
      approvals: parseJson(doc?.approvals, []),
      existing_storage: parseJson(doc?.existing_storage, []),
      other_storage: str(doc?.other_storage),
      scheduling_needs: parseJson(sch?.scheduling_needs, []),
      reminder_audience: str(sch?.reminder_audience),
      preferred_timing: str(sch?.preferred_timing),
      client_ready_meaning: str(sch?.client_ready_meaning),
      field_needs: parseJson(f?.field_needs, []),
      cities_vendors: str(f?.cities_vendors),
      integration_style: parseJson(f?.integration_style, []),
    },
    strategy: {
      integrations: parseJson(integ?.integrations, []),
      other_integration: str(integ?.other_integration),
      credit_vendor_apis: str(integ?.credit_vendor_apis),
      must_keep_tools: str(integ?.must_keep_tools),
      dashboard_items: dashboard.slice(0, 5),
      manual_reports: str(rep?.manual_reports),
      ai_interest: parseJson(rep?.ai_interest, []),
      brand_model: parseJson(br?.brand_model, []),
      white_label_industry: str(br?.white_label_industry),
      public_website: str(br?.public_website),
      data_sensitivity: parseJson(sec?.data_sensitivity, []),
      regulated_detail: str(sec?.regulated_detail),
      audit_needs: parseJson(sec?.audit_needs, []),
      access_model: str(sec?.access_model),
      phase1_outcome_1: str(pri?.phase1_outcome_1),
      phase1_outcome_2: str(pri?.phase1_outcome_2),
      phase2_can_wait: str(pri?.phase2_can_wait),
      budget_ballpark: str(pri?.budget_ballpark),
      hard_deadline: str(pri?.hard_deadline),
      decision_maker: str(pri?.decision_maker),
    },
    wrap: {
      planned_attachments: parseJson(att?.planned_attachments, []),
      notes: str(att?.notes),
    },
  };
}

async function upsertOutcome(id: number, data: DiscoveryOutcomeData) {
  await getPool().execute(
    `INSERT INTO discovery_outcome (
      submission_id, primary_pains, secondary_pains, other_pain, success_90_days, day_to_day_owner
    ) VALUES (?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      primary_pains = VALUES(primary_pains),
      secondary_pains = VALUES(secondary_pains),
      other_pain = VALUES(other_pain),
      success_90_days = VALUES(success_90_days),
      day_to_day_owner = VALUES(day_to_day_owner)`,
    [
      id,
      jsonCol(data.primary_pains || []),
      jsonCol(data.secondary_pains || []),
      data.other_pain || null,
      data.success_90_days || null,
      data.day_to_day_owner || null,
    ],
  );
}

async function upsertUsers(id: number, data: DiscoveryUsersData) {
  await getPool().execute(
    `INSERT INTO discovery_users (
      submission_id, staff_logins, client_logins, partner_logins, roles, other_role,
      role_visibility_notes, mobile_needs, languages, other_language
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      staff_logins = VALUES(staff_logins),
      client_logins = VALUES(client_logins),
      partner_logins = VALUES(partner_logins),
      roles = VALUES(roles),
      other_role = VALUES(other_role),
      role_visibility_notes = VALUES(role_visibility_notes),
      mobile_needs = VALUES(mobile_needs),
      languages = VALUES(languages),
      other_language = VALUES(other_language)`,
    [
      id,
      numOrNull(data.staff_logins),
      numOrNull(data.client_logins),
      numOrNull(data.partner_logins),
      jsonCol(data.roles || []),
      data.other_role || null,
      data.role_visibility_notes || null,
      jsonCol(data.mobile_needs || []),
      jsonCol(data.languages || []),
      data.other_language || null,
    ],
  );
}

async function upsertPipelineCrm(id: number, data: DiscoveryPipelineCrmData) {
  await getPool().execute(
    `INSERT INTO discovery_pipeline (
      submission_id, stages, all_stages_required, optional_stages_note,
      stage_change_actions, other_stage_action
    ) VALUES (?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      stages = VALUES(stages),
      all_stages_required = VALUES(all_stages_required),
      optional_stages_note = VALUES(optional_stages_note),
      stage_change_actions = VALUES(stage_change_actions),
      other_stage_action = VALUES(other_stage_action)`,
    [
      id,
      jsonCol(data.stages || []),
      data.all_stages_required || null,
      data.optional_stages_note || null,
      jsonCol(data.stage_change_actions || []),
      data.other_stage_action || null,
    ],
  );
  await getPool().execute(
    `INSERT INTO discovery_crm (
      submission_id, people_kinds, other_people_kind, pipeline_separate,
      duplicate_rules, source_of_truth, source_of_truth_detail, replace_source
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      people_kinds = VALUES(people_kinds),
      other_people_kind = VALUES(other_people_kind),
      pipeline_separate = VALUES(pipeline_separate),
      duplicate_rules = VALUES(duplicate_rules),
      source_of_truth = VALUES(source_of_truth),
      source_of_truth_detail = VALUES(source_of_truth_detail),
      replace_source = VALUES(replace_source)`,
    [
      id,
      jsonCol(data.people_kinds || []),
      data.other_people_kind || null,
      data.pipeline_separate || null,
      jsonCol(data.duplicate_rules || []),
      jsonCol(data.source_of_truth || []),
      data.source_of_truth_detail || null,
      data.replace_source || null,
    ],
  );
}

async function upsertMessagingPortals(
  id: number,
  data: DiscoveryMessagingPortalsData,
) {
  await getPool().execute(
    `INSERT INTO discovery_messaging (
      submission_id, channels, other_channel, message_audiences, logging_requirement,
      staff_lines_count, shared_line_ok, need_templates
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      channels = VALUES(channels),
      other_channel = VALUES(other_channel),
      message_audiences = VALUES(message_audiences),
      logging_requirement = VALUES(logging_requirement),
      staff_lines_count = VALUES(staff_lines_count),
      shared_line_ok = VALUES(shared_line_ok),
      need_templates = VALUES(need_templates)`,
    [
      id,
      jsonCol(data.channels || []),
      data.other_channel || null,
      jsonCol(data.message_audiences || []),
      data.logging_requirement || null,
      numOrNull(data.staff_lines_count),
      data.shared_line_ok || null,
      data.need_templates || null,
    ],
  );
  await getPool().execute(
    `INSERT INTO discovery_portals (
      submission_id, portal_types, login_preference, portal_features, other_portal_feature
    ) VALUES (?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      portal_types = VALUES(portal_types),
      login_preference = VALUES(login_preference),
      portal_features = VALUES(portal_features),
      other_portal_feature = VALUES(other_portal_feature)`,
    [
      id,
      jsonCol(data.portal_types || []),
      data.login_preference || null,
      jsonCol(data.portal_features || []),
      data.other_portal_feature || null,
    ],
  );
}

async function upsertOps(id: number, data: DiscoveryOpsData) {
  await getPool().execute(
    `INSERT INTO discovery_payments (
      submission_id, payment_needs, processor_preference, other_processor, collections_workflow
    ) VALUES (?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      payment_needs = VALUES(payment_needs),
      processor_preference = VALUES(processor_preference),
      other_processor = VALUES(other_processor),
      collections_workflow = VALUES(collections_workflow)`,
    [
      id,
      jsonCol(data.payment_needs || []),
      data.processor_preference || null,
      data.other_processor || null,
      data.collections_workflow || null,
    ],
  );
  await getPool().execute(
    `INSERT INTO discovery_documents (
      submission_id, document_types, upload_constraints, approvals, existing_storage, other_storage
    ) VALUES (?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      document_types = VALUES(document_types),
      upload_constraints = VALUES(upload_constraints),
      approvals = VALUES(approvals),
      existing_storage = VALUES(existing_storage),
      other_storage = VALUES(other_storage)`,
    [
      id,
      data.document_types || null,
      data.upload_constraints || null,
      jsonCol(data.approvals || []),
      jsonCol(data.existing_storage || []),
      data.other_storage || null,
    ],
  );
  await getPool().execute(
    `INSERT INTO discovery_scheduling (
      submission_id, scheduling_needs, reminder_audience, preferred_timing, client_ready_meaning
    ) VALUES (?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      scheduling_needs = VALUES(scheduling_needs),
      reminder_audience = VALUES(reminder_audience),
      preferred_timing = VALUES(preferred_timing),
      client_ready_meaning = VALUES(client_ready_meaning)`,
    [
      id,
      jsonCol(data.scheduling_needs || []),
      data.reminder_audience || null,
      data.preferred_timing || null,
      data.client_ready_meaning || null,
    ],
  );
  await getPool().execute(
    `INSERT INTO discovery_field (
      submission_id, field_needs, cities_vendors, integration_style
    ) VALUES (?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      field_needs = VALUES(field_needs),
      cities_vendors = VALUES(cities_vendors),
      integration_style = VALUES(integration_style)`,
    [
      id,
      jsonCol(data.field_needs || []),
      data.cities_vendors || null,
      jsonCol(data.integration_style || []),
    ],
  );
}

async function upsertStrategy(id: number, data: DiscoveryStrategyData) {
  await getPool().execute(
    `INSERT INTO discovery_integrations (
      submission_id, integrations, other_integration, credit_vendor_apis, must_keep_tools
    ) VALUES (?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      integrations = VALUES(integrations),
      other_integration = VALUES(other_integration),
      credit_vendor_apis = VALUES(credit_vendor_apis),
      must_keep_tools = VALUES(must_keep_tools)`,
    [
      id,
      jsonCol(data.integrations || []),
      data.other_integration || null,
      data.credit_vendor_apis || null,
      data.must_keep_tools || null,
    ],
  );
  await getPool().execute(
    `INSERT INTO discovery_reporting (
      submission_id, dashboard_items, manual_reports, ai_interest
    ) VALUES (?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      dashboard_items = VALUES(dashboard_items),
      manual_reports = VALUES(manual_reports),
      ai_interest = VALUES(ai_interest)`,
    [
      id,
      jsonCol(data.dashboard_items || []),
      data.manual_reports || null,
      jsonCol(data.ai_interest || []),
    ],
  );
  await getPool().execute(
    `INSERT INTO discovery_branding (
      submission_id, brand_model, white_label_industry, public_website
    ) VALUES (?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      brand_model = VALUES(brand_model),
      white_label_industry = VALUES(white_label_industry),
      public_website = VALUES(public_website)`,
    [
      id,
      jsonCol(data.brand_model || []),
      data.white_label_industry || null,
      data.public_website || null,
    ],
  );
  await getPool().execute(
    `INSERT INTO discovery_security (
      submission_id, data_sensitivity, regulated_detail, audit_needs, access_model
    ) VALUES (?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      data_sensitivity = VALUES(data_sensitivity),
      regulated_detail = VALUES(regulated_detail),
      audit_needs = VALUES(audit_needs),
      access_model = VALUES(access_model)`,
    [
      id,
      jsonCol(data.data_sensitivity || []),
      data.regulated_detail || null,
      jsonCol(data.audit_needs || []),
      data.access_model || null,
    ],
  );
  await getPool().execute(
    `INSERT INTO discovery_priority (
      submission_id, phase1_outcome_1, phase1_outcome_2, phase2_can_wait,
      budget_ballpark, hard_deadline, decision_maker
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      phase1_outcome_1 = VALUES(phase1_outcome_1),
      phase1_outcome_2 = VALUES(phase1_outcome_2),
      phase2_can_wait = VALUES(phase2_can_wait),
      budget_ballpark = VALUES(budget_ballpark),
      hard_deadline = VALUES(hard_deadline),
      decision_maker = VALUES(decision_maker)`,
    [
      id,
      data.phase1_outcome_1 || null,
      data.phase1_outcome_2 || null,
      data.phase2_can_wait || null,
      data.budget_ballpark || null,
      data.hard_deadline || null,
      data.decision_maker || null,
    ],
  );
}

async function upsertWrap(id: number, data: DiscoveryWrapData) {
  await getPool().execute(
    `INSERT INTO discovery_attachments (
      submission_id, planned_attachments, notes
    ) VALUES (?, ?, ?)
    ON DUPLICATE KEY UPDATE
      planned_attachments = VALUES(planned_attachments),
      notes = VALUES(notes)`,
    [id, jsonCol(data.planned_attachments || []), data.notes || null],
  );
}

async function saveChapterData(
  id: number,
  chapter: DiscoveryChapterKey,
  data: unknown,
) {
  switch (chapter) {
    case "contact": {
      const d = data as DiscoveryContactData;
      await getPool().execute(
        `UPDATE discovery_submissions SET
          company_name = ?, contact_name = ?, contact_email = ?,
          contact_phone = ?, industry = ?, prepared_for = ?, target_go_live = ?
         WHERE id = ?`,
        [
          d.company_name?.trim() || "",
          d.contact_name?.trim() || "",
          d.contact_email?.trim().toLowerCase() || "",
          d.contact_phone?.trim() || null,
          d.industry?.trim() || null,
          d.prepared_for?.trim() || null,
          d.target_go_live?.trim() || null,
          id,
        ],
      );
      break;
    }
    case "outcome":
      await upsertOutcome(id, data as DiscoveryOutcomeData);
      break;
    case "users":
      await upsertUsers(id, data as DiscoveryUsersData);
      break;
    case "pipeline_crm":
      await upsertPipelineCrm(id, data as DiscoveryPipelineCrmData);
      break;
    case "messaging_portals":
      await upsertMessagingPortals(id, data as DiscoveryMessagingPortalsData);
      break;
    case "ops":
      await upsertOps(id, data as DiscoveryOpsData);
      break;
    case "strategy":
      await upsertStrategy(id, data as DiscoveryStrategyData);
      break;
    case "wrap":
      await upsertWrap(id, data as DiscoveryWrapData);
      break;
    default: {
      const err = new Error("Unknown chapter") as Error & { status?: number };
      err.status = 400;
      throw err;
    }
  }
}

function nextChapter(key: DiscoveryChapterKey): DiscoveryChapterKey {
  const idx = CHAPTER_ORDER.indexOf(key);
  if (idx < 0 || idx >= CHAPTER_ORDER.length - 1) return key;
  return CHAPTER_ORDER[idx + 1];
}

function buildApp(): Express {
  const app = express();
  app.set("trust proxy", 1);

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || CORS_ALLOWED_ORIGINS.includes(origin)) {
          return callback(null, true);
        }
        console.warn(`[cors] blocked origin: ${origin}`);
        return callback(null, false);
      },
      credentials: true,
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true }));

  app.use((req: Request, res: Response, next: NextFunction) => {
    const start = Date.now();
    res.on("finish", () => {
      const ms = Date.now() - start;
      const status = res.statusCode;
      const color =
        status >= 500 ? "\x1b[31m" : status >= 400 ? "\x1b[33m" : "\x1b[32m";
      console.log(
        `${color}${req.method}\x1b[0m ${req.path} → ${color}${status}\x1b[0m (${ms}ms)`,
      );
    });
    next();
  });

  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      timestamp: new Date().toISOString(),
      prod: IS_PROD,
    });
  });

  app.get("/api/ping", (_req, res) => {
    res.json({ message: "pong" });
  });

  app.get("/api/demo", (_req, res) => {
    const response: DemoResponse = {
      message: "Hello from Gomez Framework API",
    };
    res.json(response);
  });

  // ============================================================
  // ADMIN AUTH
  // ============================================================

  app.post("/api/auth/admin/request-otp", async (req, res) => {
    try {
      const email = str(req.body?.email).trim().toLowerCase();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: "Email required" });
      }
      if (hitRateLimit(`otp-req:admin:${email}`, 8, 15 * 60_000)) {
        return res
          .status(429)
          .json({ error: "Too many requests. Please try again later." });
      }
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT id, first_name, status FROM admins WHERE email = ? LIMIT 1`,
        [email],
      );
      if (!rows[0]) {
        // Avoid enumeration — same message shape as success path delay
        console.warn(`[auth] request-otp unknown email ${email}`);
        return res.json({
          ok: true,
          channel: "email",
          message: "If that email is on the team, a code is on the way.",
        });
      }
      if (rows[0].status !== "active") {
        return res.status(403).json({
          error: "This staff account is not active.",
          code: "ACCOUNT_INACTIVE",
        });
      }
      const code = await createAdminOtp(Number(rows[0].id), "login", req.ip);
      const tpl = tplAdminOtpLogin({
        firstName: String(rows[0].first_name),
        code,
      });
      await sendEmail({ to: email, subject: tpl.subject, html: tpl.html });
      return res.json({
        ok: true,
        channel: "email",
        message: "If that email is on the team, a code is on the way.",
      });
    } catch (err) {
      console.error("[auth] request-otp", err);
      return res.status(503).json({
        error: "Service temporarily unavailable. Please try again shortly.",
      });
    }
  });

  app.post("/api/auth/admin/verify-otp", async (req, res) => {
    try {
      const email = str(req.body?.email).trim().toLowerCase();
      const code = normalizeOtpCode(str(req.body?.code));
      const rememberDevice = Boolean(req.body?.rememberDevice);
      if (!email || code.length !== 6) {
        return res.status(400).json({ error: "Missing fields" });
      }
      if (hitRateLimit(`otp-verify:admin:${email}`, 20, 15 * 60_000)) {
        return res
          .status(429)
          .json({ error: "Too many attempts. Please try again later." });
      }
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT * FROM admins WHERE email = ? AND status = 'active' LIMIT 1`,
        [email],
      );
      if (!rows[0]) {
        return res.status(401).json({ error: "Invalid or expired code" });
      }
      const ok = await consumeAdminOtp(Number(rows[0].id), code, "login");
      if (!ok) {
        return res.status(401).json({ error: "Invalid or expired code" });
      }
      await getPool().execute(
        `UPDATE admins SET last_login_at = NOW() WHERE id = ?`,
        [rows[0].id],
      );
      const token = await createAdminSession({
        adminId: Number(rows[0].id),
        email: String(rows[0].email),
        rememberDevice,
        ip: req.ip,
        userAgent: req.get("user-agent") || undefined,
      });
      setAdminSessionCookie(res, token, rememberDevice);
      if (rememberDevice) {
        await trustAdminDevice({
          adminId: Number(rows[0].id),
          res,
          ip: req.ip,
          userAgent: req.get("user-agent") || undefined,
        });
      }
      const user = mapAdminRow(rows[0]);
      return res.json({ user });
    } catch (err) {
      console.error("[auth] verify-otp", err);
      return res.status(500).json({ error: "Could not verify code." });
    }
  });

  app.get("/api/auth/admin/me", requireAdmin, async (req: AuthedRequest, res) => {
    return res.json({ user: req.admin });
  });

  app.post("/api/auth/logout", async (req, res) => {
    const token = readAdminToken(req);
    if (token) await revokeAdminSession(token);
    clearAdminCookies(res);
    return res.json({ ok: true });
  });

  // ============================================================
  // ADMIN TEAM
  // ============================================================

  app.get(
    "/api/admin/team",
    requireAdmin,
    async (_req: AuthedRequest, res) => {
      try {
        const [rows] = await getPool().query<RowDataPacket[]>(
          `SELECT * FROM admins
            ORDER BY
              FIELD(status, 'active', 'suspended', 'inactive'),
              FIELD(role, 'platform_owner', 'admin'),
              first_name ASC, last_name ASC`,
        );
        const response: TeamListResponse = {
          members: rows.map(mapAdminRow),
        };
        return res.json(response);
      } catch (err) {
        console.error("[admin] team", err);
        return res.status(500).json({ error: "Could not load team." });
      }
    },
  );

  // ============================================================
  // ADMIN CRM — TASKS / CALENDAR / DOCS / REMINDERS / NOTIFS / MCP
  // ============================================================

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 12 * 1024 * 1024 },
  });

  function mapTaskListRow(r: RowDataPacket) {
    return {
      id: Number(r.id),
      publicId: String(r.public_id),
      taskKey: String(r.task_key),
      title: String(r.title),
      priority: r.priority as CrmTaskPriority,
      statusId: Number(r.status_id),
      statusKey: String(r.status_key),
      statusName: String(r.status_name),
      statusColor: r.status_color ? String(r.status_color) : null,
      assigneeAdminId:
        r.assignee_admin_id != null ? Number(r.assignee_admin_id) : null,
      assigneeName: r.assignee_name ? String(r.assignee_name) : null,
      dueAt: r.due_at ? new Date(r.due_at).toISOString() : null,
      startAt: r.start_at ? new Date(r.start_at).toISOString() : null,
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  async function loadTaskDetail(publicId: string) {
    const [rows] = await getPool().query<RowDataPacket[]>(
      `SELECT t.*, s.key_slug AS status_key, s.name AS status_name, s.color AS status_color,
              CONCAT(a.first_name, ' ', a.last_name) AS assignee_name
         FROM crm_tasks t
         JOIN crm_workflow_statuses s ON s.id = t.status_id
         LEFT JOIN admins a ON a.id = t.assignee_admin_id
        WHERE t.public_id = ? AND t.deleted_at IS NULL LIMIT 1`,
      [publicId],
    );
    if (!rows[0]) return null;
    const t = rows[0];
    const taskId = Number(t.id);
    const [checklist] = await getPool().query<RowDataPacket[]>(
      `SELECT * FROM crm_task_checklist_items WHERE task_id = ? ORDER BY sort_order, id`,
      [taskId],
    );
    const [commentsDesc] = await getPool().query<RowDataPacket[]>(
      `SELECT c.*, CONCAT(ad.first_name,' ',ad.last_name) AS author_name
         FROM crm_task_comments c
         JOIN admins ad ON ad.id = c.author_admin_id
        WHERE c.task_id = ? AND c.deleted_at IS NULL
        ORDER BY c.id DESC LIMIT 100`,
      [taskId],
    );
    const comments = [...commentsDesc].reverse();
    const [watchers] = await getPool().query<RowDataPacket[]>(
      `SELECT admin_id FROM crm_task_watchers WHERE task_id = ?`,
      [taskId],
    );
    const [deps] = await getPool().query<RowDataPacket[]>(
      `SELECT d.*, ot.task_key AS depends_on_task_key
         FROM crm_task_dependencies d
         JOIN crm_tasks ot ON ot.id = d.depends_on_task_id
        WHERE d.task_id = ?`,
      [taskId],
    );
    const [timeEntries] = await getPool().query<RowDataPacket[]>(
      `SELECT * FROM crm_time_entries WHERE task_id = ? ORDER BY id DESC LIMIT 50`,
      [taskId],
    );
    const [events] = await getPool().query<RowDataPacket[]>(
      `SELECT * FROM crm_task_events WHERE task_id = ? ORDER BY id DESC LIMIT 80`,
      [taskId],
    );
    const [documents] = await getPool().query<RowDataPacket[]>(
      `SELECT d.public_id, d.title, d.filename, d.blob_url, l.link_role
         FROM crm_document_links l
         JOIN crm_documents d ON d.id = l.document_id AND d.deleted_at IS NULL
        WHERE l.entity_type = 'task' AND l.entity_id = ?
        ORDER BY d.id DESC`,
      [String(t.public_id)],
    );
    const base = mapTaskListRow({
      ...t,
      status_key: t.status_key,
      status_name: t.status_name,
      status_color: t.status_color,
      assignee_name: t.assignee_name,
    });
    return {
      ...base,
      description: t.description ? String(t.description) : null,
      extraNotes: t.extra_notes ? String(t.extra_notes) : null,
      workflowId: Number(t.workflow_id),
      reporterAdminId:
        t.reporter_admin_id != null ? Number(t.reporter_admin_id) : null,
      parentTaskId: t.parent_task_id != null ? Number(t.parent_task_id) : null,
      blockedReason: t.blocked_reason ? String(t.blocked_reason) : null,
      estimateMinutes:
        t.estimate_minutes != null ? Number(t.estimate_minutes) : null,
      version: Number(t.version),
      watchers: watchers.map((w) => Number(w.admin_id)),
      checklist: checklist.map((c) => ({
        id: Number(c.id),
        title: String(c.title),
        isDone: !!c.is_done,
        required: !!c.required,
        sortOrder: Number(c.sort_order),
      })),
      comments: comments.map((c) => ({
        id: Number(c.id),
        body: String(c.body),
        authorAdminId: Number(c.author_admin_id),
        authorName: String(c.author_name),
        createdAt: new Date(c.created_at).toISOString(),
      })),
      dependencies: deps.map((d) => ({
        id: Number(d.id),
        dependsOnTaskId: Number(d.depends_on_task_id),
        dependsOnTaskKey: String(d.depends_on_task_key),
        depType: d.dep_type as "blocks" | "blocked_by" | "relates",
      })),
      timeEntries: timeEntries.map((e) => ({
        id: Number(e.id),
        minutes: Number(e.minutes),
        note: e.note ? String(e.note) : null,
        adminId: Number(e.admin_id),
        workedOn: e.worked_on ? String(e.worked_on).slice(0, 10) : null,
        createdAt: new Date(e.created_at).toISOString(),
      })),
      events: events.map((e) => ({
        id: Number(e.id),
        eventType: String(e.event_type),
        payload: parseJson(e.payload_json, null),
        actorAdminId:
          e.actor_admin_id != null ? Number(e.actor_admin_id) : null,
        createdAt: new Date(e.created_at).toISOString(),
      })),
      documents: documents.map((d) => ({
        publicId: String(d.public_id),
        title: String(d.title),
        filename: String(d.filename),
        blobUrl: d.blob_url ? String(d.blob_url) : null,
        linkRole: d.link_role ? String(d.link_role) : null,
      })),
    };
  }

  async function pushAdminNotification(opts: {
    adminId: number;
    kind: string;
    title: string;
    body?: string;
    href?: string;
    entityType?: string;
    entityId?: string;
  }) {
    await getPool().execute(
      `INSERT INTO admin_notifications
        (admin_id, kind, title, body, href, entity_type, entity_id)
       VALUES (?,?,?,?,?,?,?)`,
      [
        opts.adminId,
        opts.kind,
        opts.title.slice(0, 255),
        opts.body || null,
        opts.href || null,
        opts.entityType || null,
        opts.entityId || null,
      ],
    );
  }

  async function notifyTaskCommentMentions(opts: {
    body: string;
    author: AdminUser;
    taskId: number;
    publicId: string;
    taskKey: string;
    title: string;
  }) {
    const tokens = parseStaffMentionTokens(opts.body);
    if (!tokens.length) return [];
    const [adminRows] = await getPool().query<RowDataPacket[]>(
      `SELECT id, email, first_name, last_name FROM admins WHERE status = 'active'`,
    );
    const candidates: MentionAdminCandidate[] = adminRows.map((r) => ({
      id: Number(r.id),
      email: String(r.email),
      firstName: String(r.first_name || ""),
      lastName: String(r.last_name || ""),
    }));
    const mentionedIds = resolveMentionTokensToAdminIds(
      tokens,
      candidates,
      opts.author.id,
    );
    if (!mentionedIds.length) return [];

    const authorName = `${opts.author.firstName} ${opts.author.lastName}`.trim();
    const href = `/admin/tasks?open=${opts.publicId}`;
    const snippet = opts.body.length > 280 ? `${opts.body.slice(0, 277)}…` : opts.body;

    for (const adminId of mentionedIds) {
      const target = candidates.find((a) => a.id === adminId);
      if (!target) continue;
      await pushAdminNotification({
        adminId,
        kind: "task_mention",
        title: `${opts.taskKey}: you were mentioned`,
        body: `${authorName}: ${snippet}`.slice(0, 500),
        href,
        entityType: "task",
        entityId: opts.publicId,
      });
      await getPool().execute(
        `INSERT IGNORE INTO crm_task_watchers (task_id, admin_id) VALUES (?,?)`,
        [opts.taskId, adminId],
      );
      const subject = `Mentioned on ${opts.taskKey}: ${opts.title}`.slice(0, 200);
      const html = emailLayout({
        title: subject,
        preheader: `${authorName} mentioned you on ${opts.taskKey}`,
        bodyHtml: `<h1 style="margin:0 0 12px;font-size:20px;font-weight:800;color:${GF_COLORS.ink}">${escapeHtml(opts.taskKey)}</h1>
<p style="margin:0 0 12px;color:${GF_COLORS.body}">Hi ${escapeHtml(target.firstName || "there")}, <strong>${escapeHtml(authorName)}</strong> mentioned you on <strong>${escapeHtml(opts.title)}</strong>.</p>
<blockquote style="margin:0 0 16px;padding:12px 16px;border-left:3px solid ${GF_COLORS.gold};background:${GF_COLORS.stone};color:${GF_COLORS.body};white-space:pre-wrap;">${escapeHtml(snippet)}</blockquote>
${emailButton(`${siteOrigin()}${href}`, "Open task")}`,
      });
      void sendEmail({
        to: target.email,
        subject,
        html,
      }).catch((err) => console.error("[crm] mention email", err));
    }
    return mentionedIds;
  }

  async function insertTaskComment(opts: {
    taskRow: RowDataPacket;
    author: AdminUser;
    body: string;
  }) {
    const body = opts.body.trim().slice(0, 8000);
    if (!body) throw new Error("empty comment");
    const taskId = Number(opts.taskRow.id);
    const publicId = String(opts.taskRow.public_id);
    const taskKey = String(opts.taskRow.task_key);
    const title = String(opts.taskRow.title);
    await getPool().execute(
      `INSERT INTO crm_task_comments (task_id, author_admin_id, body) VALUES (?,?,?)`,
      [taskId, opts.author.id, body],
    );
    await getPool().execute(
      `INSERT INTO crm_task_events (task_id, actor_admin_id, event_type, payload_json) VALUES (?,?,?,?)`,
      [taskId, opts.author.id, "commented", JSON.stringify({ body: body.slice(0, 200) })],
    );
    const mentionedIds = await notifyTaskCommentMentions({
      body,
      author: opts.author,
      taskId,
      publicId,
      taskKey,
      title,
    });
    return { publicId, mentionedIds };
  }

  async function fireTaskAssignedReminders(opts: {
    taskId: number;
    taskKey: string;
    title: string;
    assigneeId: number;
    dueAt: string | null;
    publicId: string;
  }) {
    await pushAdminNotification({
      adminId: opts.assigneeId,
      kind: "task_assigned",
      title: `Assigned ${opts.taskKey}`,
      body: opts.title,
      href: `/admin/tasks?open=${opts.publicId}`,
      entityType: "task",
      entityId: opts.publicId,
    });
    const [adminRows] = await getPool().query<RowDataPacket[]>(
      `SELECT email, first_name FROM admins WHERE id = ? LIMIT 1`,
      [opts.assigneeId],
    );
    if (adminRows[0]) {
      const subject = `Assigned: ${opts.taskKey} ${opts.title}`.slice(0, 200);
      const html = emailLayout({
        title: subject,
        preheader: opts.title,
        bodyHtml: `<h1 style="margin:0 0 12px;font-size:20px;font-weight:800;color:${GF_COLORS.ink}">${escapeHtml(opts.taskKey)}</h1>
<p style="margin:0 0 12px;color:${GF_COLORS.body}">Hi ${escapeHtml(String(adminRows[0].first_name))}, you were assigned <strong>${escapeHtml(opts.title)}</strong>.</p>
${opts.dueAt ? `<p style="color:${GF_COLORS.muted}">Due: ${escapeHtml(opts.dueAt)}</p>` : ""}
${emailButton(`${siteOrigin()}/admin/tasks?open=${opts.publicId}`, "Open task")}`,
      });
      void sendEmail({
        to: String(adminRows[0].email),
        subject,
        html,
      }).catch((err) => console.error("[reminders] assign email", err));
    }
  }

  app.get("/api/admin/workflows", requireAdmin, async (_req, res) => {
    try {
      const [workflows] = await getPool().query<RowDataPacket[]>(
        `SELECT * FROM crm_workflows WHERE is_active = 1 ORDER BY is_default DESC, id`,
      );
      const [statuses] = await getPool().query<RowDataPacket[]>(
        `SELECT * FROM crm_workflow_statuses ORDER BY workflow_id, sort_order, id`,
      );
      const byWf = new Map<number, RowDataPacket[]>();
      for (const s of statuses) {
        const wid = Number(s.workflow_id);
        if (!byWf.has(wid)) byWf.set(wid, []);
        byWf.get(wid)!.push(s);
      }
      return res.json({
        workflows: workflows.map((w) => ({
          id: Number(w.id),
          publicId: String(w.public_id),
          name: String(w.name),
          slug: String(w.slug),
          isDefault: !!w.is_default,
          statuses: (byWf.get(Number(w.id)) || []).map((s) => ({
            id: Number(s.id),
            keySlug: String(s.key_slug),
            name: String(s.name),
            category: s.category,
            color: s.color ? String(s.color) : null,
            sortOrder: Number(s.sort_order),
            isInitial: !!s.is_initial,
            isTerminal: !!s.is_terminal,
          })),
        })),
      });
    } catch (err) {
      console.error("[crm] workflows", err);
      return res.status(500).json({ error: "Could not load workflows." });
    }
  });

  app.get("/api/admin/tasks", requireAdmin, async (req, res) => {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
      const offset = (page - 1) * limit;
      const q = str(req.query.q).trim();
      const statusKey = str(req.query.statusKey).trim();
      const assignee = req.query.assigneeAdminId
        ? Number(req.query.assigneeAdminId)
        : null;
      const where: string[] = ["t.deleted_at IS NULL"];
      const params: unknown[] = [];
      if (q) {
        where.push("(t.title LIKE ? OR t.task_key LIKE ? OR t.description LIKE ?)");
        const like = `%${q}%`;
        params.push(like, like, like);
      }
      if (statusKey) {
        where.push("s.key_slug = ?");
        params.push(statusKey);
      }
      if (assignee) {
        where.push("t.assignee_admin_id = ?");
        params.push(assignee);
      }
      const whereSql = where.join(" AND ");
      const [countRows] = await getPool().query<RowDataPacket[]>(
        `SELECT COUNT(*) AS n FROM crm_tasks t
          JOIN crm_workflow_statuses s ON s.id = t.status_id
         WHERE ${whereSql}`,
        params,
      );
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT t.*, s.key_slug AS status_key, s.name AS status_name, s.color AS status_color,
                CONCAT(a.first_name,' ',a.last_name) AS assignee_name
           FROM crm_tasks t
           JOIN crm_workflow_statuses s ON s.id = t.status_id
           LEFT JOIN admins a ON a.id = t.assignee_admin_id
          WHERE ${whereSql}
          ORDER BY t.updated_at DESC
          LIMIT ? OFFSET ?`,
        [...params, limit, offset],
      );
      return res.json({
        tasks: rows.map(mapTaskListRow),
        page,
        limit,
        total: Number(countRows[0]?.n || 0),
      });
    } catch (err) {
      console.error("[crm] tasks list", err);
      return res.status(500).json({ error: "Could not load tasks." });
    }
  });

  app.get("/api/admin/tasks/:publicId", requireAdmin, async (req, res) => {
    try {
      const task = await loadTaskDetail(str(req.params.publicId));
      if (!task) return res.status(404).json({ error: "Task not found." });
      return res.json({ task });
    } catch (err) {
      console.error("[crm] task get", err);
      return res.status(500).json({ error: "Could not load task." });
    }
  });

  app.post("/api/admin/tasks", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const title = str(req.body?.title).trim();
      if (!title) return res.status(400).json({ error: "Title required." });
      const [wf] = await getPool().query<RowDataPacket[]>(
        `SELECT w.id AS workflow_id, s.id AS status_id
           FROM crm_workflows w
           JOIN crm_workflow_statuses s ON s.workflow_id = w.id AND s.is_initial = 1
          WHERE w.is_default = 1 LIMIT 1`,
      );
      if (!wf[0]) return res.status(500).json({ error: "No default workflow." });
      const statusId = Number(req.body?.statusId) || Number(wf[0].status_id);
      const taskKey = await nextTaskKey();
      const publicId = crypto.randomUUID();
      const assigneeId = req.body?.assigneeAdminId ? Number(req.body.assigneeAdminId) : null;
      const dueAt = req.body?.dueAt ? new Date(String(req.body.dueAt)) : null;
      const startAt = req.body?.startAt ? new Date(String(req.body.startAt)) : null;
      const priority = str(req.body?.priority) || "medium";
      const [ins] = await getPool().execute<ResultSetHeader>(
        `INSERT INTO crm_tasks (
          public_id, task_key, title, description, extra_notes, workflow_id, status_id,
          priority, assignee_admin_id, reporter_admin_id, due_at, start_at, source
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          publicId, taskKey, title.slice(0, 255), str(req.body?.description) || null,
          str(req.body?.extraNotes) || null, wf[0].workflow_id, statusId, priority,
          assigneeId, req.admin!.id,
          dueAt && !Number.isNaN(dueAt.getTime()) ? dueAt : null,
          startAt && !Number.isNaN(startAt.getTime()) ? startAt : null, "manual",
        ],
      );
      const watcherIds: number[] = Array.isArray(req.body?.watcherAdminIds)
        ? req.body.watcherAdminIds.map(Number).filter(Boolean) : [];
      for (const wid of watcherIds) {
        await getPool().execute(`INSERT IGNORE INTO crm_task_watchers (task_id, admin_id) VALUES (?,?)`, [ins.insertId, wid]);
      }
      await getPool().execute(
        `INSERT INTO crm_task_events (task_id, actor_admin_id, event_type, payload_json) VALUES (?,?,?,?)`,
        [ins.insertId, req.admin!.id, "created", JSON.stringify({ title })],
      );
      if (assigneeId) {
        void fireTaskAssignedReminders({
          taskId: ins.insertId, taskKey, title, assigneeId,
          dueAt: dueAt ? dueAt.toISOString() : null, publicId,
        });
      }
      {
        const [createdRows] = await getPool().query<RowDataPacket[]>(
          `SELECT * FROM crm_tasks WHERE id = ? LIMIT 1`, [ins.insertId],
        );
        if (createdRows[0]?.due_at) void scheduleDueRemindersForTask(createdRows[0]);
      }
      return res.status(201).json({ task: await loadTaskDetail(publicId) });
    } catch (err) {
      console.error("[crm] task create", err);
      return res.status(500).json({ error: "Could not create task." });
    }
  });

  app.patch("/api/admin/tasks/:publicId", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT * FROM crm_tasks WHERE public_id = ? AND deleted_at IS NULL LIMIT 1`,
        [str(req.params.publicId)],
      );
      if (!rows[0]) return res.status(404).json({ error: "Task not found." });
      const expected = Number(req.body?.expectedVersion);
      if (expected && expected !== Number(rows[0].version)) {
        return res.status(409).json({ error: "Version conflict. Reload the task." });
      }
      const prevAssignee = rows[0].assignee_admin_id ? Number(rows[0].assignee_admin_id) : null;
      const fields: string[] = [];
      const vals: unknown[] = [];
      const set = (col: string, val: unknown) => { fields.push(`${col} = ?`); vals.push(val); };
      if (req.body?.title != null) set("title", str(req.body.title).slice(0, 255));
      if (req.body?.description !== undefined) set("description", str(req.body.description) || null);
      if (req.body?.extraNotes !== undefined) set("extra_notes", str(req.body.extraNotes) || null);
      if (req.body?.priority != null) set("priority", str(req.body.priority));
      if (req.body?.assigneeAdminId !== undefined) {
        set("assignee_admin_id", req.body.assigneeAdminId ? Number(req.body.assigneeAdminId) : null);
      }
      if (req.body?.dueAt !== undefined) {
        const d = req.body.dueAt ? new Date(String(req.body.dueAt)) : null;
        set("due_at", d && !Number.isNaN(d.getTime()) ? d : null);
      }
      if (req.body?.startAt !== undefined) {
        const d = req.body.startAt ? new Date(String(req.body.startAt)) : null;
        set("start_at", d && !Number.isNaN(d.getTime()) ? d : null);
      }
      if (req.body?.blockedReason !== undefined) set("blocked_reason", str(req.body.blockedReason) || null);
      if (req.body?.estimateMinutes !== undefined) {
        set("estimate_minutes", req.body.estimateMinutes != null ? Number(req.body.estimateMinutes) : null);
      }
      if (req.body?.statusId != null) set("status_id", Number(req.body.statusId));
      if (!fields.length) return res.json({ task: await loadTaskDetail(str(req.params.publicId)) });
      fields.push("version = version + 1");
      vals.push(rows[0].id);
      await getPool().execute(`UPDATE crm_tasks SET ${fields.join(", ")} WHERE id = ?`, vals as (string | number | Date | null)[]);
      await getPool().execute(
        `INSERT INTO crm_task_events (task_id, actor_admin_id, event_type, payload_json) VALUES (?,?,?,?)`,
        [rows[0].id, req.admin!.id, "field_changed", JSON.stringify(req.body || {})],
      );
      const newAssignee = req.body?.assigneeAdminId !== undefined
        ? (req.body.assigneeAdminId ? Number(req.body.assigneeAdminId) : null) : prevAssignee;
      if (newAssignee && newAssignee !== prevAssignee) {
        void fireTaskAssignedReminders({
          taskId: Number(rows[0].id), taskKey: String(rows[0].task_key),
          title: String(req.body?.title || rows[0].title), assigneeId: newAssignee,
          dueAt: rows[0].due_at ? new Date(rows[0].due_at).toISOString() : null,
          publicId: String(rows[0].public_id),
        });
      }
      if (req.body?.dueAt !== undefined || req.body?.assigneeAdminId !== undefined) {
        const [fresh] = await getPool().query<RowDataPacket[]>(
          `SELECT * FROM crm_tasks WHERE id = ? LIMIT 1`, [rows[0].id],
        );
        if (fresh[0]?.due_at) void scheduleDueRemindersForTask(fresh[0]);
      }
      return res.json({ task: await loadTaskDetail(str(req.params.publicId)) });
    } catch (err) {
      console.error("[crm] task patch", err);
      return res.status(500).json({ error: "Could not update task." });
    }
  });

  app.post("/api/admin/tasks/:publicId/status", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const statusId = Number(req.body?.statusId);
      if (!statusId) return res.status(400).json({ error: "statusId required." });
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT * FROM crm_tasks WHERE public_id = ? AND deleted_at IS NULL LIMIT 1`,
        [str(req.params.publicId)],
      );
      if (!rows[0]) return res.status(404).json({ error: "Task not found." });
      const [allowed] = await getPool().query<RowDataPacket[]>(
        `SELECT id FROM crm_workflow_transitions
          WHERE workflow_id = ? AND from_status_id = ? AND to_status_id = ? LIMIT 1`,
        [rows[0].workflow_id, rows[0].status_id, statusId],
      );
      if (!allowed[0] && Number(rows[0].status_id) !== statusId) {
        return res.status(400).json({ error: "Invalid status transition." });
      }
      const [st] = await getPool().query<RowDataPacket[]>(
        `SELECT key_slug FROM crm_workflow_statuses WHERE id = ? LIMIT 1`, [statusId],
      );
      const slug = String(st[0]?.key_slug || "");
      await getPool().execute(
        `UPDATE crm_tasks SET status_id = ?, version = version + 1,
            completed_at = IF(? = 'done', NOW(), completed_at),
            cancelled_at = IF(? = 'cancelled', NOW(), cancelled_at)
         WHERE id = ?`,
        [statusId, slug, slug, rows[0].id],
      );
      await getPool().execute(
        `INSERT INTO crm_task_events (task_id, actor_admin_id, event_type, payload_json) VALUES (?,?,?,?)`,
        [rows[0].id, req.admin!.id, "status_changed", JSON.stringify({ from: rows[0].status_id, to: statusId })],
      );
      return res.json({ task: await loadTaskDetail(str(req.params.publicId)) });
    } catch (err) {
      console.error("[crm] task status", err);
      return res.status(500).json({ error: "Could not update status." });
    }
  });

  app.post("/api/admin/tasks/:publicId/comments", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const body = str(req.body?.body).trim();
      if (!body) return res.status(400).json({ error: "Comment required." });
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT * FROM crm_tasks WHERE public_id = ? AND deleted_at IS NULL LIMIT 1`,
        [str(req.params.publicId)],
      );
      if (!rows[0]) return res.status(404).json({ error: "Task not found." });
      const { mentionedIds } = await insertTaskComment({
        taskRow: rows[0],
        author: req.admin!,
        body,
      });
      return res.json({
        task: await loadTaskDetail(str(req.params.publicId)),
        mentionedAdminIds: mentionedIds,
      });
    } catch (err) {
      console.error("[crm] comment", err);
      return res.status(500).json({ error: "Could not add comment." });
    }
  });

  app.post("/api/admin/tasks/:publicId/checklist", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const title = str(req.body?.title).trim();
      if (!title) return res.status(400).json({ error: "Title required." });
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT id FROM crm_tasks WHERE public_id = ? AND deleted_at IS NULL LIMIT 1`,
        [str(req.params.publicId)],
      );
      if (!rows[0]) return res.status(404).json({ error: "Task not found." });
      await getPool().execute(
        `INSERT INTO crm_task_checklist_items (task_id, title, required, sort_order) VALUES (?,?,?,?)`,
        [rows[0].id, title.slice(0, 500), req.body?.required ? 1 : 0, Number(req.body?.sortOrder) || 0],
      );
      return res.json({ task: await loadTaskDetail(str(req.params.publicId)) });
    } catch (err) {
      console.error("[crm] checklist", err);
      return res.status(500).json({ error: "Could not add checklist item." });
    }
  });

  app.patch("/api/admin/tasks/:publicId/checklist/:itemId", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT id FROM crm_tasks WHERE public_id = ? AND deleted_at IS NULL LIMIT 1`,
        [str(req.params.publicId)],
      );
      if (!rows[0]) return res.status(404).json({ error: "Task not found." });
      const done = !!req.body?.isDone;
      await getPool().execute(
        `UPDATE crm_task_checklist_items SET is_done = ?, done_at = IF(?, NOW(), NULL) WHERE id = ? AND task_id = ?`,
        [done ? 1 : 0, done ? 1 : 0, Number(str(req.params.itemId)), rows[0].id],
      );
      return res.json({ task: await loadTaskDetail(str(req.params.publicId)) });
    } catch (err) {
      console.error("[crm] checklist patch", err);
      return res.status(500).json({ error: "Could not update checklist." });
    }
  });

  app.post("/api/admin/tasks/:publicId/time", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const minutes = Number(req.body?.minutes);
      if (!Number.isFinite(minutes) || minutes <= 0) return res.status(400).json({ error: "minutes required." });
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT id FROM crm_tasks WHERE public_id = ? AND deleted_at IS NULL LIMIT 1`,
        [str(req.params.publicId)],
      );
      if (!rows[0]) return res.status(404).json({ error: "Task not found." });
      await getPool().execute(
        `INSERT INTO crm_time_entries (public_id, task_id, admin_id, minutes, note, worked_on) VALUES (?,?,?,?,?,?)`,
        [crypto.randomUUID(), rows[0].id, req.admin!.id, Math.round(minutes), str(req.body?.note) || null, req.body?.workedOn || null],
      );
      return res.json({ task: await loadTaskDetail(str(req.params.publicId)) });
    } catch (err) {
      console.error("[crm] time", err);
      return res.status(500).json({ error: "Could not log time." });
    }
  });

  app.post("/api/admin/tasks/:publicId/dependencies", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const dependsOnTaskId = Number(req.body?.dependsOnTaskId);
      const depType = str(req.body?.depType) || "blocks";
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT id FROM crm_tasks WHERE public_id = ? AND deleted_at IS NULL LIMIT 1`,
        [str(req.params.publicId)],
      );
      if (!rows[0] || !dependsOnTaskId) return res.status(400).json({ error: "Invalid dependency." });
      await getPool().execute(
        `INSERT IGNORE INTO crm_task_dependencies (task_id, depends_on_task_id, dep_type) VALUES (?,?,?)`,
        [rows[0].id, dependsOnTaskId, depType],
      );
      return res.json({ task: await loadTaskDetail(str(req.params.publicId)) });
    } catch (err) {
      console.error("[crm] deps", err);
      return res.status(500).json({ error: "Could not add dependency." });
    }
  });

  app.delete("/api/admin/tasks/:publicId", requireAdmin, async (req, res) => {
    try {
      await getPool().execute(
        `UPDATE crm_tasks SET deleted_at = NOW() WHERE public_id = ? AND deleted_at IS NULL`,
        [str(req.params.publicId)],
      );
      return res.json({ ok: true });
    } catch (err) {
      console.error("[crm] task delete", err);
      return res.status(500).json({ error: "Could not delete task." });
    }
  });

  function expandRruleOccurrences(
    ruleRaw: string,
    seriesStart: Date,
    durationMs: number,
    rangeFrom: Date,
    rangeTo: Date,
  ): Date[] {
    const rule = ruleRaw.replace(/^RRULE:/i, "").trim();
    if (!rule) return [];
    const parts = Object.fromEntries(
      rule.split(";").map((p) => {
        const [k, v] = p.split("=");
        return [String(k || "").toUpperCase(), String(v || "")];
      }),
    );
    const freq = (parts.FREQ || "DAILY").toUpperCase();
    const interval = Math.max(1, Number(parts.INTERVAL) || 1);
    const count = parts.COUNT ? Math.min(366, Number(parts.COUNT) || 0) : 0;
    const until = parts.UNTIL
      ? new Date(
          parts.UNTIL.length === 8
            ? `${parts.UNTIL.slice(0, 4)}-${parts.UNTIL.slice(4, 6)}-${parts.UNTIL.slice(6, 8)}T23:59:59Z`
            : parts.UNTIL,
        )
      : null;
    const out: Date[] = [];
    let cursor = new Date(seriesStart);
    let n = 0;
    const hardCap = 400;
    while (n < hardCap && cursor.getTime() < rangeTo.getTime() + durationMs) {
      if (until && cursor.getTime() > until.getTime()) break;
      if (count && out.length >= count) break;
      const end = new Date(cursor.getTime() + durationMs);
      if (cursor < rangeTo && end > rangeFrom) out.push(new Date(cursor));
      n += 1;
      if (freq === "WEEKLY") cursor = new Date(cursor.getTime() + interval * 7 * 864e5);
      else if (freq === "MONTHLY") {
        const d = new Date(cursor);
        d.setMonth(d.getMonth() + interval);
        cursor = d;
      } else if (freq === "YEARLY") {
        const d = new Date(cursor);
        d.setFullYear(d.getFullYear() + interval);
        cursor = d;
      } else {
        cursor = new Date(cursor.getTime() + interval * 864e5);
      }
      if (count && n >= count && out.length >= count) break;
    }
    return out;
  }

  app.get("/api/admin/calendar", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const from = new Date(String(req.query.from || Date.now()));
      const to = new Date(String(req.query.to || Date.now() + 32 * 864e5));
      const mineOnly = String(req.query.mineOnly || "") === "1";
      const [events] = await getPool().query<RowDataPacket[]>(
        `SELECT * FROM crm_calendar_events
          WHERE deleted_at IS NULL
            AND (
              (starts_at < ? AND (ends_at IS NULL OR ends_at > ?))
              OR (rrule IS NOT NULL AND rrule <> '' AND starts_at < ?)
            )
          ORDER BY starts_at ASC`, [to, from, to],
      );
      const mappedEvents: Array<Record<string, unknown>> = [];
      for (const e of events) {
        const base = {
          id: Number(e.id), publicId: String(e.public_id), title: String(e.title),
          description: e.description ? String(e.description) : null, eventType: e.event_type,
          allDay: !!e.all_day, rrule: e.rrule ? String(e.rrule) : null,
          taskId: e.task_id != null ? Number(e.task_id) : null,
          organizerAdminId: e.organizer_admin_id != null ? Number(e.organizer_admin_id) : null,
        };
        const starts = new Date(e.starts_at);
        const ends = e.ends_at ? new Date(e.ends_at) : null;
        const durationMs = ends ? Math.max(0, ends.getTime() - starts.getTime()) : (e.all_day ? 864e5 : 3600e3);
        if (e.rrule) {
          const occs = expandRruleOccurrences(String(e.rrule), starts, durationMs, from, to);
          for (const occ of occs) {
            mappedEvents.push({
              ...base,
              publicId: `${e.public_id}:${occ.toISOString()}`,
              startsAt: occ.toISOString(),
              endsAt: new Date(occ.getTime() + durationMs).toISOString(),
              recurrenceParentId: String(e.public_id),
            });
          }
        } else {
          mappedEvents.push({
            ...base,
            startsAt: starts.toISOString(),
            endsAt: ends ? ends.toISOString() : null,
          });
        }
      }
      let taskSql = `SELECT t.id, t.public_id, t.task_key, t.title, t.due_at, t.priority,
                           t.assignee_admin_id, s.key_slug AS status_key
                      FROM crm_tasks t
                      JOIN crm_workflow_statuses s ON s.id = t.status_id
                     WHERE t.deleted_at IS NULL AND t.due_at IS NOT NULL
                       AND t.due_at >= ? AND t.due_at <= ? AND s.is_terminal = 0`;
      const taskParams: unknown[] = [from, to];
      if (mineOnly) { taskSql += ` AND t.assignee_admin_id = ?`; taskParams.push(req.admin!.id); }
      const [tasks] = await getPool().query<RowDataPacket[]>(taskSql, taskParams);
      return res.json({
        from: from.toISOString(), to: to.toISOString(),
        events: mappedEvents,
        tasks: tasks.map((t) => ({
          id: Number(t.id), publicId: String(t.public_id), taskKey: String(t.task_key),
          title: String(t.title), dueAt: new Date(t.due_at).toISOString(), priority: t.priority,
          assigneeAdminId: t.assignee_admin_id != null ? Number(t.assignee_admin_id) : null,
          statusKey: String(t.status_key),
        })),
      });
    } catch (err) {
      console.error("[crm] calendar", err);
      return res.status(500).json({ error: "Could not load calendar." });
    }
  });

  app.post("/api/admin/calendar/events", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const title = str(req.body?.title).trim();
      const startsAt = new Date(String(req.body?.startsAt || ""));
      if (!title || Number.isNaN(startsAt.getTime())) {
        return res.status(400).json({ error: "title and startsAt required." });
      }
      const endsAt = req.body?.endsAt ? new Date(String(req.body.endsAt)) : null;
      const publicId = crypto.randomUUID();
      const [ins] = await getPool().execute<ResultSetHeader>(
        `INSERT INTO crm_calendar_events (
          public_id, title, description, event_type, starts_at, ends_at, all_day,
          rrule, organizer_admin_id, task_id, created_by_admin_id
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        [
          publicId, title.slice(0, 255), str(req.body?.description) || null,
          str(req.body?.eventType) || "staff", startsAt,
          endsAt && !Number.isNaN(endsAt.getTime()) ? endsAt : null,
          req.body?.allDay ? 1 : 0, str(req.body?.rrule) || null,
          req.admin!.id, req.body?.taskId ? Number(req.body.taskId) : null, req.admin!.id,
        ],
      );
      const attendees: number[] = Array.isArray(req.body?.attendeeAdminIds)
        ? req.body.attendeeAdminIds.map(Number).filter(Boolean) : [];
      for (const aid of attendees) {
        await getPool().execute(
          `INSERT IGNORE INTO crm_calendar_attendees (event_id, admin_id) VALUES (?,?)`,
          [ins.insertId, aid],
        );
      }
      return res.status(201).json({ publicId, id: ins.insertId });
    } catch (err) {
      console.error("[crm] calendar create", err);
      return res.status(500).json({ error: "Could not create event." });
    }
  });

  app.patch("/api/admin/calendar/events/:publicId", requireAdmin, async (req, res) => {
    try {
      const fields: string[] = []; const vals: unknown[] = [];
      if (req.body?.title != null) { fields.push("title = ?"); vals.push(str(req.body.title).slice(0, 255)); }
      if (req.body?.description !== undefined) { fields.push("description = ?"); vals.push(str(req.body.description) || null); }
      if (req.body?.startsAt) { fields.push("starts_at = ?"); vals.push(new Date(String(req.body.startsAt))); }
      if (req.body?.endsAt !== undefined) { fields.push("ends_at = ?"); vals.push(req.body.endsAt ? new Date(String(req.body.endsAt)) : null); }
      if (req.body?.rrule !== undefined) { fields.push("rrule = ?"); vals.push(str(req.body.rrule) || null); }
      if (req.body?.eventType) { fields.push("event_type = ?"); vals.push(str(req.body.eventType)); }
      if (!fields.length) return res.json({ ok: true });
      vals.push(req.params.publicId);
      await getPool().execute(
        `UPDATE crm_calendar_events SET ${fields.join(", ")} WHERE public_id = ? AND deleted_at IS NULL`, vals as (string | number | Date | null)[],
      );
      return res.json({ ok: true });
    } catch (err) {
      console.error("[crm] calendar patch", err);
      return res.status(500).json({ error: "Could not update event." });
    }
  });

  app.delete("/api/admin/calendar/events/:publicId", requireAdmin, async (req, res) => {
    try {
      await getPool().execute(`UPDATE crm_calendar_events SET deleted_at = NOW() WHERE public_id = ?`, [str(req.params.publicId)]);
      return res.json({ ok: true });
    } catch (err) {
      console.error("[crm] calendar delete", err);
      return res.status(500).json({ error: "Could not delete event." });
    }
  });

  app.get("/api/admin/documents", requireAdmin, async (req, res) => {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
      const offset = (page - 1) * limit;
      const q = str(req.query.q).trim();
      const folder = str(req.query.folder).trim();
      const where = ["deleted_at IS NULL"]; const params: unknown[] = [];
      if (q) { where.push("(title LIKE ? OR filename LIKE ?)"); params.push(`%${q}%`, `%${q}%`); }
      if (folder) { where.push("folder = ?"); params.push(folder); }
      const [countRows] = await getPool().query<RowDataPacket[]>(
        `SELECT COUNT(*) AS n FROM crm_documents WHERE ${where.join(" AND ")}`, params,
      );
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT * FROM crm_documents WHERE ${where.join(" AND ")} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
        [...params, limit, offset],
      );
      return res.json({
        page, limit, total: Number(countRows[0]?.n || 0),
        documents: rows.map((d) => ({
          id: Number(d.id), publicId: String(d.public_id), title: String(d.title),
          filename: String(d.filename), mimeType: String(d.mime_type), sizeBytes: Number(d.size_bytes),
          blobUrl: d.blob_url ? String(d.blob_url) : null, folder: d.folder ? String(d.folder) : null,
          tags: parseJson<string[]>(d.tags_json, []),
          uploadedByAdminId: d.uploaded_by_admin_id != null ? Number(d.uploaded_by_admin_id) : null,
          createdAt: new Date(d.created_at).toISOString(),
        })),
      });
    } catch (err) {
      console.error("[crm] documents list", err);
      return res.status(500).json({ error: "Could not load documents." });
    }
  });

  app.post("/api/admin/documents/upload", requireAdmin, upload.single("file"), async (req: AuthedRequest, res) => {
    try {
      const file = req.file;
      if (!file) return res.status(400).json({ error: "file required." });
      const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
      const allowLocal = process.env.VITEST === "true";
      if (!token && !allowLocal) {
        return res.status(502).json({
          error: "BLOB_READ_WRITE_TOKEN is not configured. Connect Vercel Blob before uploading.",
        });
      }
      let blobUrl: string | null = null;
      let storageKey = `local/${Date.now()}-${file.originalname}`;
      let provider: "vercel_blob" | "local" = "local";
      if (token) {
        try {
          const { put } = await import("@vercel/blob");
          const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 120);
          const uploaded = await put(`crm/${Date.now()}-${safeName}`, file.buffer, {
            access: "public", token, contentType: file.mimetype || "application/octet-stream",
          });
          blobUrl = uploaded.url;
          storageKey = uploaded.pathname || uploaded.url;
          provider = "vercel_blob";
        } catch (blobErr) {
          console.error("[crm] blob upload", blobErr);
          return res.status(502).json({
            error: "Vercel Blob upload failed. Check BLOB_READ_WRITE_TOKEN.",
          });
        }
      }
      const publicId = crypto.randomUUID();
      const title = str(req.body?.title).trim() || file.originalname;
      const tags = str(req.body?.tags).split(",").map((t) => t.trim()).filter(Boolean);
      const [ins] = await getPool().execute<ResultSetHeader>(
        `INSERT INTO crm_documents (
          public_id, title, filename, mime_type, size_bytes, storage_provider,
          storage_key, blob_url, folder, tags_json, uploaded_by_admin_id
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        [
          publicId, title.slice(0, 255), file.originalname.slice(0, 255),
          file.mimetype || "application/octet-stream", file.size, provider,
          storageKey, blobUrl, str(req.body?.folder) || null,
          tags.length ? JSON.stringify(tags) : null, req.admin!.id,
        ],
      );
      if (req.body?.entityType && req.body?.entityId) {
        await getPool().execute(
          `INSERT INTO crm_document_links (document_id, entity_type, entity_id) VALUES (?,?,?)`,
          [ins.insertId, str(req.body.entityType), str(req.body.entityId)],
        );
      }
      return res.status(201).json({
        document: {
          id: ins.insertId, publicId, title, filename: file.originalname,
          mimeType: file.mimetype, sizeBytes: file.size, blobUrl,
          folder: str(req.body?.folder) || null, tags,
          uploadedByAdminId: req.admin!.id, createdAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      console.error("[crm] document upload", err);
      return res.status(500).json({ error: "Could not upload document." });
    }
  });

  app.delete("/api/admin/documents/:publicId", requireAdmin, async (req, res) => {
    try {
      await getPool().execute(`UPDATE crm_documents SET deleted_at = NOW() WHERE public_id = ?`, [str(req.params.publicId)]);
      return res.json({ ok: true });
    } catch (err) {
      console.error("[crm] document delete", err);
      return res.status(500).json({ error: "Could not delete document." });
    }
  });

  app.post("/api/admin/documents/:publicId/link", requireAdmin, async (req, res) => {
    try {
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT id FROM crm_documents WHERE public_id = ? AND deleted_at IS NULL LIMIT 1`,
        [str(req.params.publicId)],
      );
      if (!rows[0]) return res.status(404).json({ error: "Document not found." });
      const docId = Number(rows[0].id);
      const role = str(req.body?.linkRole) || "attachment";
      const targets: Array<{ entityType: string; entityId: string; linkRole: string }> = [];
      if (Array.isArray(req.body?.links)) {
        for (const item of req.body.links) {
          if (!item || typeof item !== "object") continue;
          const entityType = str((item as { entityType?: unknown }).entityType).trim();
          const entityId = str((item as { entityId?: unknown }).entityId).trim();
          if (entityType && entityId) {
            targets.push({
              entityType: entityType === "calendar" ? "calendar_event" : entityType,
              entityId,
              linkRole: str((item as { linkRole?: unknown }).linkRole) || role,
            });
          }
        }
      }
      for (const id of Array.isArray(req.body?.taskPublicIds) ? req.body.taskPublicIds : []) {
        targets.push({ entityType: "task", entityId: String(id), linkRole: role });
      }
      for (const id of Array.isArray(req.body?.calendarPublicIds) ? req.body.calendarPublicIds : []) {
        targets.push({ entityType: "calendar_event", entityId: String(id), linkRole: role });
      }
      if (req.body?.entityType && req.body?.entityId) {
        const entityType = str(req.body.entityType) === "calendar" ? "calendar_event" : str(req.body.entityType);
        targets.push({ entityType, entityId: str(req.body.entityId), linkRole: role });
      }
      if (!targets.length) {
        return res.status(400).json({
          error: "Provide taskPublicIds, calendarPublicIds, links[], or entityType+entityId.",
        });
      }
      for (const t of targets) {
        await getPool().execute(
          `INSERT IGNORE INTO crm_document_links (document_id, entity_type, entity_id, link_role) VALUES (?,?,?,?)`,
          [docId, t.entityType.slice(0, 40), t.entityId.slice(0, 64), t.linkRole.slice(0, 32)],
        );
      }
      return res.json({ ok: true, linked: targets.length });
    } catch (err) {
      console.error("[crm] document link", err);
      return res.status(500).json({ error: "Could not link document." });
    }
  });

  app.get("/api/admin/reminder-flows", requireAdmin, async (_req, res) => {
    try {
      const [flows] = await getPool().query<RowDataPacket[]>(`SELECT * FROM reminder_flows ORDER BY id DESC`);
      const [steps] = await getPool().query<RowDataPacket[]>(
        `SELECT * FROM reminder_flow_steps ORDER BY flow_id, step_order, id`,
      );
      const byFlow = new Map<number, RowDataPacket[]>();
      for (const s of steps) {
        const fid = Number(s.flow_id);
        if (!byFlow.has(fid)) byFlow.set(fid, []);
        byFlow.get(fid)!.push(s);
      }
      return res.json({
        flows: flows.map((f) => ({
          id: Number(f.id), publicId: String(f.public_id), name: String(f.name),
          description: f.description ? String(f.description) : null,
          triggerEvent: String(f.trigger_event), audience: f.audience,
          isActive: !!f.is_active, updatedAt: new Date(f.updated_at).toISOString(),
          steps: (byFlow.get(Number(f.id)) || []).map((s) => ({
            id: Number(s.id), stepOrder: Number(s.step_order), stepType: s.step_type,
            delayMinutes: Number(s.delay_minutes),
            label: s.label ? String(s.label) : null,
            subject: s.subject ? String(s.subject) : null,
            body: s.body ? String(s.body) : null,
          })),
        })),
      });
    } catch (err) {
      console.error("[crm] reminder-flows", err);
      return res.status(500).json({ error: "Could not load reminder flows." });
    }
  });

  app.post("/api/admin/reminder-flows", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const name = str(req.body?.name).trim();
      const triggerEvent = str(req.body?.triggerEvent).trim();
      if (!name || !triggerEvent) return res.status(400).json({ error: "name and triggerEvent required." });
      const publicId = crypto.randomUUID();
      const [ins] = await getPool().execute<ResultSetHeader>(
        `INSERT INTO reminder_flows
          (public_id, name, description, trigger_event, audience, is_active, created_by_admin_id)
         VALUES (?,?,?,?,?,?,?)`,
        [
          publicId, name.slice(0, 200), str(req.body?.description) || null, triggerEvent,
          str(req.body?.audience) || "staff", req.body?.isActive === false ? 0 : 1, req.admin!.id,
        ],
      );
      const steps = Array.isArray(req.body?.steps) ? req.body.steps : [];
      for (let i = 0; i < steps.length; i++) {
        const s = steps[i];
        await getPool().execute(
          `INSERT INTO reminder_flow_steps
            (flow_id, step_order, step_type, delay_minutes, label, subject, body) VALUES (?,?,?,?,?,?,?)`,
          [
            ins.insertId, Number(s.stepOrder) || i, str(s.stepType) || "send_email",
            Number(s.delayMinutes) || 0, str(s.label) || null, str(s.subject) || null, str(s.body) || null,
          ],
        );
      }
      return res.status(201).json({ publicId, id: ins.insertId });
    } catch (err) {
      console.error("[crm] reminder create", err);
      return res.status(500).json({ error: "Could not create flow." });
    }
  });

  app.patch("/api/admin/reminder-flows/:publicId", requireAdmin, async (req, res) => {
    try {
      const fields: string[] = []; const vals: unknown[] = [];
      if (req.body?.name != null) { fields.push("name = ?"); vals.push(str(req.body.name).slice(0, 200)); }
      if (req.body?.description !== undefined) { fields.push("description = ?"); vals.push(str(req.body.description) || null); }
      if (req.body?.isActive !== undefined) { fields.push("is_active = ?"); vals.push(req.body.isActive ? 1 : 0); }
      if (req.body?.audience) { fields.push("audience = ?"); vals.push(str(req.body.audience)); }
      if (!fields.length) return res.json({ ok: true });
      vals.push(req.params.publicId);
      await getPool().execute(`UPDATE reminder_flows SET ${fields.join(", ")} WHERE public_id = ?`, vals as (string | number | null)[]);
      return res.json({ ok: true });
    } catch (err) {
      console.error("[crm] reminder patch", err);
      return res.status(500).json({ error: "Could not update flow." });
    }
  });

  app.post("/api/admin/reminder-flows/:publicId/steps", requireAdmin, async (req, res) => {
    try {
      const [flows] = await getPool().query<RowDataPacket[]>(
        `SELECT id FROM reminder_flows WHERE public_id = ? LIMIT 1`, [str(req.params.publicId)],
      );
      if (!flows[0]) return res.status(404).json({ error: "Flow not found." });
      await getPool().execute(
        `INSERT INTO reminder_flow_steps
          (flow_id, step_order, step_type, delay_minutes, label, subject, body) VALUES (?,?,?,?,?,?,?)`,
        [
          flows[0].id, Number(req.body?.stepOrder) || 0, str(req.body?.stepType) || "send_email",
          Number(req.body?.delayMinutes) || 0, str(req.body?.label) || null,
          str(req.body?.subject) || null, str(req.body?.body) || null,
        ],
      );
      return res.status(201).json({ ok: true });
    } catch (err) {
      console.error("[crm] reminder step", err);
      return res.status(500).json({ error: "Could not add step." });
    }
  });

  app.delete("/api/admin/reminder-flows/:publicId", requireAdmin, async (req, res) => {
    try {
      await getPool().execute(`DELETE FROM reminder_flows WHERE public_id = ?`, [str(req.params.publicId)]);
      return res.json({ ok: true });
    } catch (err) {
      console.error("[crm] reminder delete", err);
      return res.status(500).json({ error: "Could not delete flow." });
    }
  });

  app.get("/api/admin/notifications", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const [countRows] = await getPool().query<RowDataPacket[]>(
        `SELECT COUNT(*) AS n FROM admin_notifications
          WHERE admin_id = ? AND read_at IS NULL`,
        [req.admin!.id],
      );
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT * FROM admin_notifications WHERE admin_id = ? ORDER BY id DESC LIMIT 50`,
        [req.admin!.id],
      );
      return res.json({
        unreadCount: Number(countRows[0]?.n || 0),
        notifications: rows.map((n) => ({
          id: Number(n.id), kind: String(n.kind), title: String(n.title),
          body: n.body ? String(n.body) : null, href: n.href ? String(n.href) : null,
          readAt: n.read_at ? new Date(n.read_at).toISOString() : null,
          createdAt: new Date(n.created_at).toISOString(),
        })),
      });
    } catch (err) {
      console.error("[crm] notifications", err);
      return res.status(500).json({ error: "Could not load notifications." });
    }
  });

  app.post("/api/admin/notifications/read", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      if (req.body?.all) {
        await getPool().execute(
          `UPDATE admin_notifications SET read_at = NOW() WHERE admin_id = ? AND read_at IS NULL`,
          [req.admin!.id],
        );
      } else if (Array.isArray(req.body?.ids) && req.body.ids.length) {
        const ids = req.body.ids.map(Number).filter(Boolean);
        if (!ids.length) {
          return res.status(400).json({ error: "Provide all=true or a non-empty ids[]." });
        }
        await getPool().execute(
          `UPDATE admin_notifications SET read_at = NOW()
            WHERE admin_id = ? AND id IN (${ids.map(() => "?").join(",")})`,
          [req.admin!.id, ...ids],
        );
      } else {
        return res.status(400).json({ error: "Provide all=true or ids[]." });
      }
      return res.json({ ok: true });
    } catch (err) {
      console.error("[crm] notifications read", err);
      return res.status(500).json({ error: "Could not update notifications." });
    }
  });

  app.get("/api/admin/integrations", requireAdmin, async (_req, res) => {
    return res.json({
      blob: { configured: !!process.env.BLOB_READ_WRITE_TOKEN?.trim() },
      resend: { configured: !!process.env.RESEND_API_KEY?.trim() },
      anthropic: {
        configured: !!process.env.ANTHROPIC_API_KEY?.trim(),
        model: process.env.ANTHROPIC_MODEL?.trim() || "claude-sonnet-4-6",
      },
      mcp: {
        oauth: true,
        note: "Each admin connects via /admin/mcp-consent + Claude/Cursor OAuth",
      },
      mailFrom: mailFrom(),
    });
  });

  type McpToolDef = { name: string; description: string; inputSchema: Record<string, unknown>; readOnly: boolean };
  type DocLinkTarget = { entityType: string; entityId: string; linkRole: string };

  const MCP_DOC_MAX_BYTES = 12 * 1024 * 1024;

  function sanitizeMcpArgsForLog(args: Record<string, unknown>): Record<string, unknown> {
    const out: Record<string, unknown> = { ...args };
    if (typeof out.contentBase64 === "string") {
      out.contentBase64 = `[base64 omitted, ${out.contentBase64.length} chars]`;
    }
    if (typeof out.content === "string" && out.content.length > 500) {
      out.content = `[omitted, ${out.content.length} chars]`;
    }
    return out;
  }

  async function resolveDocLinkTarget(raw: Record<string, unknown>): Promise<
    { ok: true; link: DocLinkTarget } | { ok: false; error: string }
  > {
    const linkRole = (str(raw.linkRole) || "attachment").slice(0, 32);
    const taskPublicId = str(raw.taskPublicId || raw.taskId).trim();
    const taskKey = str(raw.taskKey).trim();
    const calendarPublicId = str(
      raw.calendarPublicId || raw.eventPublicId || raw.calendarEventPublicId,
    ).trim();
    let entityType = str(raw.entityType).trim().toLowerCase();
    let entityId = str(raw.entityId).trim();

    if (taskPublicId || taskKey || entityType === "task") {
      const [rows] = await getPool().query<RowDataPacket[]>(
        taskKey && !taskPublicId && !(entityType === "task" && entityId)
          ? `SELECT public_id FROM crm_tasks WHERE deleted_at IS NULL AND task_key = ? LIMIT 1`
          : `SELECT public_id FROM crm_tasks WHERE deleted_at IS NULL AND public_id = ? LIMIT 1`,
        [
          taskKey && !taskPublicId && !(entityType === "task" && entityId)
            ? taskKey
            : (taskPublicId || entityId),
        ],
      );
      if (!rows[0]) return { ok: false, error: `task not found (${taskKey || taskPublicId || entityId})` };
      return {
        ok: true,
        link: { entityType: "task", entityId: String(rows[0].public_id), linkRole },
      };
    }

    if (
      calendarPublicId
      || entityType === "calendar"
      || entityType === "calendar_event"
      || entityType === "event"
    ) {
      const id = calendarPublicId || entityId;
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT public_id FROM crm_calendar_events WHERE deleted_at IS NULL AND public_id = ? LIMIT 1`,
        [id],
      );
      if (!rows[0]) return { ok: false, error: `calendar event not found (${id})` };
      return {
        ok: true,
        link: { entityType: "calendar_event", entityId: String(rows[0].public_id), linkRole },
      };
    }

    if (entityType && entityId) {
      if (entityType === "calendar") entityType = "calendar_event";
      return {
        ok: true,
        link: {
          entityType: entityType.slice(0, 40),
          entityId: entityId.slice(0, 64),
          linkRole,
        },
      };
    }
    return { ok: false, error: "link target requires taskPublicId/taskKey or calendarPublicId (or entityType+entityId)" };
  }

  async function collectDocLinksFromArgs(args: Record<string, unknown>): Promise<
    { ok: true; links: DocLinkTarget[] } | { ok: false; error: string }
  > {
    const collected: DocLinkTarget[] = [];
    const errors: string[] = [];
    const pushResolved = async (raw: Record<string, unknown>) => {
      const r = await resolveDocLinkTarget(raw);
      if (r.ok === false) errors.push(r.error);
      else collected.push(r.link);
    };

    if (Array.isArray(args.links)) {
      for (const item of args.links) {
        if (item && typeof item === "object") await pushResolved(item as Record<string, unknown>);
      }
    }
    for (const id of Array.isArray(args.taskPublicIds) ? args.taskPublicIds : []) {
      await pushResolved({ taskPublicId: String(id), linkRole: str(args.linkRole) || "attachment" });
    }
    for (const key of Array.isArray(args.taskKeys) ? args.taskKeys : []) {
      await pushResolved({ taskKey: String(key), linkRole: str(args.linkRole) || "attachment" });
    }
    for (const id of Array.isArray(args.calendarPublicIds) ? args.calendarPublicIds : []) {
      await pushResolved({ calendarPublicId: String(id), linkRole: str(args.linkRole) || "attachment" });
    }
    if (args.taskPublicId || args.taskKey || args.calendarPublicId || args.eventPublicId
      || (args.entityType && args.entityId)) {
      await pushResolved(args);
    }

    if (errors.length) return { ok: false, error: errors.join("; ") };
    // de-dupe
    const seen = new Set<string>();
    const links = collected.filter((l) => {
      const k = `${l.entityType}:${l.entityId}:${l.linkRole}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    return { ok: true, links };
  }

  async function applyDocumentLinks(documentId: number, links: DocLinkTarget[]) {
    for (const link of links) {
      await getPool().execute(
        `INSERT IGNORE INTO crm_document_links (document_id, entity_type, entity_id, link_role)
         VALUES (?,?,?,?)`,
        [documentId, link.entityType, link.entityId, link.linkRole],
      );
    }
  }


  async function resolveCrmTask(args: Record<string, unknown>): Promise<
    | { ok: true; id: number; publicId: string; taskKey: string; row: RowDataPacket }
    | { ok: false; error: string }
  > {
    const publicId = str(args.publicId || args.taskPublicId).trim();
    const taskKey = str(args.taskKey).trim();
    if (!publicId && !taskKey) return { ok: false, error: "publicId or taskKey required" };
    const [rows] = await getPool().query<RowDataPacket[]>(
      taskKey && !publicId
        ? `SELECT * FROM crm_tasks WHERE deleted_at IS NULL AND task_key = ? LIMIT 1`
        : `SELECT * FROM crm_tasks WHERE deleted_at IS NULL AND public_id = ? LIMIT 1`,
      [taskKey && !publicId ? taskKey : publicId],
    );
    if (!rows[0]) return { ok: false, error: "not_found" };
    return {
      ok: true,
      id: Number(rows[0].id),
      publicId: String(rows[0].public_id),
      taskKey: String(rows[0].task_key),
      row: rows[0],
    };
  }

  async function storeCrmDocumentFromBuffer(opts: {
    adminId: number;
    filename: string;
    mimeType: string;
    buffer: Buffer;
    title?: string;
    folder?: string | null;
    tags?: string[];
  }) {
    const filename = opts.filename.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 255) || "upload.bin";
    const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
    const allowLocal = process.env.VITEST === "true";
    if (!token && !allowLocal) {
      throw new Error("BLOB_READ_WRITE_TOKEN is not configured");
    }
    let blobUrl: string | null = null;
    let storageKey = `local/${Date.now()}-${filename}`;
    let provider: "vercel_blob" | "local" = "local";
    if (token) {
      const { put } = await import("@vercel/blob");
      const uploaded = await put(`crm/${Date.now()}-${filename}`, opts.buffer, {
        access: "public",
        token,
        contentType: opts.mimeType || "application/octet-stream",
      });
      blobUrl = uploaded.url;
      storageKey = uploaded.pathname || uploaded.url;
      provider = "vercel_blob";
    }
    const publicId = crypto.randomUUID();
    const title = (opts.title || filename).slice(0, 255);
    const tags = opts.tags || [];
    const [ins] = await getPool().execute<ResultSetHeader>(
      `INSERT INTO crm_documents (
        public_id, title, filename, mime_type, size_bytes, storage_provider,
        storage_key, blob_url, folder, tags_json, uploaded_by_admin_id
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [
        publicId, title, filename.slice(0, 255),
        opts.mimeType || "application/octet-stream", opts.buffer.length, provider,
        storageKey, blobUrl, opts.folder || null,
        tags.length ? JSON.stringify(tags) : null, opts.adminId,
      ],
    );
    return {
      id: ins.insertId,
      publicId,
      title,
      filename,
      mimeType: opts.mimeType || "application/octet-stream",
      sizeBytes: opts.buffer.length,
      blobUrl,
      folder: opts.folder || null,
      tags,
      storageProvider: provider,
      uploadedByAdminId: opts.adminId,
      createdAt: new Date().toISOString(),
    };
  }

  const MCP_TOOLS: McpToolDef[] = [
    { name: "workflows_list", description: "List CRM workflows and statuses", readOnly: true, inputSchema: { type: "object", properties: {} } },
    { name: "tasks_list", description: "List CRM tasks", readOnly: true, inputSchema: { type: "object", properties: { limit: { type: "number" }, q: { type: "string" }, statusKey: { type: "string" }, assigneeAdminId: { type: "number" } } } },
    { name: "tasks_get", description: "Get task by publicId or taskKey", readOnly: true, inputSchema: { type: "object", properties: { publicId: { type: "string" }, taskKey: { type: "string" } } } },
    { name: "tasks_create", description: "Create a CRM task", readOnly: false, inputSchema: { type: "object", required: ["title"], properties: { title: { type: "string" }, description: { type: "string" }, priority: { type: "string" }, assigneeAdminId: { type: "number" }, dueAt: { type: "string" } } } },
    { name: "tasks_update", description: "Update a CRM task (fields and/or statusId/statusKey)", readOnly: false, inputSchema: { type: "object", properties: { publicId: { type: "string" }, taskKey: { type: "string" }, title: { type: "string" }, description: { type: "string" }, statusId: { type: "number" }, statusKey: { type: "string" }, assigneeAdminId: { type: "number" }, dueAt: { type: "string" }, priority: { type: "string" } } } },
    { name: "tasks_comment", description: "Add a comment to a task. Use @mentions (@\"Full Name\", @email, @First.Last, @id:123) to email + notify mentioned staff.", readOnly: false, inputSchema: { type: "object", required: ["body"], properties: { publicId: { type: "string" }, taskKey: { type: "string" }, body: { type: "string" } } } },
    { name: "tasks_attach", description: "Upload a file (base64) and link it to a task (alias of documents_upload with task link)", readOnly: false, inputSchema: { type: "object", required: ["filename", "contentBase64"], properties: { publicId: { type: "string" }, taskKey: { type: "string" }, filename: { type: "string" }, contentBase64: { type: "string" }, mimeType: { type: "string" }, title: { type: "string" }, folder: { type: "string" }, tags: { type: "array", items: { type: "string" } } } } },
    { name: "tasks_checklist_add", description: "Add a checklist item to a task", readOnly: false, inputSchema: { type: "object", required: ["title"], properties: { publicId: { type: "string" }, taskKey: { type: "string" }, title: { type: "string" }, required: { type: "boolean" }, sortOrder: { type: "number" } } } },
    { name: "tasks_checklist_update", description: "Mark a checklist item done/undone", readOnly: false, inputSchema: { type: "object", required: ["itemId"], properties: { publicId: { type: "string" }, taskKey: { type: "string" }, itemId: { type: "number" }, isDone: { type: "boolean" } } } },
    { name: "tasks_time_log", description: "Log time against a task", readOnly: false, inputSchema: { type: "object", required: ["minutes"], properties: { publicId: { type: "string" }, taskKey: { type: "string" }, minutes: { type: "number" }, note: { type: "string" }, workedOn: { type: "string" } } } },
    { name: "tasks_dependency_add", description: "Add a task dependency (blocks by default)", readOnly: false, inputSchema: { type: "object", properties: { publicId: { type: "string" }, taskKey: { type: "string" }, dependsOnPublicId: { type: "string" }, dependsOnTaskKey: { type: "string" }, dependsOnTaskId: { type: "number" }, depType: { type: "string" } } } },
    { name: "tasks_watchers_set", description: "Replace task watchers with adminIds[]", readOnly: false, inputSchema: { type: "object", properties: { publicId: { type: "string" }, taskKey: { type: "string" }, adminIds: { type: "array", items: { type: "number" } } } } },
    { name: "tasks_delete", description: "Soft-delete a task", readOnly: false, inputSchema: { type: "object", properties: { publicId: { type: "string" }, taskKey: { type: "string" } } } },
    { name: "team_list", description: "List team members", readOnly: true, inputSchema: { type: "object", properties: {} } },
    { name: "team_invite", description: "Invite a teammate (platform_owner only)", readOnly: false, inputSchema: { type: "object", required: ["email", "firstName", "lastName"], properties: { email: { type: "string" }, firstName: { type: "string" }, lastName: { type: "string" }, role: { type: "string" }, preferredLanguage: { type: "string" } } } },
    { name: "team_update", description: "Update teammate status/role/name", readOnly: false, inputSchema: { type: "object", required: ["id"], properties: { id: { type: "number" }, status: { type: "string" }, role: { type: "string" }, firstName: { type: "string" }, lastName: { type: "string" } } } },
    { name: "calendar_list", description: "List calendar events in a range", readOnly: true, inputSchema: { type: "object", properties: { from: { type: "string" }, to: { type: "string" } } } },
    { name: "calendar_get", description: "Get calendar event by publicId (includes linked documents)", readOnly: true, inputSchema: { type: "object", required: ["publicId"], properties: { publicId: { type: "string" } } } },
    { name: "calendar_create", description: "Create a calendar event", readOnly: false, inputSchema: { type: "object", required: ["title", "startsAt"], properties: { title: { type: "string" }, description: { type: "string" }, startsAt: { type: "string" }, endsAt: { type: "string" }, eventType: { type: "string" }, allDay: { type: "boolean" }, rrule: { type: "string" }, taskPublicId: { type: "string" }, taskKey: { type: "string" }, attendeeAdminIds: { type: "array", items: { type: "number" } } } } },
    { name: "calendar_update", description: "Update a calendar event", readOnly: false, inputSchema: { type: "object", required: ["publicId"], properties: { publicId: { type: "string" }, title: { type: "string" }, description: { type: "string" }, startsAt: { type: "string" }, endsAt: { type: "string" }, eventType: { type: "string" }, rrule: { type: "string" } } } },
    { name: "calendar_delete", description: "Soft-delete a calendar event", readOnly: false, inputSchema: { type: "object", required: ["publicId"], properties: { publicId: { type: "string" } } } },
    { name: "documents_list", description: "List CRM document library entries", readOnly: true, inputSchema: { type: "object", properties: { limit: { type: "number" }, q: { type: "string" }, folder: { type: "string" }, linkedEntityType: { type: "string" }, linkedEntityId: { type: "string" } } } },
    { name: "documents_get", description: "Get a document by publicId (includes links)", readOnly: true, inputSchema: { type: "object", required: ["publicId"], properties: { publicId: { type: "string" } } } },
    {
      name: "documents_upload",
      description: "Upload a document (base64) to Vercel Blob / library and optionally link to tasks and/or calendar events",
      readOnly: false,
      inputSchema: {
        type: "object",
        required: ["filename", "contentBase64"],
        properties: {
          filename: { type: "string" },
          contentBase64: { type: "string", description: "File bytes as base64 (max 12MB decoded)" },
          mimeType: { type: "string" },
          title: { type: "string" },
          folder: { type: "string" },
          tags: { type: "array", items: { type: "string" } },
          taskPublicIds: { type: "array", items: { type: "string" } },
          taskKeys: { type: "array", items: { type: "string" } },
          calendarPublicIds: { type: "array", items: { type: "string" } },
          links: {
            type: "array",
            items: {
              type: "object",
              properties: {
                entityType: { type: "string" },
                entityId: { type: "string" },
                taskPublicId: { type: "string" },
                taskKey: { type: "string" },
                calendarPublicId: { type: "string" },
                linkRole: { type: "string" },
              },
            },
          },
          linkRole: { type: "string" },
        },
      },
    },
    {
      name: "documents_link",
      description: "Link an existing document to one or many tasks and/or calendar events",
      readOnly: false,
      inputSchema: {
        type: "object",
        required: ["publicId"],
        properties: {
          publicId: { type: "string" },
          taskPublicIds: { type: "array", items: { type: "string" } },
          taskKeys: { type: "array", items: { type: "string" } },
          calendarPublicIds: { type: "array", items: { type: "string" } },
          links: { type: "array", items: { type: "object" } },
          entityType: { type: "string" },
          entityId: { type: "string" },
          linkRole: { type: "string" },
        },
      },
    },
    {
      name: "documents_unlink",
      description: "Remove document links (specific targets or all links on the document)",
      readOnly: false,
      inputSchema: {
        type: "object",
        required: ["publicId"],
        properties: {
          publicId: { type: "string" },
          all: { type: "boolean" },
          taskPublicIds: { type: "array", items: { type: "string" } },
          calendarPublicIds: { type: "array", items: { type: "string" } },
          links: { type: "array", items: { type: "object" } },
          entityType: { type: "string" },
          entityId: { type: "string" },
        },
      },
    },
    { name: "documents_delete", description: "Soft-delete a document", readOnly: false, inputSchema: { type: "object", required: ["publicId"], properties: { publicId: { type: "string" } } } },
    { name: "reminders_list", description: "List reminder flows and steps", readOnly: true, inputSchema: { type: "object", properties: {} } },
    { name: "reminders_create", description: "Create a reminder flow (optional steps[])", readOnly: false, inputSchema: { type: "object", required: ["name", "triggerEvent"], properties: { name: { type: "string" }, description: { type: "string" }, triggerEvent: { type: "string" }, audience: { type: "string" }, isActive: { type: "boolean" }, steps: { type: "array", items: { type: "object" } } } } },
    { name: "reminders_update", description: "Update a reminder flow", readOnly: false, inputSchema: { type: "object", required: ["publicId"], properties: { publicId: { type: "string" }, name: { type: "string" }, description: { type: "string" }, audience: { type: "string" }, isActive: { type: "boolean" } } } },
    { name: "reminders_add_step", description: "Add a step to a reminder flow", readOnly: false, inputSchema: { type: "object", required: ["publicId"], properties: { publicId: { type: "string" }, stepOrder: { type: "number" }, stepType: { type: "string" }, delayMinutes: { type: "number" }, label: { type: "string" }, subject: { type: "string" }, body: { type: "string" } } } },
    { name: "reminders_delete", description: "Delete a reminder flow", readOnly: false, inputSchema: { type: "object", required: ["publicId"], properties: { publicId: { type: "string" } } } },
    { name: "notifications_list", description: "List current admin in-app notifications", readOnly: true, inputSchema: { type: "object", properties: { limit: { type: "number" } } } },
    { name: "notifications_mark_read", description: "Mark notifications read (all=true or ids[])", readOnly: false, inputSchema: { type: "object", properties: { all: { type: "boolean" }, ids: { type: "array", items: { type: "number" } } } } },
    {
      name: "send_email",
      description:
        'Send a branded Gomez Framework email via Resend. Reply-To is always the MCP-connected admin so recipients can reply to them. ALWAYS dry-run first (omit confirm); execute with confirm=true + confirm_phrase=CONFIRM. Provide to (email) and/or toAdminId / toAdminEmail for staff.',
      readOnly: false,
      inputSchema: {
        type: "object",
        required: ["subject", "body"],
        properties: {
          to: { type: "string", description: "Recipient email address" },
          toAdminId: { type: "number", description: "Staff admin id from team_list" },
          toAdminEmail: { type: "string", description: "Staff email lookup" },
          toName: { type: "string", description: "Recipient display name (optional)" },
          subject: { type: "string" },
          body: { type: "string", description: "Plain-text body (newlines preserved; no raw HTML)" },
          ctaUrl: { type: "string", description: "Optional CTA button URL" },
          ctaLabel: { type: "string", description: "Optional CTA button label" },
        },
      },
    },
  ];

  async function executeMcpTool(
    admin: AdminUser, name: string, args: Record<string, unknown>, confirm: boolean,
  ) {
    const tool = MCP_TOOLS.find((t) => t.name === name);
    if (!tool) return { ok: false as const, error: "Unknown tool" };
    if (!tool.readOnly && (!confirm || str(args.confirm_phrase) !== "CONFIRM")) {
      if (name === "send_email") {
        let toEmail = str(args.to).trim().toLowerCase();
        let toName = str(args.toName).trim();
        const toAdminId = args.toAdminId != null ? Number(args.toAdminId) : 0;
        const toAdminEmail = str(args.toAdminEmail).trim().toLowerCase();
        let resolvedAdminId: number | null = null;
        if (toAdminId > 0 || toAdminEmail) {
          try {
            const [rows] = await getPool().query<RowDataPacket[]>(
              toAdminId > 0
                ? `SELECT id, email, first_name, last_name FROM admins WHERE id = ? AND status = 'active' LIMIT 1`
                : `SELECT id, email, first_name, last_name FROM admins WHERE email = ? AND status = 'active' LIMIT 1`,
              [toAdminId > 0 ? toAdminId : toAdminEmail],
            );
            if (rows[0]) {
              resolvedAdminId = Number(rows[0].id);
              toEmail = String(rows[0].email).trim().toLowerCase();
              toName =
                toName
                || `${rows[0].first_name || ""} ${rows[0].last_name || ""}`.trim();
            }
          } catch {
            /* preview still useful without DB */
          }
        }
        const replyTo = formatAdminReplyTo(admin);
        return {
          ok: true as const,
          dryRun: true,
          result: {
            preview: {
              ...sanitizeMcpArgsForLog(args),
              to: toEmail || null,
              toName: toName || null,
              toAdminId: resolvedAdminId,
              subject: str(args.subject).trim().slice(0, 200) || null,
              bodyChars: str(args.body).trim().length,
              ctaUrl: sanitizeEmailCtaUrl(str(args.ctaUrl)),
              ctaLabel: str(args.ctaLabel).trim() || null,
              from: mailFrom(),
              replyTo: replyTo || null,
              senderAdminId: admin.id,
              senderName: `${admin.firstName} ${admin.lastName}`.trim() || admin.email,
              wouldSend: !!replyTo && !!toEmail && !!str(args.subject).trim() && !!str(args.body).trim(),
            },
            message: 'Pass confirm=true and confirm_phrase="CONFIRM" to execute.',
          },
        };
      }
      return {
        ok: true as const,
        dryRun: true,
        result: {
          preview: sanitizeMcpArgsForLog(args),
          message: 'Pass confirm=true and confirm_phrase="CONFIRM" to execute.',
        },
      };
    }
    if (name === "workflows_list") {
      const [workflows] = await getPool().query<RowDataPacket[]>(
        `SELECT * FROM crm_workflows WHERE is_active = 1 ORDER BY is_default DESC, id`,
      );
      const [statuses] = await getPool().query<RowDataPacket[]>(
        `SELECT * FROM crm_workflow_statuses ORDER BY workflow_id, sort_order, id`,
      );
      const byWf = new Map<number, RowDataPacket[]>();
      for (const s of statuses) {
        const wid = Number(s.workflow_id);
        if (!byWf.has(wid)) byWf.set(wid, []);
        byWf.get(wid)!.push(s);
      }
      return {
        ok: true as const,
        result: {
          workflows: workflows.map((w) => ({
            id: Number(w.id),
            publicId: String(w.public_id),
            name: String(w.name),
            slug: String(w.slug),
            isDefault: !!w.is_default,
            statuses: (byWf.get(Number(w.id)) || []).map((s) => ({
              id: Number(s.id),
              keySlug: String(s.key_slug),
              name: String(s.name),
              category: s.category,
              color: s.color ? String(s.color) : null,
              sortOrder: Number(s.sort_order),
              isInitial: !!s.is_initial,
              isTerminal: !!s.is_terminal,
            })),
          })),
        },
      };
    }
    if (name === "tasks_list") {
      const limit = Math.min(50, Number(args.limit) || 20);
      const q = str(args.q).trim();
      const statusKey = str(args.statusKey).trim();
      const assignee = args.assigneeAdminId != null ? Number(args.assigneeAdminId) : null;
      const where: string[] = ["t.deleted_at IS NULL"];
      const params: unknown[] = [];
      if (q) {
        where.push("(t.title LIKE ? OR t.task_key LIKE ? OR t.description LIKE ?)");
        const like = `%${q}%`;
        params.push(like, like, like);
      }
      if (statusKey) { where.push("s.key_slug = ?"); params.push(statusKey); }
      if (assignee) { where.push("t.assignee_admin_id = ?"); params.push(assignee); }
      params.push(limit);
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT t.*, s.key_slug AS status_key, s.name AS status_name, s.color AS status_color,
                CONCAT(a.first_name,' ',a.last_name) AS assignee_name
           FROM crm_tasks t JOIN crm_workflow_statuses s ON s.id = t.status_id
           LEFT JOIN admins a ON a.id = t.assignee_admin_id
          WHERE ${where.join(" AND ")}
          ORDER BY t.updated_at DESC LIMIT ?`,
        params,
      );
      return { ok: true as const, result: { tasks: rows.map(mapTaskListRow) } };
    }
    if (name === "tasks_get") {
      const resolved = await resolveCrmTask(args);
      if (resolved.ok === false) return { ok: false as const, error: resolved.error };
      const task = await loadTaskDetail(resolved.publicId);
      if (!task) return { ok: false as const, error: "not_found" };
      return { ok: true as const, result: { task } };
    }
    if (name === "tasks_create") {
      const title = str(args.title).trim();
      if (!title) return { ok: false as const, error: "title required" };
      const [wf] = await getPool().query<RowDataPacket[]>(
        `SELECT w.id AS workflow_id, s.id AS status_id FROM crm_workflows w
          JOIN crm_workflow_statuses s ON s.workflow_id = w.id AND s.is_initial = 1
         WHERE w.is_default = 1 LIMIT 1`,
      );
      if (!wf[0]) return { ok: false as const, error: "no workflow" };
      const taskKey = await nextTaskKey();
      const publicId = crypto.randomUUID();
      await getPool().execute(
        `INSERT INTO crm_tasks (
          public_id, task_key, title, description, workflow_id, status_id, priority,
          assignee_admin_id, reporter_admin_id, due_at, source
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        [
          publicId, taskKey, title.slice(0, 255), str(args.description) || null,
          wf[0].workflow_id, wf[0].status_id, str(args.priority) || "medium",
          args.assigneeAdminId ? Number(args.assigneeAdminId) : null, admin.id,
          args.dueAt ? new Date(String(args.dueAt)) : null, "mcp",
        ],
      );
      return { ok: true as const, result: { task: await loadTaskDetail(publicId) } };
    }
    if (name === "tasks_update") {
      const resolved = await resolveCrmTask(args);
      if (resolved.ok === false) return { ok: false as const, error: resolved.error };
      const fields: string[] = []; const vals: unknown[] = [];
      if (args.title != null) { fields.push("title = ?"); vals.push(str(args.title).slice(0, 255)); }
      if (args.description !== undefined) { fields.push("description = ?"); vals.push(str(args.description) || null); }
      if (args.priority != null) { fields.push("priority = ?"); vals.push(str(args.priority)); }
      if (args.assigneeAdminId !== undefined) {
        fields.push("assignee_admin_id = ?");
        vals.push(args.assigneeAdminId ? Number(args.assigneeAdminId) : null);
      }
      if (args.dueAt !== undefined) {
        fields.push("due_at = ?"); vals.push(args.dueAt ? new Date(String(args.dueAt)) : null);
      }
      let nextStatusId: number | null = args.statusId != null ? Number(args.statusId) : null;
      const statusKey = str(args.statusKey).trim();
      if (!nextStatusId && statusKey) {
        const [st] = await getPool().query<RowDataPacket[]>(
          `SELECT id FROM crm_workflow_statuses WHERE workflow_id = ? AND key_slug = ? LIMIT 1`,
          [resolved.row.workflow_id, statusKey],
        );
        if (!st[0]) return { ok: false as const, error: `unknown statusKey ${statusKey}` };
        nextStatusId = Number(st[0].id);
      }
      if (nextStatusId != null) {
        if (Number(resolved.row.status_id) !== nextStatusId) {
          const [allowed] = await getPool().query<RowDataPacket[]>(
            `SELECT id FROM crm_workflow_transitions
              WHERE workflow_id = ? AND from_status_id = ? AND to_status_id = ? LIMIT 1`,
            [resolved.row.workflow_id, resolved.row.status_id, nextStatusId],
          );
          if (!allowed[0]) return { ok: false as const, error: "invalid status transition" };
        }
        const [st] = await getPool().query<RowDataPacket[]>(
          `SELECT key_slug FROM crm_workflow_statuses WHERE id = ? LIMIT 1`, [nextStatusId],
        );
        const slug = String(st[0]?.key_slug || "");
        fields.push("status_id = ?");
        vals.push(nextStatusId);
        fields.push("completed_at = IF(? = 'done', NOW(), completed_at)");
        vals.push(slug);
        fields.push("cancelled_at = IF(? = 'cancelled', NOW(), cancelled_at)");
        vals.push(slug);
      }
      if (fields.length) {
        fields.push("version = version + 1");
        vals.push(resolved.id);
        await getPool().execute(
          `UPDATE crm_tasks SET ${fields.join(", ")} WHERE id = ?`,
          vals as (string | number | Date | null)[],
        );
        if (nextStatusId != null && Number(resolved.row.status_id) !== nextStatusId) {
          await getPool().execute(
            `INSERT INTO crm_task_events (task_id, actor_admin_id, event_type, payload_json) VALUES (?,?,?,?)`,
            [resolved.id, admin.id, "status_changed", JSON.stringify({ from: resolved.row.status_id, to: nextStatusId })],
          );
        }
      }
      return { ok: true as const, result: { task: await loadTaskDetail(resolved.publicId) } };
    }
    if (name === "tasks_comment") {
      const body = str(args.body).trim();
      if (!body) return { ok: false as const, error: "body required" };
      const resolved = await resolveCrmTask(args);
      if (resolved.ok === false) return { ok: false as const, error: resolved.error };
      const { mentionedIds } = await insertTaskComment({
        taskRow: resolved.row,
        author: admin,
        body,
      });
      return {
        ok: true as const,
        result: {
          task: await loadTaskDetail(resolved.publicId),
          mentionedAdminIds: mentionedIds,
        },
      };
    }
    if (name === "tasks_attach") {
      const resolved = await resolveCrmTask(args);
      if (resolved.ok === false) return { ok: false as const, error: resolved.error };
      return executeMcpTool(admin, "documents_upload", {
        ...args,
        taskPublicIds: [resolved.publicId],
      }, true);
    }
    if (name === "tasks_checklist_add") {
      const title = str(args.title).trim();
      if (!title) return { ok: false as const, error: "title required" };
      const resolved = await resolveCrmTask(args);
      if (resolved.ok === false) return { ok: false as const, error: resolved.error };
      await getPool().execute(
        `INSERT INTO crm_task_checklist_items (task_id, title, required, sort_order) VALUES (?,?,?,?)`,
        [resolved.id, title.slice(0, 500), args.required ? 1 : 0, Number(args.sortOrder) || 0],
      );
      return { ok: true as const, result: { task: await loadTaskDetail(resolved.publicId) } };
    }
    if (name === "tasks_checklist_update") {
      const itemId = Number(args.itemId);
      if (!itemId) return { ok: false as const, error: "itemId required" };
      const resolved = await resolveCrmTask(args);
      if (resolved.ok === false) return { ok: false as const, error: resolved.error };
      const done = !!args.isDone;
      await getPool().execute(
        `UPDATE crm_task_checklist_items SET is_done = ?, done_at = IF(?, NOW(), NULL) WHERE id = ? AND task_id = ?`,
        [done ? 1 : 0, done ? 1 : 0, itemId, resolved.id],
      );
      return { ok: true as const, result: { task: await loadTaskDetail(resolved.publicId) } };
    }
    if (name === "tasks_time_log") {
      const minutes = Number(args.minutes);
      if (!Number.isFinite(minutes) || minutes <= 0) return { ok: false as const, error: "minutes required" };
      const resolved = await resolveCrmTask(args);
      if (resolved.ok === false) return { ok: false as const, error: resolved.error };
      await getPool().execute(
        `INSERT INTO crm_time_entries (public_id, task_id, admin_id, minutes, note, worked_on) VALUES (?,?,?,?,?,?)`,
        [crypto.randomUUID(), resolved.id, admin.id, Math.round(minutes), str(args.note) || null, args.workedOn ? String(args.workedOn) : null],
      );
      return { ok: true as const, result: { task: await loadTaskDetail(resolved.publicId) } };
    }
    if (name === "tasks_dependency_add") {
      const resolved = await resolveCrmTask(args);
      if (resolved.ok === false) return { ok: false as const, error: resolved.error };
      let dependsOnTaskId = args.dependsOnTaskId != null ? Number(args.dependsOnTaskId) : 0;
      if (!dependsOnTaskId) {
        const dep = await resolveCrmTask({
          publicId: args.dependsOnPublicId,
          taskKey: args.dependsOnTaskKey,
        });
        if (dep.ok === false) return { ok: false as const, error: `dependsOn: ${dep.error}` };
        dependsOnTaskId = dep.id;
      }
      if (!dependsOnTaskId || dependsOnTaskId === resolved.id) {
        return { ok: false as const, error: "invalid dependency" };
      }
      const depType = str(args.depType) || "blocks";
      await getPool().execute(
        `INSERT IGNORE INTO crm_task_dependencies (task_id, depends_on_task_id, dep_type) VALUES (?,?,?)`,
        [resolved.id, dependsOnTaskId, depType],
      );
      return { ok: true as const, result: { task: await loadTaskDetail(resolved.publicId) } };
    }
    if (name === "tasks_watchers_set") {
      const resolved = await resolveCrmTask(args);
      if (resolved.ok === false) return { ok: false as const, error: resolved.error };
      const ids = Array.isArray(args.adminIds)
        ? [...new Set((args.adminIds as unknown[]).map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0))]
        : [];
      await getPool().execute(`DELETE FROM crm_task_watchers WHERE task_id = ?`, [resolved.id]);
      for (const aid of ids) {
        await getPool().execute(
          `INSERT IGNORE INTO crm_task_watchers (task_id, admin_id) VALUES (?,?)`,
          [resolved.id, aid],
        );
      }
      await getPool().execute(
        `INSERT INTO crm_task_events (task_id, actor_admin_id, event_type, payload_json) VALUES (?,?,?,?)`,
        [resolved.id, admin.id, "watchers_updated", JSON.stringify({ adminIds: ids })],
      );
      return { ok: true as const, result: { task: await loadTaskDetail(resolved.publicId) } };
    }
    if (name === "tasks_delete") {
      const resolved = await resolveCrmTask(args);
      if (resolved.ok === false) return { ok: false as const, error: resolved.error };
      await getPool().execute(
        `UPDATE crm_tasks SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL`,
        [resolved.id],
      );
      return { ok: true as const, result: { ok: true, publicId: resolved.publicId } };
    }
    if (name === "documents_list") {
      const limit = Math.min(50, Number(args.limit) || 20);
      const q = str(args.q).trim();
      const folder = str(args.folder).trim();
      const linkedType = str(args.linkedEntityType).trim();
      const linkedId = str(args.linkedEntityId).trim();
      const where = ["d.deleted_at IS NULL"];
      const params: unknown[] = [];
      if (q) { where.push("(d.title LIKE ? OR d.filename LIKE ?)"); params.push(`%${q}%`, `%${q}%`); }
      if (folder) { where.push("d.folder = ?"); params.push(folder); }
      let join = "";
      if (linkedType && linkedId) {
        join = "JOIN crm_document_links l ON l.document_id = d.id";
        where.push("l.entity_type = ? AND l.entity_id = ?");
        params.push(linkedType === "calendar" ? "calendar_event" : linkedType, linkedId);
      }
      params.push(limit);
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT d.public_id, d.title, d.filename, d.mime_type, d.size_bytes, d.blob_url, d.folder, d.tags_json, d.created_at
           FROM crm_documents d ${join}
          WHERE ${where.join(" AND ")}
          ORDER BY d.created_at DESC LIMIT ?`,
        params,
      );
      return {
        ok: true as const,
        result: {
          documents: rows.map((d) => ({
            publicId: String(d.public_id),
            title: String(d.title),
            filename: String(d.filename),
            mimeType: String(d.mime_type),
            sizeBytes: Number(d.size_bytes),
            blobUrl: d.blob_url ? String(d.blob_url) : null,
            folder: d.folder ? String(d.folder) : null,
            tags: parseJson<string[]>(d.tags_json, []),
            createdAt: new Date(d.created_at).toISOString(),
          })),
        },
      };
    }
    if (name === "documents_get") {
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT * FROM crm_documents WHERE public_id = ? AND deleted_at IS NULL LIMIT 1`,
        [str(args.publicId)],
      );
      if (!rows[0]) return { ok: false as const, error: "not_found" };
      const d = rows[0];
      const [links] = await getPool().query<RowDataPacket[]>(
        `SELECT entity_type, entity_id, link_role FROM crm_document_links WHERE document_id = ?`,
        [d.id],
      );
      return {
        ok: true as const,
        result: {
          document: {
            publicId: String(d.public_id),
            title: String(d.title),
            filename: String(d.filename),
            mimeType: String(d.mime_type),
            sizeBytes: Number(d.size_bytes),
            blobUrl: d.blob_url ? String(d.blob_url) : null,
            folder: d.folder ? String(d.folder) : null,
            tags: parseJson<string[]>(d.tags_json, []),
            createdAt: new Date(d.created_at).toISOString(),
            links: links.map((l) => ({
              entityType: String(l.entity_type),
              entityId: String(l.entity_id),
              linkRole: l.link_role ? String(l.link_role) : null,
            })),
          },
        },
      };
    }
    if (name === "documents_upload") {
      const filename = str(args.filename).trim();
      const contentBase64 = str(args.contentBase64).replace(/^data:[^;]+;base64,/, "").trim();
      if (!filename || !contentBase64) {
        return { ok: false as const, error: "filename and contentBase64 required" };
      }
      let buffer: Buffer;
      try {
        buffer = Buffer.from(contentBase64, "base64");
      } catch {
        return { ok: false as const, error: "invalid contentBase64" };
      }
      if (!buffer.length) return { ok: false as const, error: "empty file" };
      if (buffer.length > MCP_DOC_MAX_BYTES) {
        return { ok: false as const, error: `file too large (max ${MCP_DOC_MAX_BYTES} bytes)` };
      }
      const linkPack = await collectDocLinksFromArgs(args);
      if (linkPack.ok === false) return { ok: false as const, error: linkPack.error };
      const tags = Array.isArray(args.tags)
        ? args.tags.map((t) => str(t).trim()).filter(Boolean)
        : str(args.tags).split(",").map((t) => t.trim()).filter(Boolean);
      let document;
      try {
        document = await storeCrmDocumentFromBuffer({
          adminId: admin.id,
          filename,
          mimeType: str(args.mimeType) || "application/octet-stream",
          buffer,
          title: str(args.title).trim() || undefined,
          folder: str(args.folder).trim() || null,
          tags,
        });
      } catch (e) {
        console.error("[mcp] documents_upload", e);
        return { ok: false as const, error: "upload failed (check BLOB_READ_WRITE_TOKEN)" };
      }
      if (linkPack.links.length) await applyDocumentLinks(document.id, linkPack.links);
      const [links] = await getPool().query<RowDataPacket[]>(
        `SELECT entity_type, entity_id, link_role FROM crm_document_links WHERE document_id = ?`,
        [document.id],
      );
      return {
        ok: true as const,
        result: {
          document: {
            ...document,
            links: links.map((l) => ({
              entityType: String(l.entity_type),
              entityId: String(l.entity_id),
              linkRole: l.link_role ? String(l.link_role) : null,
            })),
          },
        },
      };
    }
    if (name === "documents_link") {
      const publicId = str(args.publicId);
      if (!publicId) return { ok: false as const, error: "publicId required" };
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT id FROM crm_documents WHERE public_id = ? AND deleted_at IS NULL LIMIT 1`,
        [publicId],
      );
      if (!rows[0]) return { ok: false as const, error: "not_found" };
      const linkPack = await collectDocLinksFromArgs(args);
      if (linkPack.ok === false) return { ok: false as const, error: linkPack.error };
      if (!linkPack.links.length) {
        return { ok: false as const, error: "provide taskPublicIds, calendarPublicIds, links[], or entityType+entityId" };
      }
      await applyDocumentLinks(Number(rows[0].id), linkPack.links);
      const [links] = await getPool().query<RowDataPacket[]>(
        `SELECT entity_type, entity_id, link_role FROM crm_document_links WHERE document_id = ?`,
        [rows[0].id],
      );
      return {
        ok: true as const,
        result: {
          publicId,
          linked: linkPack.links,
          links: links.map((l) => ({
            entityType: String(l.entity_type),
            entityId: String(l.entity_id),
            linkRole: l.link_role ? String(l.link_role) : null,
          })),
        },
      };
    }
    if (name === "documents_unlink") {
      const publicId = str(args.publicId);
      if (!publicId) return { ok: false as const, error: "publicId required" };
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT id FROM crm_documents WHERE public_id = ? AND deleted_at IS NULL LIMIT 1`,
        [publicId],
      );
      if (!rows[0]) return { ok: false as const, error: "not_found" };
      const docId = Number(rows[0].id);
      if (args.all === true || str(args.all) === "1") {
        const [del] = await getPool().execute<ResultSetHeader>(
          `DELETE FROM crm_document_links WHERE document_id = ?`, [docId],
        );
        return { ok: true as const, result: { publicId, removed: del.affectedRows } };
      }
      const linkPack = await collectDocLinksFromArgs(args);
      if (linkPack.ok === false) return { ok: false as const, error: linkPack.error };
      if (!linkPack.links.length) {
        return { ok: false as const, error: "provide targets to unlink, or all=true" };
      }
      let removed = 0;
      for (const link of linkPack.links) {
        const [del] = await getPool().execute<ResultSetHeader>(
          `DELETE FROM crm_document_links
            WHERE document_id = ? AND entity_type = ? AND entity_id = ?`,
          [docId, link.entityType, link.entityId],
        );
        removed += del.affectedRows;
      }
      return { ok: true as const, result: { publicId, removed } };
    }
    if (name === "documents_delete") {
      const publicId = str(args.publicId);
      if (!publicId) return { ok: false as const, error: "publicId required" };
      const [upd] = await getPool().execute<ResultSetHeader>(
        `UPDATE crm_documents SET deleted_at = NOW() WHERE public_id = ? AND deleted_at IS NULL`,
        [publicId],
      );
      if (!upd.affectedRows) return { ok: false as const, error: "not_found" };
      return { ok: true as const, result: { ok: true, publicId } };
    }
    if (name === "calendar_get") {
      const publicId = str(args.publicId);
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT * FROM crm_calendar_events WHERE public_id = ? AND deleted_at IS NULL LIMIT 1`,
        [publicId],
      );
      if (!rows[0]) return { ok: false as const, error: "not_found" };
      const e = rows[0];
      const [docs] = await getPool().query<RowDataPacket[]>(
        `SELECT d.public_id, d.title, d.filename, d.blob_url, l.link_role
           FROM crm_document_links l
           JOIN crm_documents d ON d.id = l.document_id AND d.deleted_at IS NULL
          WHERE l.entity_type = 'calendar_event' AND l.entity_id = ?`,
        [publicId],
      );
      return {
        ok: true as const,
        result: {
          event: {
            publicId: String(e.public_id),
            title: String(e.title),
            description: e.description ? String(e.description) : null,
            eventType: e.event_type,
            startsAt: new Date(e.starts_at).toISOString(),
            endsAt: e.ends_at ? new Date(e.ends_at).toISOString() : null,
            allDay: !!e.all_day,
            rrule: e.rrule ? String(e.rrule) : null,
            taskId: e.task_id != null ? Number(e.task_id) : null,
            documents: docs.map((d) => ({
              publicId: String(d.public_id),
              title: String(d.title),
              filename: String(d.filename),
              blobUrl: d.blob_url ? String(d.blob_url) : null,
              linkRole: d.link_role ? String(d.link_role) : null,
            })),
          },
        },
      };
    }
    if (name === "calendar_list") {
      const from = new Date(String(args.from || Date.now()));
      const to = new Date(String(args.to || Date.now() + 14 * 864e5));
      const [events] = await getPool().query<RowDataPacket[]>(
        `SELECT public_id, title, starts_at, ends_at, event_type FROM crm_calendar_events
          WHERE deleted_at IS NULL AND starts_at < ? AND starts_at >= ? LIMIT 100`, [to, from],
      );
      return { ok: true as const, result: { events: events.map((e) => ({
        publicId: e.public_id, title: e.title, startsAt: e.starts_at, endsAt: e.ends_at, eventType: e.event_type,
      })) } };
    }
    if (name === "calendar_create") {
      const title = str(args.title).trim();
      const startsAt = new Date(String(args.startsAt || ""));
      if (!title || Number.isNaN(startsAt.getTime())) {
        return { ok: false as const, error: "title and startsAt required" };
      }
      const endsAt = args.endsAt ? new Date(String(args.endsAt)) : null;
      let taskId: number | null = null;
      if (args.taskPublicId || args.taskKey) {
        const task = await resolveCrmTask({ publicId: args.taskPublicId, taskKey: args.taskKey });
        if (task.ok === false) return { ok: false as const, error: task.error };
        taskId = task.id;
      }
      const publicId = crypto.randomUUID();
      const [ins] = await getPool().execute<ResultSetHeader>(
        `INSERT INTO crm_calendar_events (
          public_id, title, description, event_type, starts_at, ends_at, all_day,
          rrule, organizer_admin_id, task_id, created_by_admin_id
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        [
          publicId, title.slice(0, 255), str(args.description) || null,
          str(args.eventType) || "staff", startsAt,
          endsAt && !Number.isNaN(endsAt.getTime()) ? endsAt : null,
          args.allDay ? 1 : 0, str(args.rrule) || null,
          admin.id, taskId, admin.id,
        ],
      );
      const attendees: number[] = Array.isArray(args.attendeeAdminIds)
        ? (args.attendeeAdminIds as unknown[]).map(Number).filter((n) => Number.isFinite(n) && n > 0)
        : [];
      for (const aid of attendees) {
        await getPool().execute(
          `INSERT IGNORE INTO crm_calendar_attendees (event_id, admin_id) VALUES (?,?)`,
          [ins.insertId, aid],
        );
      }
      return { ok: true as const, result: { publicId, id: ins.insertId } };
    }
    if (name === "calendar_update") {
      const publicId = str(args.publicId);
      if (!publicId) return { ok: false as const, error: "publicId required" };
      const fields: string[] = []; const vals: unknown[] = [];
      if (args.title != null) { fields.push("title = ?"); vals.push(str(args.title).slice(0, 255)); }
      if (args.description !== undefined) { fields.push("description = ?"); vals.push(str(args.description) || null); }
      if (args.startsAt) { fields.push("starts_at = ?"); vals.push(new Date(String(args.startsAt))); }
      if (args.endsAt !== undefined) { fields.push("ends_at = ?"); vals.push(args.endsAt ? new Date(String(args.endsAt)) : null); }
      if (args.rrule !== undefined) { fields.push("rrule = ?"); vals.push(str(args.rrule) || null); }
      if (args.eventType) { fields.push("event_type = ?"); vals.push(str(args.eventType)); }
      if (!fields.length) return { ok: true as const, result: { ok: true, publicId } };
      vals.push(publicId);
      const [upd] = await getPool().execute<ResultSetHeader>(
        `UPDATE crm_calendar_events SET ${fields.join(", ")} WHERE public_id = ? AND deleted_at IS NULL`,
        vals as (string | number | Date | null)[],
      );
      if (!upd.affectedRows) return { ok: false as const, error: "not_found" };
      return { ok: true as const, result: { ok: true, publicId } };
    }
    if (name === "calendar_delete") {
      const publicId = str(args.publicId);
      if (!publicId) return { ok: false as const, error: "publicId required" };
      const [upd] = await getPool().execute<ResultSetHeader>(
        `UPDATE crm_calendar_events SET deleted_at = NOW() WHERE public_id = ? AND deleted_at IS NULL`,
        [publicId],
      );
      if (!upd.affectedRows) return { ok: false as const, error: "not_found" };
      return { ok: true as const, result: { ok: true, publicId } };
    }
    if (name === "team_list") {
      const [rows] = await getPool().query<RowDataPacket[]>(`SELECT * FROM admins WHERE status = 'active' ORDER BY id`);
      return { ok: true as const, result: { members: rows.map(mapAdminRow) } };
    }
    if (name === "team_invite") {
      if (admin.role !== "platform_owner") {
        return { ok: false as const, error: "only platform_owner can invite" };
      }
      const email = str(args.email).trim().toLowerCase();
      const firstName = str(args.firstName).trim();
      const lastName = str(args.lastName).trim();
      const role = str(args.role) === "platform_owner" ? "platform_owner" : "admin";
      if (!email || !firstName || !lastName) {
        return { ok: false as const, error: "email, firstName, and lastName required" };
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { ok: false as const, error: "valid email required" };
      }
      const [existing] = await getPool().query<RowDataPacket[]>(
        `SELECT id FROM admins WHERE email = ? LIMIT 1`, [email],
      );
      if (existing[0]) return { ok: false as const, error: "email already on team" };
      const [ins] = await getPool().execute<ResultSetHeader>(
        `INSERT INTO admins (email, first_name, last_name, role, status, preferred_language)
         VALUES (?,?,?,?, 'active', ?)`,
        [email, firstName.slice(0, 100), lastName.slice(0, 100), role, str(args.preferredLanguage) === "es" ? "es" : "en"],
      );
      const code = await createAdminOtp(ins.insertId, "login");
      const inviteHtml = emailLayout({
        title: "You're invited",
        preheader: "Sign in to Gomez Framework admin",
        bodyHtml: `<h1 style="margin:0 0 12px;font-size:22px;font-weight:800;color:${GF_COLORS.ink}">Welcome to the team</h1>
<p style="margin:0 0 12px;color:${GF_COLORS.body}">Hi ${escapeHtml(firstName)}, you were invited as <strong>${escapeHtml(role === "platform_owner" ? "Platform owner" : "Admin")}</strong>.</p>
<p style="margin:0 0 16px;color:${GF_COLORS.body}">Use this one-time code to sign in (expires in ${OTP_TTL_MIN} minutes):</p>
<p style="margin:0 0 16px;font-size:32px;font-weight:800;letter-spacing:0.28em;color:${GF_COLORS.navy}">${escapeHtml(code)}</p>
${emailButton(`${siteOrigin()}/admin/login`, "Open admin login")}`,
      });
      void sendEmail({
        to: email,
        subject: "You're invited to Gomez Framework admin",
        html: inviteHtml,
      }).catch((e) => console.error("[mcp] team_invite email", e));
      const [rows] = await getPool().query<RowDataPacket[]>(`SELECT * FROM admins WHERE id = ?`, [ins.insertId]);
      return { ok: true as const, result: { member: mapAdminRow(rows[0]) } };
    }
    if (name === "team_update") {
      const id = Number(args.id);
      if (!id) return { ok: false as const, error: "id required" };
      const [rows] = await getPool().query<RowDataPacket[]>(`SELECT * FROM admins WHERE id = ? LIMIT 1`, [id]);
      if (!rows[0]) return { ok: false as const, error: "not_found" };
      const fields: string[] = [];
      const vals: (string | number | null)[] = [];
      if (args.status != null) {
        const status = str(args.status);
        if (!["active", "inactive", "suspended"].includes(status)) {
          return { ok: false as const, error: "invalid status" };
        }
        if (id === admin.id && status !== "active") {
          return { ok: false as const, error: "cannot deactivate yourself" };
        }
        if (rows[0].role === "platform_owner" && status !== "active" && admin.role !== "platform_owner") {
          return { ok: false as const, error: "cannot change a platform owner" };
        }
        fields.push("status = ?");
        vals.push(status);
      }
      if (args.role != null) {
        if (admin.role !== "platform_owner") {
          return { ok: false as const, error: "only platform_owner can change roles" };
        }
        const role = str(args.role);
        if (!["platform_owner", "admin"].includes(role)) {
          return { ok: false as const, error: "invalid role" };
        }
        if (id === admin.id && role !== "platform_owner") {
          return { ok: false as const, error: "cannot demote yourself" };
        }
        fields.push("role = ?");
        vals.push(role);
      }
      if (args.firstName != null) {
        fields.push("first_name = ?");
        vals.push(str(args.firstName).slice(0, 100));
      }
      if (args.lastName != null) {
        fields.push("last_name = ?");
        vals.push(str(args.lastName).slice(0, 100));
      }
      if (!fields.length) return { ok: true as const, result: { member: mapAdminRow(rows[0]) } };
      vals.push(id);
      await getPool().execute(`UPDATE admins SET ${fields.join(", ")} WHERE id = ?`, vals);
      if (args.status && str(args.status) !== "active") {
        await getPool().execute(`UPDATE admin_sessions SET is_active = 0 WHERE admin_id = ?`, [id]);
      }
      const [updated] = await getPool().query<RowDataPacket[]>(`SELECT * FROM admins WHERE id = ?`, [id]);
      return { ok: true as const, result: { member: mapAdminRow(updated[0]) } };
    }
    if (name === "reminders_list") {
      const [flows] = await getPool().query<RowDataPacket[]>(`SELECT * FROM reminder_flows ORDER BY id DESC`);
      const [steps] = await getPool().query<RowDataPacket[]>(
        `SELECT * FROM reminder_flow_steps ORDER BY flow_id, step_order, id`,
      );
      const byFlow = new Map<number, RowDataPacket[]>();
      for (const s of steps) {
        const fid = Number(s.flow_id);
        if (!byFlow.has(fid)) byFlow.set(fid, []);
        byFlow.get(fid)!.push(s);
      }
      return {
        ok: true as const,
        result: {
          flows: flows.map((f) => ({
            id: Number(f.id), publicId: String(f.public_id), name: String(f.name),
            description: f.description ? String(f.description) : null,
            triggerEvent: String(f.trigger_event), audience: f.audience,
            isActive: !!f.is_active, updatedAt: new Date(f.updated_at).toISOString(),
            steps: (byFlow.get(Number(f.id)) || []).map((s) => ({
              id: Number(s.id), stepOrder: Number(s.step_order), stepType: s.step_type,
              delayMinutes: Number(s.delay_minutes),
              label: s.label ? String(s.label) : null,
              subject: s.subject ? String(s.subject) : null,
              body: s.body ? String(s.body) : null,
            })),
          })),
        },
      };
    }
    if (name === "reminders_create") {
      const flowName = str(args.name).trim();
      const triggerEvent = str(args.triggerEvent).trim();
      if (!flowName || !triggerEvent) return { ok: false as const, error: "name and triggerEvent required" };
      const publicId = crypto.randomUUID();
      const [ins] = await getPool().execute<ResultSetHeader>(
        `INSERT INTO reminder_flows
          (public_id, name, description, trigger_event, audience, is_active, created_by_admin_id)
         VALUES (?,?,?,?,?,?,?)`,
        [
          publicId, flowName.slice(0, 200), str(args.description) || null, triggerEvent,
          str(args.audience) || "staff", args.isActive === false ? 0 : 1, admin.id,
        ],
      );
      const steps = Array.isArray(args.steps) ? args.steps : [];
      for (let i = 0; i < steps.length; i++) {
        const s = steps[i] as Record<string, unknown>;
        await getPool().execute(
          `INSERT INTO reminder_flow_steps
            (flow_id, step_order, step_type, delay_minutes, label, subject, body) VALUES (?,?,?,?,?,?,?)`,
          [
            ins.insertId, Number(s.stepOrder) || i, str(s.stepType) || "send_email",
            Number(s.delayMinutes) || 0, str(s.label) || null, str(s.subject) || null, str(s.body) || null,
          ],
        );
      }
      return { ok: true as const, result: { publicId, id: ins.insertId } };
    }
    if (name === "reminders_update") {
      const publicId = str(args.publicId);
      if (!publicId) return { ok: false as const, error: "publicId required" };
      const fields: string[] = []; const vals: unknown[] = [];
      if (args.name != null) { fields.push("name = ?"); vals.push(str(args.name).slice(0, 200)); }
      if (args.description !== undefined) { fields.push("description = ?"); vals.push(str(args.description) || null); }
      if (args.isActive !== undefined) { fields.push("is_active = ?"); vals.push(args.isActive ? 1 : 0); }
      if (args.audience) { fields.push("audience = ?"); vals.push(str(args.audience)); }
      if (!fields.length) return { ok: true as const, result: { ok: true, publicId } };
      vals.push(publicId);
      const [upd] = await getPool().execute<ResultSetHeader>(
        `UPDATE reminder_flows SET ${fields.join(", ")} WHERE public_id = ?`,
        vals as (string | number | null)[],
      );
      if (!upd.affectedRows) return { ok: false as const, error: "not_found" };
      return { ok: true as const, result: { ok: true, publicId } };
    }
    if (name === "reminders_add_step") {
      const publicId = str(args.publicId);
      if (!publicId) return { ok: false as const, error: "publicId required" };
      const [flows] = await getPool().query<RowDataPacket[]>(
        `SELECT id FROM reminder_flows WHERE public_id = ? LIMIT 1`, [publicId],
      );
      if (!flows[0]) return { ok: false as const, error: "not_found" };
      await getPool().execute(
        `INSERT INTO reminder_flow_steps
          (flow_id, step_order, step_type, delay_minutes, label, subject, body) VALUES (?,?,?,?,?,?,?)`,
        [
          flows[0].id, Number(args.stepOrder) || 0, str(args.stepType) || "send_email",
          Number(args.delayMinutes) || 0, str(args.label) || null,
          str(args.subject) || null, str(args.body) || null,
        ],
      );
      return { ok: true as const, result: { ok: true, publicId } };
    }
    if (name === "reminders_delete") {
      const publicId = str(args.publicId);
      if (!publicId) return { ok: false as const, error: "publicId required" };
      const [del] = await getPool().execute<ResultSetHeader>(
        `DELETE FROM reminder_flows WHERE public_id = ?`, [publicId],
      );
      if (!del.affectedRows) return { ok: false as const, error: "not_found" };
      return { ok: true as const, result: { ok: true, publicId } };
    }
    if (name === "notifications_list") {
      const limit = Math.min(100, Math.max(1, Number(args.limit) || 50));
      const [countRows] = await getPool().query<RowDataPacket[]>(
        `SELECT COUNT(*) AS n FROM admin_notifications
          WHERE admin_id = ? AND read_at IS NULL`,
        [admin.id],
      );
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT * FROM admin_notifications WHERE admin_id = ? ORDER BY id DESC LIMIT ?`,
        [admin.id, limit],
      );
      return {
        ok: true as const,
        result: {
          unreadCount: Number(countRows[0]?.n || 0),
          notifications: rows.map((n) => ({
            id: Number(n.id), kind: String(n.kind), title: String(n.title),
            body: n.body ? String(n.body) : null, href: n.href ? String(n.href) : null,
            readAt: n.read_at ? new Date(n.read_at).toISOString() : null,
            createdAt: new Date(n.created_at).toISOString(),
          })),
        },
      };
    }
    if (name === "notifications_mark_read") {
      if (args.all === true || str(args.all) === "1") {
        await getPool().execute(
          `UPDATE admin_notifications SET read_at = NOW() WHERE admin_id = ? AND read_at IS NULL`,
          [admin.id],
        );
      } else if (Array.isArray(args.ids) && args.ids.length) {
        const ids = (args.ids as unknown[]).map(Number).filter((n) => Number.isFinite(n) && n > 0);
        if (!ids.length) return { ok: false as const, error: "ids required or all=true" };
        await getPool().execute(
          `UPDATE admin_notifications SET read_at = NOW()
            WHERE admin_id = ? AND id IN (${ids.map(() => "?").join(",")})`,
          [admin.id, ...ids],
        );
      } else {
        return { ok: false as const, error: "provide all=true or ids[]" };
      }
      return { ok: true as const, result: { ok: true } };
    }
    if (name === "send_email") {
      const subject = str(args.subject).trim().slice(0, 200);
      const body = str(args.body).trim().slice(0, 8000);
      if (!subject || !body) {
        return { ok: false as const, error: "subject and body required" };
      }

      let toEmail = str(args.to).trim().toLowerCase();
      let toName = str(args.toName).trim();
      const toAdminId = args.toAdminId != null ? Number(args.toAdminId) : 0;
      const toAdminEmail = str(args.toAdminEmail).trim().toLowerCase();

      if (toAdminId > 0 || toAdminEmail) {
        const [rows] = await getPool().query<RowDataPacket[]>(
          toAdminId > 0
            ? `SELECT id, email, first_name, last_name FROM admins WHERE id = ? AND status = 'active' LIMIT 1`
            : `SELECT id, email, first_name, last_name FROM admins WHERE email = ? AND status = 'active' LIMIT 1`,
          [toAdminId > 0 ? toAdminId : toAdminEmail],
        );
        if (!rows[0]) return { ok: false as const, error: "staff recipient not found" };
        toEmail = String(rows[0].email).trim().toLowerCase();
        toName =
          toName
          || `${rows[0].first_name || ""} ${rows[0].last_name || ""}`.trim();
      }

      if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
        return { ok: false as const, error: "valid to email (or toAdminId / toAdminEmail) required" };
      }

      const senderName =
        `${admin.firstName} ${admin.lastName}`.trim() || admin.email;
      const replyTo = formatAdminReplyTo(admin);
      if (!replyTo) {
        return { ok: false as const, error: "connected admin has no email for Reply-To" };
      }

      const ctaUrl = sanitizeEmailCtaUrl(str(args.ctaUrl));
      const ctaLabel = str(args.ctaLabel).trim() || null;
      const tpl = tplMcpStaffEmail({
        subject,
        body,
        recipientFirstName: toName.split(/\s+/).filter(Boolean)[0],
        senderName,
        ctaUrl,
        ctaLabel,
      });

      try {
        const sent = await sendEmail({
          to: toEmail,
          subject: tpl.subject,
          html: tpl.html,
          text: tpl.text,
          replyTo,
        });
        return {
          ok: true as const,
          result: {
            sent: true,
            to: toEmail,
            toName: toName || null,
            subject: tpl.subject,
            replyTo,
            from: mailFrom(),
            resendId: sent && "id" in sent ? sent.id : null,
            senderAdminId: admin.id,
            senderName,
          },
        };
      } catch (e) {
        console.error("[mcp] send_email", e);
        return { ok: false as const, error: "email send failed (check RESEND_API_KEY / domain)" };
      }
    }
    return { ok: false as const, error: "Unhandled tool" };
  }

  app.get("/api/mcp/tools", requireAdmin, async (_req, res) => {
    return res.json({
      tools: MCP_TOOLS.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
        readOnly: t.readOnly,
        requiresConfirm: !t.readOnly,
      })),
    });
  });

  app.get("/api/admin/mcp/audit", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT l.*, CONCAT(a.first_name,' ',a.last_name) AS admin_name
           FROM mcp_audit_logs l
           LEFT JOIN admins a ON a.id = l.admin_id
          ORDER BY l.id DESC LIMIT ?`, [limit],
      );
      return res.json({
        entries: rows.map((r) => ({
          id: Number(r.id),
          adminId: Number(r.admin_id),
          adminName: r.admin_name ? String(r.admin_name) : null,
          toolName: String(r.tool_name),
          confirm: !!r.confirm,
          request: parseJson(r.request_json, {}),
          result: parseJson(r.result_json, null),
          error: r.error_message ? String(r.error_message) : null,
          createdAt: new Date(r.created_at).toISOString(),
        })),
      });
    } catch (err) {
      console.error("[mcp] audit", err);
      return res.status(500).json({ error: "Could not load MCP audit." });
    }
  });

  app.post("/api/mcp/tools/call", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const name = str(req.body?.name);
      const args = (req.body?.arguments || req.body || {}) as Record<string, unknown>;
      const confirm = Boolean(req.body?.confirm);
      const result = await executeMcpTool(req.admin!, name, args, confirm);
      await getPool().execute(
        `INSERT INTO mcp_audit_logs (admin_id, tool_name, confirm, request_json, result_json, error_message) VALUES (?,?,?,?,?,?)`,
        [
          req.admin!.id, name, confirm ? 1 : 0,
          JSON.stringify(sanitizeMcpArgsForLog(args)),
          JSON.stringify(result.result ?? null),
          result.error || null,
        ],
      );
      return res.status(result.ok ? 200 : 400).json(result);
    } catch (err) {
      console.error("[mcp] call", err);
      return res.status(500).json({ ok: false, error: "Tool call failed." });
    }
  });

  app.get("/.well-known/oauth-authorization-server/api/mcp", (_req, res) => {
    const base = siteOrigin();
    res.json({
      issuer: base,
      authorization_endpoint: `${base}/api/mcp/oauth/authorize`,
      token_endpoint: `${base}/api/mcp/oauth/token`,
      registration_endpoint: `${base}/api/mcp/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code"],
      code_challenge_methods_supported: ["S256"],
    });
  });

  app.post("/api/mcp/oauth/register", async (req, res) => {
    try {
      const clientId = crypto.randomBytes(16).toString("hex");
      const rawUris = Array.isArray(req.body?.redirect_uris) ? req.body.redirect_uris.map(String) : [];
      const redirectUris = rawUris.filter((u: string) => mcpRedirectUriOkForRegistration(u));
      if (!redirectUris.length) {
        return res.status(400).json({
          error: "invalid_redirect_uri",
          error_description:
            "redirect_uris must be a known Claude/Cursor callback, loopback http, or cursor: scheme",
        });
      }
      await getPool().execute(
        `INSERT INTO mcp_oauth_clients (client_id, client_name, redirect_uris_json) VALUES (?,?,?)`,
        [clientId, str(req.body?.client_name) || "MCP Client", JSON.stringify(redirectUris)],
      );
      return res.status(201).json({
        client_id: clientId,
        client_id_issued_at: Math.floor(Date.now() / 1000),
        redirect_uris: redirectUris,
      });
    } catch (err) {
      console.error("[mcp] register", err);
      return res.status(500).json({ error: "registration_failed" });
    }
  });

  app.get("/api/mcp/oauth/authorize", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const clientId = str(req.query.client_id);
      const redirectUri = str(req.query.redirect_uri);
      const state = str(req.query.state);
      const challenge = str(req.query.code_challenge);
      const method = str(req.query.code_challenge_method) || "S256";
      if (!clientId || !redirectUri) return res.status(400).send("missing client_id or redirect_uri");
      if (method !== "S256") return res.status(400).send("unsupported code_challenge_method");
      if (!challenge) return res.status(400).send("code_challenge required");

      const [clients] = await getPool().query<RowDataPacket[]>(
        `SELECT * FROM mcp_oauth_clients WHERE client_id = ? LIMIT 1`, [clientId],
      );
      if (!clients[0]) return res.status(400).send("Unknown client");
      const registered = parseMcpRedirectUris(clients[0].redirect_uris_json);
      if (!mcpRedirectUriAllowed(redirectUri, registered)) {
        return res.status(400).send("invalid redirect_uri");
      }

      const code = crypto.randomBytes(24).toString("hex");
      await getPool().execute(
        `INSERT INTO mcp_oauth_codes
          (code_hash, client_id, admin_id, redirect_uri, code_challenge, code_challenge_method, expires_at)
         VALUES (?,?,?,?,?,?,?)`,
        [sha256(code), clientId, req.admin!.id, redirectUri, challenge, "S256", new Date(Date.now() + 10 * 60_000)],
      );
      const url = new URL(redirectUri);
      url.searchParams.set("code", code);
      if (state) url.searchParams.set("state", state);
      return res.redirect(url.toString());
    } catch (err) {
      console.error("[mcp] authorize", err);
      return res.status(500).send("authorize_failed");
    }
  });

  app.post("/api/mcp/oauth/token", async (req, res) => {
    try {
      const grantType = str(req.body?.grant_type) || "authorization_code";
      if (grantType !== "authorization_code") {
        return res.status(400).json({ error: "unsupported_grant_type" });
      }
      const code = str(req.body?.code);
      const clientId = str(req.body?.client_id);
      const redirectUri = str(req.body?.redirect_uri);
      const codeVerifier = str(req.body?.code_verifier);
      if (!code || !clientId || !redirectUri || !codeVerifier) {
        return res.status(400).json({ error: "invalid_request" });
      }

      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT * FROM mcp_oauth_codes
          WHERE code_hash = ? AND client_id = ? AND consumed_at IS NULL AND expires_at > NOW()
          LIMIT 1`,
        [sha256(code), clientId],
      );
      if (!rows[0]) return res.status(400).json({ error: "invalid_grant" });
      if (String(rows[0].redirect_uri) !== redirectUri) {
        return res.status(400).json({ error: "invalid_grant" });
      }
      if (!verifyPkceS256(codeVerifier, String(rows[0].code_challenge || ""))) {
        return res.status(400).json({ error: "invalid_grant" });
      }

      const [consumed] = await getPool().execute<ResultSetHeader>(
        `UPDATE mcp_oauth_codes SET consumed_at = NOW()
          WHERE id = ? AND consumed_at IS NULL AND expires_at > NOW()`,
        [rows[0].id],
      );
      if (!consumed.affectedRows) return res.status(400).json({ error: "invalid_grant" });

      const access = crypto.randomBytes(32).toString("hex");
      await getPool().execute(
        `INSERT INTO mcp_oauth_tokens (token_hash, refresh_token_hash, client_id, admin_id, scopes, expires_at)
         VALUES (?,?,?,?,?,?)`,
        [sha256(access), null, clientId, rows[0].admin_id, "admin", new Date(Date.now() + 30 * 864e5)],
      );
      return res.json({
        access_token: access,
        token_type: "bearer",
        expires_in: 30 * 86400,
      });
    } catch (err) {
      console.error("[mcp] token", err);
      return res.status(500).json({ error: "token_failed" });
    }
  });



  // ============================================================
  // TEAM INVITE / STATUS + TASK WATCHERS
  // ============================================================

  app.post("/api/admin/team", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      if (req.admin!.role !== "platform_owner") {
        return res.status(403).json({ error: "Only platform owners can invite staff." });
      }
      const email = str(req.body?.email).trim().toLowerCase();
      const firstName = str(req.body?.firstName).trim();
      const lastName = str(req.body?.lastName).trim();
      const role = str(req.body?.role) === "platform_owner" ? "platform_owner" : "admin";
      if (!email || !firstName || !lastName) {
        return res.status(400).json({ error: "email, firstName, and lastName are required." });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: "Valid email required." });
      }
      const [existing] = await getPool().query<RowDataPacket[]>(
        `SELECT id FROM admins WHERE email = ? LIMIT 1`, [email],
      );
      if (existing[0]) {
        return res.status(409).json({ error: "That email is already on the team." });
      }
      const [ins] = await getPool().execute<ResultSetHeader>(
        `INSERT INTO admins (email, first_name, last_name, role, status, preferred_language)
         VALUES (?,?,?,?, 'active', ?)`,
        [email, firstName.slice(0, 100), lastName.slice(0, 100), role, str(req.body?.preferredLanguage) === "es" ? "es" : "en"],
      );
      const code = await createAdminOtp(ins.insertId, "login", req.ip);
      const inviteHtml = emailLayout({
        title: "You're invited",
        preheader: "Sign in to Gomez Framework admin",
        bodyHtml: `<h1 style="margin:0 0 12px;font-size:22px;font-weight:800;color:${GF_COLORS.ink}">Welcome to the team</h1>
<p style="margin:0 0 12px;color:${GF_COLORS.body}">Hi ${escapeHtml(firstName)}, you were invited as <strong>${escapeHtml(role === "platform_owner" ? "Platform owner" : "Admin")}</strong>.</p>
<p style="margin:0 0 16px;color:${GF_COLORS.body}">Use this one-time code to sign in (expires in ${OTP_TTL_MIN} minutes):</p>
<p style="margin:0 0 16px;font-size:32px;font-weight:800;letter-spacing:0.28em;color:${GF_COLORS.navy}">${escapeHtml(code)}</p>
${emailButton(`${siteOrigin()}/admin/login`, "Open admin login")}`,
      });
      void sendEmail({
        to: email,
        subject: "You're invited to Gomez Framework admin",
        html: inviteHtml,
      }).catch((e) => console.error("[team] invite email", e));
      const [rows] = await getPool().query<RowDataPacket[]>(`SELECT * FROM admins WHERE id = ?`, [ins.insertId]);
      return res.status(201).json({ member: mapAdminRow(rows[0]) });
    } catch (err) {
      console.error("[team] invite", err);
      return res.status(500).json({ error: "Could not invite teammate." });
    }
  });

  app.patch("/api/admin/team/:id", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const id = Number(str(req.params.id));
      if (!id) return res.status(400).json({ error: "Invalid id." });
      const [rows] = await getPool().query<RowDataPacket[]>(`SELECT * FROM admins WHERE id = ? LIMIT 1`, [id]);
      if (!rows[0]) return res.status(404).json({ error: "Not found." });
      const fields: string[] = [];
      const vals: (string | number | null)[] = [];
      if (req.body?.status != null) {
        const status = str(req.body.status);
        if (!["active", "inactive", "suspended"].includes(status)) {
          return res.status(400).json({ error: "Invalid status." });
        }
        if (id === req.admin!.id && status !== "active") {
          return res.status(400).json({ error: "You cannot deactivate yourself." });
        }
        if (rows[0].role === "platform_owner" && status !== "active" && req.admin!.role !== "platform_owner") {
          return res.status(403).json({ error: "Cannot change a platform owner." });
        }
        fields.push("status = ?");
        vals.push(status);
      }
      if (req.body?.role != null) {
        if (req.admin!.role !== "platform_owner") {
          return res.status(403).json({ error: "Only platform owners can change roles." });
        }
        const role = str(req.body.role);
        if (!["platform_owner", "admin"].includes(role)) {
          return res.status(400).json({ error: "Invalid role." });
        }
        if (id === req.admin!.id && role !== "platform_owner") {
          return res.status(400).json({ error: "You cannot demote yourself." });
        }
        fields.push("role = ?");
        vals.push(role);
      }
      if (req.body?.firstName != null) {
        fields.push("first_name = ?");
        vals.push(str(req.body.firstName).slice(0, 100));
      }
      if (req.body?.lastName != null) {
        fields.push("last_name = ?");
        vals.push(str(req.body.lastName).slice(0, 100));
      }
      if (!fields.length) return res.json({ member: mapAdminRow(rows[0]) });
      vals.push(id);
      await getPool().execute(`UPDATE admins SET ${fields.join(", ")} WHERE id = ?`, vals);
      if (req.body?.status && str(req.body.status) !== "active") {
        await getPool().execute(`UPDATE admin_sessions SET is_active = 0 WHERE admin_id = ?`, [id]);
      }
      const [updated] = await getPool().query<RowDataPacket[]>(`SELECT * FROM admins WHERE id = ?`, [id]);
      return res.json({ member: mapAdminRow(updated[0]) });
    } catch (err) {
      console.error("[team] patch", err);
      return res.status(500).json({ error: "Could not update teammate." });
    }
  });

  app.put("/api/admin/tasks/:publicId/watchers", requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const [rows] = await getPool().query<RowDataPacket[]>(
        `SELECT id FROM crm_tasks WHERE public_id = ? AND deleted_at IS NULL LIMIT 1`,
        [str(req.params.publicId)],
      );
      if (!rows[0]) return res.status(404).json({ error: "Task not found." });
      const ids = Array.isArray(req.body?.adminIds)
        ? [
            ...new Set(
              (req.body.adminIds as unknown[])
                .map((x) => Number(x))
                .filter((n): n is number => Number.isFinite(n) && n > 0),
            ),
          ]
        : [];
      await getPool().execute(`DELETE FROM crm_task_watchers WHERE task_id = ?`, [rows[0].id]);
      for (const aid of ids) {
        await getPool().execute(
          `INSERT IGNORE INTO crm_task_watchers (task_id, admin_id) VALUES (?,?)`,
          [rows[0].id, aid],
        );
      }
      await getPool().execute(
        `INSERT INTO crm_task_events (task_id, actor_admin_id, event_type, payload_json) VALUES (?,?,?,?)`,
        [rows[0].id, req.admin!.id, "watchers_updated", JSON.stringify({ adminIds: ids })],
      );
      return res.json({ task: await loadTaskDetail(str(req.params.publicId)) });
    } catch (err) {
      console.error("[crm] watchers", err);
      return res.status(500).json({ error: "Could not update watchers." });
    }
  });

  // ============================================================
  // CRON — REMINDERS (due soon / overdue + pending jobs)
  // ============================================================

  function assertCronAuthorized(req: Request, res: Response): boolean {
    const secret = process.env.CRON_SECRET?.trim();
    if (!secret) {
      res.status(503).json({ error: "CRON_SECRET not configured on server" });
      return false;
    }
    const headerSecret = String(req.headers["x-cron-secret"] || "");
    const auth = String(req.headers.authorization || "");
    const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
    const provided = headerSecret || bearer;
    const a = Buffer.from(String(provided || ""));
    const b = Buffer.from(secret);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(401).json({ error: "Unauthorized" });
      return false;
    }
    return true;
  }

  async function scheduleDueRemindersForTask(task: RowDataPacket) {
    if (!task.due_at || !task.assignee_admin_id) return;
    const due = new Date(task.due_at);
    if (Number.isNaN(due.getTime())) return;
    const [soonFlows] = await getPool().query<RowDataPacket[]>(
      `SELECT id FROM reminder_flows WHERE trigger_event = 'task_due_soon' AND is_active = 1 LIMIT 1`,
    );
    const [overFlows] = await getPool().query<RowDataPacket[]>(
      `SELECT id FROM reminder_flows WHERE trigger_event = 'task_overdue' AND is_active = 1 LIMIT 1`,
    );
    const attach = async (flowId: number, kind: string, when: Date) => {
      const idem = `task:${task.id}:flow:${kind}`;
      try {
        const [ins] = await getPool().execute<ResultSetHeader>(
          `INSERT INTO reminder_flow_attachments
            (public_id, flow_id, attachable_type, attachable_id, status, context_json, idempotency_key)
           VALUES (?,?,?,?,?,?,?)
           ON DUPLICATE KEY UPDATE status = IF(status = 'cancelled', 'active', status), updated_at = NOW()`,
          [
            crypto.randomUUID(), flowId, "task", String(task.id), "active",
            JSON.stringify({
              taskId: task.id, taskKey: task.task_key, title: task.title,
              assigneeId: task.assignee_admin_id, dueAt: due.toISOString(), publicId: task.public_id,
            }),
            idem,
          ],
        );
        let attachmentId = ins.insertId;
        if (!attachmentId) {
          const [ex] = await getPool().query<RowDataPacket[]>(
            `SELECT id FROM reminder_flow_attachments WHERE idempotency_key = ? LIMIT 1`, [idem],
          );
          attachmentId = Number(ex[0]?.id || 0);
        }
        if (!attachmentId) return;
        const [steps] = await getPool().query<RowDataPacket[]>(
          `SELECT * FROM reminder_flow_steps WHERE flow_id = ? ORDER BY step_order, id`, [flowId],
        );
        for (const step of steps) {
          const scheduled = new Date(when.getTime() + Number(step.delay_minutes) * 60_000);
          await getPool().execute(
            `INSERT IGNORE INTO reminder_jobs
              (attachment_id, step_id, scheduled_for, status, channel, dedupe_key)
             VALUES (?,?,?,?,?,?)`,
            [
              attachmentId, step.id, scheduled, "pending",
              step.step_type === "internal_alert" ? "in_app" : "email",
              `${idem}:step:${step.id}`,
            ],
          );
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (!/Duplicate/i.test(msg)) console.error("[reminders] schedule", e);
      }
    };
    if (soonFlows[0]) {
      await attach(Number(soonFlows[0].id), "due_soon", new Date(due.getTime() - 24 * 60 * 60 * 1000));
    }
    if (overFlows[0]) {
      await attach(Number(overFlows[0].id), "overdue", due);
    }
  }

  async function processPendingReminderJobs(limit = 40) {
    const [jobs] = await getPool().query<RowDataPacket[]>(
      `SELECT j.*, s.step_type, s.subject, s.body, a.context_json, a.attachable_id, a.flow_id
         FROM reminder_jobs j
         JOIN reminder_flow_steps s ON s.id = j.step_id
         JOIN reminder_flow_attachments a ON a.id = j.attachment_id
        WHERE j.status = 'pending' AND j.scheduled_for <= NOW()
          AND a.status = 'active'
        ORDER BY j.scheduled_for ASC
        LIMIT ?`,
      [limit],
    );
    let sent = 0;
    for (const job of jobs) {
      try {
        const ctx = parseJson<Record<string, unknown>>(job.context_json, {});
        const taskPublicId = str(ctx.publicId);
        const taskKey = str(ctx.taskKey);
        const title = str(ctx.title);
        const assigneeId = Number(ctx.assigneeId || 0);
        // Skip if task done
        const [taskRows] = await getPool().query<RowDataPacket[]>(
          `SELECT t.id, s.is_terminal FROM crm_tasks t
            JOIN crm_workflow_statuses s ON s.id = t.status_id
           WHERE t.id = ? LIMIT 1`,
          [Number(job.attachable_id)],
        );
        if (taskRows[0]?.is_terminal) {
          await getPool().execute(`UPDATE reminder_jobs SET status = 'skipped' WHERE id = ?`, [job.id]);
          continue;
        }
        const subject = str(job.subject)
          .replace(/\{\{task_key\}\}/g, taskKey)
          .replace(/\{\{title\}\}/g, title) || `${taskKey}: ${title}`;
        const body = str(job.body)
          .replace(/\{\{task_key\}\}/g, taskKey)
          .replace(/\{\{title\}\}/g, title)
          .replace(/\{\{due_at\}\}/g, str(ctx.dueAt))
          .replace(/\{\{task_url\}\}/g, `${siteOrigin()}/admin/tasks?open=${taskPublicId}`);
        if (assigneeId) {
          if (job.channel === "in_app" || job.step_type === "internal_alert") {
            await pushAdminNotification({
              adminId: assigneeId,
              kind: "reminder",
              title: subject.slice(0, 255),
              body,
              href: `/admin/tasks?open=${taskPublicId}`,
              entityType: "task",
              entityId: taskPublicId,
            });
          }
          if (job.channel === "email" || job.step_type === "send_email") {
            const [adminRows] = await getPool().query<RowDataPacket[]>(
              `SELECT email, first_name FROM admins WHERE id = ? AND status = 'active' LIMIT 1`,
              [assigneeId],
            );
            if (adminRows[0]) {
              await sendEmail({
                to: String(adminRows[0].email),
                subject: subject.slice(0, 200),
                html: emailLayout({
                  title: subject,
                  preheader: title,
                  bodyHtml: `<p style="color:${GF_COLORS.body}">${escapeHtml(body).replace(/\n/g, "<br/>")}</p>
${emailButton(`${siteOrigin()}/admin/tasks?open=${taskPublicId}`, "Open task")}`,
                }),
              });
            }
          }
        }
        await getPool().execute(
          `UPDATE reminder_jobs SET status = 'sent', sent_at = NOW(), attempt_count = attempt_count + 1 WHERE id = ?`,
          [job.id],
        );
        sent += 1;
      } catch (e) {
        console.error("[cron] job", job.id, e);
        await getPool().execute(
          `UPDATE reminder_jobs SET status = 'failed', attempt_count = attempt_count + 1, last_error = ? WHERE id = ?`,
          [(e instanceof Error ? e.message : String(e)).slice(0, 500), job.id],
        );
      }
    }
    return sent;
  }

  const handleProcessReminders = async (req: Request, res: Response) => {
    try {
      if (!assertCronAuthorized(req, res)) return;
      // Ensure due/overdue attachments exist for open tasks
      const [openTasks] = await getPool().query<RowDataPacket[]>(
        `SELECT t.* FROM crm_tasks t
          JOIN crm_workflow_statuses s ON s.id = t.status_id
         WHERE t.deleted_at IS NULL AND t.due_at IS NOT NULL AND s.is_terminal = 0
           AND t.due_at < DATE_ADD(NOW(), INTERVAL 2 DAY)
         LIMIT 200`,
      );
      for (const t of openTasks) {
        await scheduleDueRemindersForTask(t);
      }
      const sent = await processPendingReminderJobs(50);
      return res.json({ ok: true, scheduledFromOpen: openTasks.length, jobsSent: sent });
    } catch (err) {
      console.error("[cron] process-reminders", err);
      return res.status(500).json({ error: "Cron failed." });
    } finally {
      await releasePool();
    }
  };

  app.get("/api/cron/process-reminders", handleProcessReminders);
  app.post("/api/cron/process-reminders", handleProcessReminders);

  /** Daily TiDB housekeeping — purge expired auth/MCP rows to keep storage + RU low. */
  const handleDbHousekeep = async (req: Request, res: Response) => {
    try {
      if (!assertCronAuthorized(req, res)) return;
      const db = getPool();
      const [otp] = await db.execute<ResultSetHeader>(
        `DELETE FROM admin_otp_codes
          WHERE expires_at < UTC_TIMESTAMP() OR consumed_at IS NOT NULL`,
      );
      const [sessions] = await db.execute<ResultSetHeader>(
        `DELETE FROM admin_sessions
          WHERE expires_at < NOW() OR (is_active = 0 AND created_at < DATE_SUB(NOW(), INTERVAL 14 DAY))`,
      );
      const [devices] = await db.execute<ResultSetHeader>(
        `DELETE FROM admin_trusted_devices
          WHERE expires_at < NOW() OR revoked_at IS NOT NULL`,
      );
      const [codes] = await db.execute<ResultSetHeader>(
        `DELETE FROM mcp_oauth_codes
          WHERE expires_at < NOW() OR consumed_at IS NOT NULL`,
      );
      const [tokens] = await db.execute<ResultSetHeader>(
        `DELETE FROM mcp_oauth_tokens
          WHERE expires_at < NOW() OR revoked_at IS NOT NULL`,
      );
      const [jobs] = await db.execute<ResultSetHeader>(
        `DELETE FROM reminder_jobs
          WHERE status IN ('sent','skipped','failed')
            AND scheduled_for < DATE_SUB(NOW(), INTERVAL 30 DAY)`,
      );
      const [audit] = await db.execute<ResultSetHeader>(
        `DELETE FROM mcp_audit_logs
          WHERE created_at < DATE_SUB(NOW(), INTERVAL 90 DAY)`,
      );
      return res.json({
        ok: true,
        deleted: {
          otpCodes: otp.affectedRows,
          sessions: sessions.affectedRows,
          trustedDevices: devices.affectedRows,
          mcpCodes: codes.affectedRows,
          mcpTokens: tokens.affectedRows,
          reminderJobs: jobs.affectedRows,
          mcpAudit: audit.affectedRows,
        },
      });
    } catch (err) {
      console.error("[cron] db-housekeep", err);
      return res.status(500).json({ error: "Housekeep failed." });
    } finally {
      await releasePool();
    }
  };

  app.get("/api/cron/db-housekeep", handleDbHousekeep);
  app.post("/api/cron/db-housekeep", handleDbHousekeep);


  // ============================================================
  // DISCOVERY WIZARD
  // ============================================================

  app.post("/api/discovery", async (req, res) => {
    try {
      const body = (req.body || {}) as DiscoveryContactData;
      const company = str(body.company_name).trim();
      const name = str(body.contact_name).trim();
      const email = str(body.contact_email).trim().toLowerCase();
      if (!company || !name || !email) {
        return res.status(400).json({
          error: "Company, name, and email are required to get started.",
        });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: "Please enter a valid email." });
      }

      const publicId = newPublicId();
      const resumeToken = newResumeToken();
      const expires = tokenExpiry(30);
      const currentChapter: DiscoveryChapterKey = "outcome";

      const [result] = await getPool().execute<ResultSetHeader>(
        `INSERT INTO discovery_submissions (
          public_id, resume_token, resume_token_expires_at, status, current_chapter,
          company_name, contact_name, contact_email, contact_phone, industry,
          prepared_for, target_go_live
        ) VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          publicId,
          resumeToken,
          expires,
          currentChapter,
          company,
          name,
          email,
          str(body.contact_phone).trim() || null,
          str(body.industry).trim() || null,
          str(body.prepared_for).trim() || null,
          str(body.target_go_live).trim() || null,
        ],
      );

      const row = await findSubmissionByPublicId(publicId);
      if (!row) {
        return res.status(500).json({ error: "Could not create discovery." });
      }

      const submission = await loadPayload(row);
      const link = resumeUrl(publicId, resumeToken);

      const welcome = tplDiscoveryWelcome({
        firstName: name.split(" ")[0] || name,
        company,
        resumeLink: link,
      });
      void sendEmail({
        to: email,
        subject: welcome.subject,
        html: welcome.html,
      }).catch((e) => console.error("[discovery] welcome email", e));

      const response: DiscoveryCreateResponse = {
        publicId,
        resumeToken,
        currentChapter,
        submission,
      };
      console.log("[discovery] created", result.insertId, publicId);
      return res.status(201).json(response);
    } catch (err) {
      console.error("[discovery] create", err);
      return res.status(500).json({ error: "Could not start discovery." });
    }
  });

  app.get("/api/discovery/:publicId", async (req, res) => {
    try {
      const row = await findSubmissionByPublicId(req.params.publicId);
      if (!row) return res.status(404).json({ error: "Discovery not found." });
      await assertToken(row, String(req.query.token || ""));
      const submission = await loadPayload(row);
      return res.json(submission);
    } catch (err: unknown) {
      const status = (err as { status?: number })?.status || 500;
      const message =
        err instanceof Error ? err.message : "Could not load discovery.";
      if (status === 401) return res.status(401).json({ error: message });
      console.error("[discovery] load", err);
      return res.status(500).json({ error: "Could not load discovery." });
    }
  });

  app.put("/api/discovery/:publicId/chapter/:chapterKey", async (req, res) => {
    try {
      const chapterKey = req.params.chapterKey as DiscoveryChapterKey;
      if (!CHAPTER_ORDER.includes(chapterKey)) {
        return res.status(400).json({ error: "Unknown chapter." });
      }
      const row = await findSubmissionByPublicId(req.params.publicId);
      if (!row) return res.status(404).json({ error: "Discovery not found." });
      if (row.status === "submitted") {
        return res.status(409).json({ error: "This discovery was already submitted." });
      }
      await assertToken(row, String(req.body?.token || ""));

      const data = req.body?.data;
      if (!data || typeof data !== "object") {
        return res.status(400).json({ error: "Missing chapter data." });
      }

      await saveChapterData(row.id, chapterKey, data);
      const advanced = nextChapter(chapterKey);
      await getPool().execute(
        `UPDATE discovery_submissions SET current_chapter = ? WHERE id = ?`,
        [advanced, row.id],
      );

      return res.json({
        publicId: row.public_id,
        currentChapter: advanced,
        saved: true as const,
      });
    } catch (err: unknown) {
      const status = (err as { status?: number })?.status || 500;
      const message =
        err instanceof Error ? err.message : "Could not save chapter.";
      if (status === 401) return res.status(401).json({ error: message });
      console.error("[discovery] save", err);
      return res.status(500).json({ error: "Could not save chapter." });
    }
  });

  app.post("/api/discovery/:publicId/submit", async (req, res) => {
    try {
      const row = await findSubmissionByPublicId(req.params.publicId);
      if (!row) return res.status(404).json({ error: "Discovery not found." });
      await assertToken(row, String(req.body?.token || ""));

      if (row.status !== "submitted") {
        await getPool().execute(
          `UPDATE discovery_submissions
             SET status = 'submitted', submitted_at = NOW(), current_chapter = 'wrap'
           WHERE id = ?`,
          [row.id],
        );
        void createDiscoveryFollowUpTask({
          companyName: row.company_name,
          contactName: row.contact_name,
          contactEmail: row.contact_email,
          publicId: row.public_id,
          submissionId: row.id,
        }).catch((e) => console.error("[discovery] create task", e));
      }

      const payload = await loadPayload(
        (await findSubmissionByPublicId(row.public_id)) || row,
      );
      const firstName = row.contact_name.split(" ")[0] || row.contact_name;

      const thankYou = tplDiscoveryThankYou({
        firstName,
        company: row.company_name,
      });
      void sendEmail({
        to: row.contact_email,
        subject: thankYou.subject,
        html: thankYou.html,
      }).catch((e) => console.error("[discovery] client thank-you", e));

      const adminMail = tplDiscoveryAdminNotify({
        company: row.company_name,
        contactName: row.contact_name,
        contactEmail: row.contact_email,
        industry: row.industry,
        publicId: row.public_id,
        payloadJson: JSON.stringify(payload, null, 2),
      });

      // Notify every active staff member (email + in-app) — no single notify env.
      void (async () => {
        try {
          const [staff] = await getPool().query<RowDataPacket[]>(
            `SELECT id, email FROM admins WHERE status = 'active'`,
          );
          await Promise.all(
            staff.map(async (a) => {
              await pushAdminNotification({
                adminId: Number(a.id),
                kind: "discovery_submitted",
                title: `New discovery — ${row.company_name}`,
                body: `${row.contact_name} <${row.contact_email}>`,
                href: `/admin/tasks`,
                entityType: "discovery_submission",
                entityId: row.public_id,
              });
              await sendEmail({
                to: String(a.email),
                subject: adminMail.subject,
                html: adminMail.html,
              });
            }),
          );
        } catch (e) {
          console.error("[discovery] notify staff", e);
        }
      })();

      return res.json({ ok: true as const });
    } catch (err: unknown) {
      const status = (err as { status?: number })?.status || 500;
      const message =
        err instanceof Error ? err.message : "Could not submit discovery.";
      if (status === 401) return res.status(401).json({ error: message });
      console.error("[discovery] submit", err);
      return res.status(500).json({ error: "Could not submit discovery." });
    }
  });

  app.post("/api/discovery/resume", async (req, res) => {
    try {
      const email = str(req.body?.email).trim().toLowerCase();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: "Enter a valid email." });
      }

      const [rows] = await getPool().query<SubmissionRow[]>(
        `SELECT * FROM discovery_submissions
          WHERE contact_email = ? AND status = 'draft'
          ORDER BY updated_at DESC LIMIT 1`,
        [email],
      );
      const row = rows[0];
      // Always return ok to avoid email enumeration
      if (!row) return res.json({ ok: true as const });

      const resumeToken = newResumeToken();
      const expires = tokenExpiry(30);
      await getPool().execute(
        `UPDATE discovery_submissions
           SET resume_token = ?, resume_token_expires_at = ?
         WHERE id = ?`,
        [resumeToken, expires, row.id],
      );

      const link = resumeUrl(row.public_id, resumeToken);
      const resumeMail = tplDiscoveryResume({
        company: row.company_name,
        resumeLink: link,
      });
      await sendEmail({
        to: email,
        subject: resumeMail.subject,
        html: resumeMail.html,
      });

      return res.json({ ok: true as const });
    } catch (err) {
      console.error("[discovery] resume", err);
      return res.status(500).json({ error: "Could not send resume link." });
    }
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error("[API error]", err);
    if (!res.headersSent) {
      res.status(500).json({ error: "Internal server error" });
    }
  });

  return app;
}

// ============================================================================
// EXPORTS — Vercel serverless + Vite dev server
// ============================================================================

let app: ReturnType<typeof buildApp>;
if (process.env.VITEST === "true") {
  app = express() as ReturnType<typeof buildApp>;
} else {
  try {
    app = buildApp();
  } catch (initErr: unknown) {
    const message =
      initErr instanceof Error ? initErr.message : String(initErr);
    console.error("[API init] Fatal error during startup:", message);
    app = express() as ReturnType<typeof buildApp>;
    app.use((_req: Request, res: Response) => {
      res.status(503).json({
        error:
          "Service unavailable — server failed to initialise. Check environment variables.",
      });
    });
  }
}

export default function handler(req: VercelRequest, res: VercelResponse) {
  try {
    return app(req as any, res as any);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[API handler]", message);
    if (!res.headersSent) {
      res.status(500).json({ error: "Internal server error" });
    }
  }
}

export function createServer() {
  return buildApp();
}
