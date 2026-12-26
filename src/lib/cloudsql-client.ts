import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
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
  // Statements that do not wait for one another share a round trip to the database.
  pipeline: true,
});

// pg removes a failed idle connection before notifying the pool. Without an
// error listener Node treats a routine backend restart as an uncaught error.
// Never log driver errors or client objects (connection strings, SQL or PII).
function disconnected() {
  console.error(JSON.stringify({severity:"ERROR",event:"postgres_connection_lost"}));
}
pool.on("error", disconnected);

/** Reasons that pass by themselves: another instance of the application still holds the login's connections, or the
 *  database is just starting. Nothing has been sent yet, so asking again is always safe. */
const passing = new Set(["53300", "57P03", "08001", "08004", "08006", "ECONNREFUSED", "ECONNRESET", "ENOENT", "EPIPE"]);
const RETRY_AFTER_MS = [100, 250, 500, 1000, 1500];
/** An instance that was asleep may hold connections that died meanwhile. One that rested this long is tried first. */
const RESTED_MS = 15_000;
const lastUsed = new WeakMap<object, number>();

async function connect(): Promise<PoolClient> {
  for (let attempt = 0; ; attempt++) {
    try {
      const client = await pool.connect();
      const used = lastUsed.get(client);
      if (used === undefined || Date.now() - used < RESTED_MS) return client;
      const ignore = () => {};
      client.on("error", ignore);
      try { await client.query("select 1"); return client; }
      catch { client.release(true); attempt--; }
      finally { client.removeListener("error", ignore); }
    } catch (error) {
      if (attempt >= RETRY_AFTER_MS.length || !passing.has((error as { code?: string }).code ?? "")) throw error;
      await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS[attempt]));
    }
  }
}

type Shared = { client: PoolClient; uid: string | null; role: RequestContext["role"] };
const shared = new AsyncLocalStorage<Shared>();

/**
 * Everything that `fn` reads for the same identity goes over one connection, in one transaction, and questions asked
 * together share a round trip. For screens that only read: one failed read fails them all.
 */
export function readTogether<T>(ctx: RequestContext, fn: () => Promise<T>): Promise<T> {
  return withRequestContext(ctx, (client, role) => shared.run({ client, uid: ctx.uid, role }, fn), { readOnly: true });
}

/**
 * Acquires a pooled Postgres client, opens a transaction, binds per-transaction
 * JWT GUCs via parameterized set_config calls, executes `fn`, and commits or
 * rolls back before releasing the client.
 *
 * `readOnly`: `fn` changes nothing, so the answer does not wait for the end of the transaction.
 */
export async function withRequestContext<T>(
  ctx: RequestContext,
  fn: (client: PoolClient, role: RequestContext["role"]) => Promise<T>,
  { readOnly = false }: { readOnly?: boolean } = {},
): Promise<T> {
  const open = shared.getStore();
  if (open && open.uid === ctx.uid && open.role === ctx.role) return fn(open.client, open.role);
  // Only hard-coded role names reach SET ROLE. GUCs alone do not enforce RLS.
  let begin: string;
  switch (ctx.role) {
    case "anon": begin = "BEGIN; SET LOCAL ROLE anon"; break;
    case "authenticated": begin = "BEGIN; SET LOCAL ROLE authenticated"; break;
    case "service_role": begin = "BEGIN; SET LOCAL ROLE service_role"; break;
    case "or_identity": begin = "BEGIN; SET LOCAL ROLE or_identity"; break;
    default: throw new Error("invalid database role");
  }
  const client = await connect();
  let discard = false;
  // During gaps between queries the checked-out client has no pool listener.
  const onDisconnect = () => {
    discard = true;
    disconnected();
  };
  client.on("error", onDisconnect);
  const release = () => {
    client.removeListener("error", onDisconnect);
    if (discard) {
      client.release(true);
    } else {
      lastUsed.set(client, Date.now());
      client.release();
    }
  };

  // Sent together with the first statement of `fn`. If any part is refused, PostgreSQL has already opened the
  // transaction and refuses everything after it, so `fn` can never run without the role and the identity.
  const ready = Promise.all([
    client.query(begin),
    client.query(
      "select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', $2, true), set_config('request.jwt.claims', $3, true)",
      [ctx.uid ?? "", ctx.role, JSON.stringify(ctx.claims ?? {})],
    ),
  ]);
  let refused: { error: unknown } | null = null;
  ready.catch((error) => { refused = { error }; });

  let held = true;
  try {
    const result = await fn(client, ctx.role);
    await ready;
    const commit = client.query("COMMIT");
    if (readOnly) {
      held = false;
      void commit.catch(() => { discard = true; }).then(release);
      return result;
    }
    await commit;
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      discard = true;
    }
    throw (refused as { error: unknown } | null)?.error ?? err;
  } finally {
    if (held) release();
  }
}
