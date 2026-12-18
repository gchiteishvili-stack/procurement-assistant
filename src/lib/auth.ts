import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { query } from "./db";

export const SESSION_COOKIE = "pa_session";
const SESSION_TTL_DAYS = 30;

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

const MAX_FAILED_PER_15_MIN = 10;

function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(Buffer.from(sha256(a), "hex"), Buffer.from(sha256(b), "hex"));
}

export type LoginResult = "ok" | "wrong" | "locked" | "not_configured";

/** შესვლა ერთი პაროლით (APP_PASSWORD). წარმატებისას ქმნის სესიას და აყენებს ქუქის. */
export async function loginWithPassword(
  password: string,
  ip: string | null,
  userAgent: string | null,
): Promise<LoginResult> {
  const expected = process.env.APP_PASSWORD;
  if (!expected) return "not_configured";

  const [{ n }] = await query<{ n: number }>(
    `SELECT count(*)::int AS n FROM login_attempts
     WHERE ip IS NOT DISTINCT FROM $1 AND success = false AND created_at > now() - interval '15 minutes'`,
    [ip],
  );
  if (n >= MAX_FAILED_PER_15_MIN) return "locked";

  const ok = safeEqual(password, expected);
  await query(`INSERT INTO login_attempts (ip, success) VALUES ($1, $2)`, [ip, ok]);
  if (!ok) return "wrong";

  const email = (process.env.APP_OWNER_EMAIL ?? "owner@local").trim().toLowerCase();
  const [user] = await query<{ id: string }>(
    `INSERT INTO users (email, is_admin, last_login_at) VALUES ($1, true, now())
     ON CONFLICT (email) DO UPDATE SET last_login_at = now()
     RETURNING id`,
    [email],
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
  return "ok";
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
