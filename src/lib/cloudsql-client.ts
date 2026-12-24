import "server-only";
import { Pool, type PoolClient } from "pg";

export type RequestContext = {
  uid: string | null;
  role: "authenticated" | "anon" | "service_role" | "or_identity";
  claims?: Record<string, unknown>;
};

const connectionString =
  process.env.CLOUD_SQL_DATABASE_URL || process.env.DATABASE_URL;

export const pool = new Pool({
  connectionString,
  max: Number(process.env.PG_POOL_MAX ?? 15),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

// pg removes a failed idle connection before notifying the pool. Without an
// error listener Node treats a routine backend restart as an uncaught error.
// Never log driver errors or client objects (connection strings, SQL or PII).
function disconnected() {
  console.error(JSON.stringify({severity:"ERROR",event:"postgres_connection_lost"}));
}
pool.on("error", disconnected);

/**
 * Acquires a pooled Postgres client, opens a transaction, binds per-transaction
 * JWT GUCs via parameterized set_config calls, executes `fn`, and commits or
 * rolls back before releasing the client.
 */
export async function withRequestContext<T>(
  ctx: RequestContext,
  fn: (client: PoolClient, role: RequestContext["role"]) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let discard = false;
  // During gaps between queries the checked-out client has no pool listener.
  const onDisconnect = () => {
    discard = true;
    disconnected();
  };
  client.on("error", onDisconnect);

  try {
    // Only hard-coded role names reach SET ROLE. GUCs alone do not enforce RLS.
    // Two round trips instead of five: every screen opens several of these.
    switch (ctx.role) {
      case "anon": await client.query("BEGIN; SET LOCAL ROLE anon"); break;
      case "authenticated": await client.query("BEGIN; SET LOCAL ROLE authenticated"); break;
      case "service_role": await client.query("BEGIN; SET LOCAL ROLE service_role"); break;
      case "or_identity": await client.query("BEGIN; SET LOCAL ROLE or_identity"); break;
      default: throw new Error("invalid database role");
    }
    await client.query(
      "select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', $2, true), set_config('request.jwt.claims', $3, true)",
      [ctx.uid ?? "", ctx.role, JSON.stringify(ctx.claims ?? {})],
    );

    const result = await fn(client, ctx.role);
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
    client.removeListener("error", onDisconnect);
    if (discard) {
      client.release(true);
    } else {
      client.release();
    }
  }
}
