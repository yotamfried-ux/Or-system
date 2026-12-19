import "server-only";
import { Pool, type PoolClient, type PoolConfig } from "pg";

export type RequestContext = {
  uid: string | null;
  role: "authenticated" | "anon" | "service_role" | "or_identity";
  claims?: Record<string, unknown>;
};

/**
 * Conservative pool defaults sized for Cloud SQL `db-f1-micro`
 * (`max_connections` ~25; reserve 5 for admin/migrations/health = 20 usable):
 * - Staging (`or-review-staging`, `maxScale=3`): `3 * 4 = 12 <= 20` (headroom 8).
 * - Prod (`or-system`, `maxScale=5`): `5 * 4 = 20 <= 20` (headroom 0 above reserve).
 * Override via `PG_POOL_MAX` only when Cloud SQL tier / `max_connections` grows.
 */
export const DEFAULT_PG_POOL_MAX = 4;
export const MAX_PG_POOL_MAX = 20;
export const DEFAULT_PG_IDLE_TIMEOUT_MS = 30_000;
export const DEFAULT_PG_CONNECTION_TIMEOUT_MS = 5_000;
export const DEFAULT_PG_STATEMENT_TIMEOUT_MS = 10_000;

function parseBoundedInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.max(min, Math.min(max, Math.floor(parsed)));
}

export function hasDatabaseConfig(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.CLOUD_SQL_DATABASE_URL?.trim() || env.DATABASE_URL?.trim());
}

export function resolvePoolConfig(env: Record<string, string | undefined> = process.env): PoolConfig {
  return {
    connectionString: env.CLOUD_SQL_DATABASE_URL || env.DATABASE_URL,
    max: parseBoundedInt(env.PG_POOL_MAX, DEFAULT_PG_POOL_MAX, 1, MAX_PG_POOL_MAX),
    idleTimeoutMillis: parseBoundedInt(env.PG_IDLE_TIMEOUT_MS, DEFAULT_PG_IDLE_TIMEOUT_MS, 1_000, 300_000),
    connectionTimeoutMillis: parseBoundedInt(env.PG_CONNECTION_TIMEOUT_MS, DEFAULT_PG_CONNECTION_TIMEOUT_MS, 500, 30_000),
    statement_timeout: parseBoundedInt(env.PG_STATEMENT_TIMEOUT_MS, DEFAULT_PG_STATEMENT_TIMEOUT_MS, 1_000, 60_000),
  };
}

let cachedPool: Pool | null = null;

export function getPool(): Pool {
  if (!hasDatabaseConfig()) {
    throw new Error("database_not_configured");
  }
  if (!cachedPool) {
    cachedPool = new Pool(resolvePoolConfig());
  }
  return cachedPool;
}

export const pool: Pool = new Proxy({} as Pool, {
  get(_target, prop) {
    if (prop === "then") return undefined;
    const active = getPool();
    const value = Reflect.get(active, prop, active);
    return typeof value === "function" ? value.bind(active) : value;
  },
});

/**
 * Acquires a pooled Postgres client, opens a transaction, binds per-transaction
 * JWT GUCs via parameterized set_config calls, executes `fn`, and commits or
 * rolls back before releasing the client.
 */
export async function withRequestContext<T>(
  ctx: RequestContext,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getPool().connect();
  let discard = false;

  try {
    await client.query("BEGIN");
    // Only hard-coded role names reach SET ROLE. GUCs alone do not enforce RLS.
    switch (ctx.role) {
      case "anon": await client.query("SET LOCAL ROLE anon"); break;
      case "authenticated": await client.query("SET LOCAL ROLE authenticated"); break;
      case "service_role": await client.query("SET LOCAL ROLE service_role"); break;
      case "or_identity": await client.query("SET LOCAL ROLE or_identity"); break;
      default: throw new Error("invalid database role");
    }
    await client.query(
      "select set_config('request.jwt.claim.sub', $1, true)",
      [ctx.uid ?? ""],
    );
    await client.query(
      "select set_config('request.jwt.claim.role', $1, true)",
      [ctx.role],
    );
    await client.query(
      "select set_config('request.jwt.claims', $1, true)",
      [JSON.stringify(ctx.claims ?? {})],
    );

    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      discard = true;
    }
    throw err;
  } finally {
    if (discard) {
      client.release(true);
    } else {
      client.release();
    }
  }
}
