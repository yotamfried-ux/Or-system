import "server-only";
import { withRequestContext } from "../cloudsql-client";
import type { QueryResultRow } from "pg";

const pool = {
  query<T extends QueryResultRow>(sql:string, args:unknown[]) {
    return withRequestContext({uid:null, role:"or_identity"}, db=>db.query<T>(sql,args));
  }
};

const DEFAULT_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export type AuthUserRecord = {
  id: string;
  email: string;
  passwordHash: string;
  emailConfirmedAt: Date | null;
  bannedUntil: Date | null;
  deletedAt: Date | null;
};

export type AuthSessionUserRecord = {
  id: string;
  email: string | null;
  bannedUntil: Date | null;
  deletedAt: Date | null;
};

export type AuthSessionRecord = {
  id: string;
  expiresAt: Date;
};

type AuthUserRow = {
  id: string;
  email: string;
  password_hash: string;
  email_confirmed_at: Date | string | null;
  banned_until: Date | string | null;
  deleted_at: Date | string | null;
};

type AuthSessionUserRow = {
  id: string;
  email: string | null;
  banned_until: Date | string | null;
  deleted_at: Date | string | null;
};

function toNullableDate(value: Date | string | null | undefined): Date | null {
  return value ? new Date(value) : null;
}

/**
 * Looks up a user in `auth.users` by email (case-insensitive) using a direct
 * parameterized pool query. Returns `null` when no user exists.
 */
export async function findUserByEmail(
  email: string,
): Promise<AuthUserRecord | null> {
  const result = await pool.query<AuthUserRow>(
    `select id, email, password_hash, email_confirmed_at, banned_until, deleted_at
     from auth.users
     where lower(email) = lower($1)
     limit 1`,
    [email.trim()],
  );

  const row = result.rows[0];
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    emailConfirmedAt: toNullableDate(row.email_confirmed_at),
    bannedUntil: toNullableDate(row.banned_until),
    deletedAt: toNullableDate(row.deleted_at),
  };
}

/**
 * Looks up an active session in `auth.sessions` joined to `auth.users` using a
 * direct parameterized pool query. Returns `null` when no active session exists.
 */
export async function findSessionUser(
  sessionId: string,
): Promise<AuthSessionUserRecord | null> {
  const result = await pool.query<AuthSessionUserRow>(
    `select u.id, u.email, u.banned_until, u.deleted_at
     from auth.sessions s
     join auth.users u on u.id = s.user_id
     where s.id = $1
       and s.not_after > now() and s.aal in ('aal1','aal2') and u.email_confirmed_at is not null
       and s.revoked_at is null
     limit 1`,
    [sessionId],
  );

  const row = result.rows[0];
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    email: row.email ?? null,
    bannedUntil: toNullableDate(row.banned_until),
    deletedAt: toNullableDate(row.deleted_at),
  };
}

/**
 * Inserts a new session row into `auth.sessions` and returns its ID and expiry.
 */
export async function createSession(
  userId: string,
  expiresAt = new Date(Date.now() + DEFAULT_SESSION_TTL_MS),
): Promise<AuthSessionRecord> {
  const result = await pool.query<{ id: string; not_after: Date | string | null }>(
    `insert into auth.sessions (user_id, not_after)
     values ($1, $2)
     returning id, not_after`,
    [userId, expiresAt],
  );

  const row = result.rows[0];
  if (!row) {
    throw new Error("Failed to create session");
  }

  return {
    id: row.id,
    expiresAt: row.not_after ? new Date(row.not_after) : expiresAt,
  };
}

/**
 * Marks a session as revoked in `auth.sessions` if it has not already been revoked.
 */
export async function revokeSession(sessionId: string): Promise<void> {
  await pool.query(
    `update auth.sessions
     set revoked_at = now()
     where id = $1
       and revoked_at is null`,
    [sessionId],
  );
}

/**
 * Reads the user's role from `public.profiles` via a direct parameterized query.
 * Returns `null` when no profile row is found.
 */
export async function getProfileRole(userId: string, sessionId: string): Promise<string | null> {
  const result = await withRequestContext({uid:userId,role:"authenticated",claims:{sub:userId,session_id:sessionId}}, db=>db.query<{ role: string }>(
    `select role
     from public.profiles
     where id = $1
     limit 1`,
    [userId],
  ));

  return result.rows[0]?.role ?? null;
}
