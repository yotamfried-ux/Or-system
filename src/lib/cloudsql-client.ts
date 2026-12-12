import "server-only";
import { Pool, type PoolClient } from "pg";

export type RequestContext = {
  uid: string | null;
  role: string;
  claims?: Record<string, unknown>;
};

const connectionString =
  process.env.CLOUD_SQL_DATABASE_URL || process.env.DATABASE_URL;

export const pool = new Pool({ connectionString });

/**
 * Acquires a pooled Postgres client, opens a transaction, binds per-transaction
 * JWT GUCs via parameterized set_config calls, executes `fn`, and commits or
 * rolls back before releasing the client.
 */
export async function withRequestContext<T>(
  ctx: RequestContext,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let discard = false;

  try {
    await client.query("BEGIN");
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
