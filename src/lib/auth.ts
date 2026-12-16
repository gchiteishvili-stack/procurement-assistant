import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { query } from "./db";

export const SESSION_COOKIE = "pa_session";
const LOGIN_TOKEN_TTL_MIN = 20;
const SESSION_TTL_DAYS = 30;
const MAX_LINKS_PER_HOUR = 5;

export type User = {
  id: string;
  email: string;
  name: string | null;
  organization: string | null;
  plan: string;
  is_admin: boolean;
};

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");

export function normalizeEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  if (email.length > 254) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

/** ქმნის ერთჯერად ტოკენს. აბრუნებს null-ს, თუ ლიმიტი ამოწურულია. */
export async function createLoginToken(email: string, ip: string | null): Promise<string | null> {
  const [{ n }] = await query<{ n: number }>(
    `SELECT count(*)::int AS n FROM login_tokens
     WHERE email = $1 AND created_at > now() - interval '1 hour'`,
    [email],
  );
  if (n >= MAX_LINKS_PER_HOUR) return null;
  const token = newToken();
  await query(
    `INSERT INTO login_tokens (email, token_hash, expires_at, requested_ip)
     VALUES ($1, $2, now() + make_interval(mins => $3), $4)`,
    [email, sha256(token), LOGIN_TOKEN_TTL_MIN, ip],
  );
  return token;
}

/** ტოკენის გამოყენება: ქმნის მომხმარებელს (თუ ახალია) და სესიას, აყენებს ქუქის. */
export async function consumeLoginToken(token: string, userAgent: string | null): Promise<boolean> {
  const rows = await query<{ email: string }>(
    `UPDATE login_tokens SET used_at = now()
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
     RETURNING email`,
    [sha256(token)],
  );
  if (rows.length === 0) return false;
  const [user] = await query<{ id: string }>(
    `INSERT INTO users (email, last_login_at) VALUES ($1, now())
     ON CONFLICT (email) DO UPDATE SET last_login_at = now()
     RETURNING id`,
    [rows[0].email],
  );
  const sessionToken = newToken();
  await query(
    `INSERT INTO sessions (user_id, token_hash, expires_at, user_agent)
     VALUES ($1, $2, now() + make_interval(days => $3), $4)`,
    [user.id, sha256(sessionToken), SESSION_TTL_DAYS, userAgent?.slice(0, 300) ?? null],
  );
  (await cookies()).set(SESSION_COOKIE, sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_DAYS * 24 * 3600,
  });
  return true;
}

export async function getCurrentUser(): Promise<User | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const rows = await query<User>(
    `UPDATE sessions s SET last_seen_at = now()
     FROM users u
     WHERE s.token_hash = $1 AND s.expires_at > now() AND u.id = s.user_id
     RETURNING u.id, u.email, u.name, u.organization, u.plan, u.is_admin`,
    [sha256(token)],
  );
  return rows[0] ?? null;
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await query(`DELETE FROM sessions WHERE token_hash = $1`, [sha256(token)]);
  store.delete(SESSION_COOKIE);
}

export function appUrl(): string {
  const explicit = process.env.APP_URL;
  if (explicit) return explicit.replace(/\/$/, "");
  const railway = process.env.RAILWAY_PUBLIC_DOMAIN;
  if (railway) return `https://${railway}`;
  return "http://localhost:3000";
}
