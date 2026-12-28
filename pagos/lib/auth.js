import { randomUUID } from "node:crypto";
import { getIdentity } from "../cursor/identity.js";
import { sql } from "./db.js";
import { decrypt, encrypt, hash, hashPassword, token } from "./security.mjs";

export const IDLE_MINUTES = 30;
export const ABSOLUTE_HOURS = 12;
export const CONSENT_VERSION = "2026-12-28";

const published = () => Boolean(process.env.CURSOR_APP_ID?.trim() || process.env.VERCEL);
export const isLocal = () => !published();

export class AuthError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function json(body, status = 200, cookies = []) {
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return Response.json(body, { status, headers });
}

export function checkWrite(request) {
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  if (
    (site !== null && site !== "same-origin" && site !== "none") ||
    (site === null && (!origin || origin === "null"))
  ) throw new AuthError("Solicitud no permitida.", 403);
  if (!(request.headers.get("content-type") || "").toLowerCase().startsWith("application/json")) {
    throw new AuthError("Formato de solicitud no permitido.", 415);
  }
}

export async function readJson(request, max = 16384) {
  if (Number(request.headers.get("content-length") || 0) > max) throw new AuthError("La solicitud es demasiado grande.", 413);
  if (!request.body) throw new AuthError("Solicitud no válida.");
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new AuthError("La solicitud es demasiado grande.", 413);
    }
    chunks.push(value);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    throw new AuthError("Solicitud no válida.");
  }
}

export async function context(request) {
  const identity = await getIdentity(request);
  const hasHeader = request.headers.has("x-cursor-identity-v2") || request.headers.has("x-cursor-identity");
  if (hasHeader && !identity.verified) throw new AuthError("No pudimos verificar tu acceso. Vuelve a abrir la aplicación.", 401);
  const stage = identity.verified && identity.stage === "preview" ? "preview" : "production";
  const legacyOwner = identity.verified && identity.kind === "person" ? `${stage}:${identity.sub}` : null;
  return { stage, legacyOwner };
}

function cookieName() {
  return published() ? "__Host-aldia_session" : "aldia_session";
}

function readCookie(request) {
  const cookies = request.headers.get("cookie") || "";
  for (const part of cookies.split(";")) {
    const index = part.indexOf("=");
    if (index > 0 && part.slice(0, index).trim() === cookieName()) return part.slice(index + 1).trim();
  }
  return null;
}

export function clearCookie() {
  return `${cookieName()}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${published() ? "; Secure" : ""}`;
}

export function deviceOf(request) {
  const ua = request.headers.get("user-agent") || "";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} en ${os}` : browser;
}

export async function createSession(user, request) {
  const raw = token();
  await sql(
    `insert into app_sessions (token_hash, id, user_id, stage, device, expires_at)
     values ($1, $2, $3, $4, $5, now() + interval '12 hours')`,
    [hash(raw), randomUUID(), user.id, user.stage, deviceOf(request)],
  );
  return `${cookieName()}=${raw}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${ABSOLUTE_HOURS * 3600}${published() ? "; Secure" : ""}`;
}

export async function getSession(request, ctx, { touch = false } = {}) {
  const raw = readCookie(request);
  if (!raw || raw.length > 200) return null;
  const rows = await sql(
    `select u.*, s.id as session_id, s.last_active_at, s.expires_at
     from app_sessions s join app_users u on u.id = s.user_id
     where s.token_hash = $1 and s.stage = $2 and u.stage = $2
       and s.expires_at > now() and s.last_active_at > now() - interval '30 minutes'`,
    [hash(raw), ctx.stage],
  );
  const user = rows[0];
  if (!user) return null;
  if (touch) {
    await sql(
      "update app_sessions set last_active_at = now() where id = $1 and last_active_at < now() - interval '30 seconds'",
      [user.session_id],
    );
  }
  return user;
}

export function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    twoFactor: Boolean(user.totp_secret),
  };
}

let keyPromise;
export async function encryptionKey() {
  if (!keyPromise) {
    keyPromise = (async () => {
      await sql(
        "insert into app_secrets (name, value) values ('data-encryption-v1', $1) on conflict (name) do nothing",
        [Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64")],
      );
      const rows = await sql("select value from app_secrets where name = 'data-encryption-v1'");
      return Buffer.from(rows[0].value, "base64");
    })().catch((error) => {
      keyPromise = undefined;
      throw error;
    });
  }
  return keyPromise;
}

export async function seal(value, context) {
  return encrypt(value, await encryptionKey(), context);
}

export async function unseal(value, context) {
  return decrypt(typeof value === "string" ? JSON.parse(value) : value, await encryptionKey(), context);
}

export async function sealData(data, owner) {
  return JSON.stringify(await seal(data, `payments:${owner}`));
}

export async function openData(stored, owner) {
  if (stored && stored.encrypted === 1) return unseal(stored, `payments:${owner}`);
  return stored;
}

let dummyHash;
export async function getDummyHash() {
  dummyHash ??= hashPassword(token());
  return dummyHash;
}

export async function rateLimit(key, limit, minutes) {
  const rows = await sql(
    `insert into app_rate_limits (key, count, reset_at)
     values ($1, 1, now() + ($2 * interval '1 minute'))
     on conflict (key) do update set
       count = case when app_rate_limits.reset_at <= now() then 1 else app_rate_limits.count + 1 end,
       reset_at = case when app_rate_limits.reset_at <= now() then excluded.reset_at else app_rate_limits.reset_at end
     returning count`,
    [hash(key), minutes],
  );
  if (rows[0].count > limit) {
    throw new AuthError("Demasiados intentos. Espera unos minutos y vuelve a intentarlo.", 429);
  }
}

export async function audit(userId, event, request) {
  await sql(
    "insert into app_security_events (id, user_id, event, device) values ($1, $2, $3, $4)",
    [randomUUID(), userId, event, deviceOf(request)],
  );
}

export function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export function emailAvailable() {
  return emailConfigured() || isLocal();
}

export async function sendEmail(to, subject, text) {
  const key = process.env.RESEND_API_KEY?.trim();
  if (key) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.AUTH_EMAIL_FROM?.trim() || "Al día <onboarding@resend.com>",
        to: [to],
        subject,
        text,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new AuthError("No pudimos enviar el correo. Inténtalo de nuevo más tarde.", 503);
    return;
  }
  if (isLocal()) {
    const id = randomUUID();
    await sql("insert into app_dev_emails (id, content) values ($1, $2)", [
      id,
      JSON.stringify(await seal({ to, subject, text }, `dev-email:${id}`)),
    ]);
    return;
  }
  throw new AuthError("El envío de correos aún no está configurado.", 503);
}

export async function cleanup() {
  await sql("delete from app_challenges where expires_at <= now()");
  await sql("delete from app_sessions where expires_at <= now() or last_active_at <= now() - interval '30 minutes'");
  await sql("delete from app_rate_limits where reset_at <= now()");
  await sql("delete from app_dev_emails where created_at <= now() - interval '1 hour'");
}
