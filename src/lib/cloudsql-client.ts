import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { Pool } from "pg";

let _pool: Pool | null = null;
let _shimPromise: Promise<void> | null = null;

export function getOrPool(): Pool {
  if (!_pool) {
    const connStr = process.env.DATABASE_URL || process.env.CLOUD_SQL_DATABASE_URL || "";
    _pool = new Pool({ connectionString: connStr, max: 5 });
  }
  return _pool;
}

async function ensureAuthShim(): Promise<void> {
  if (!_shimPromise) {
    _shimPromise = (async () => {
      const sql = `
        CREATE SCHEMA IF NOT EXISTS auth;
        CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
          SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
        $$;
        CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
          SELECT COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), 'anon');
        $$;
        CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
          SELECT jsonb_build_object(
            'sub', NULLIF(current_setting('request.jwt.claim.sub', true), ''),
            'role', COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), 'anon')
          );
        $$;
      `;
      await getOrPool().query(sql).catch(() => {});
    })();
  }
  return _shimPromise;
}

const COOKIE_NAME = "or_session";

function sessionSecret(): string {
  return process.env.LEAD_HASH_SECRET || process.env.SUPABASE_SECRET_KEY || "dev-only-session-secret";
}

export function signSessionToken(userId: string, email: string): string {
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7; // 7 days
  const payload = Buffer.from(JSON.stringify({ sub: userId, email, exp })).toString("base64url");
  const sig = createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): { id: string; email: string } | null {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".", 2);
  const expected = createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { sub?: string; email?: string; exp?: number };
    if (!parsed.sub || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return { id: parsed.sub, email: parsed.email ?? "" };
  } catch {
    return null;
  }
}

function ident(name: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
    throw new Error(`Invalid SQL identifier: ${name}`);
  }
  return `"${name}"`;
}

type QueryResult<T = any> = { data: T; error: { message: string; code: string } | null; count?: number | null };
type Filter = { op: string; col: string; val: unknown };

async function runWithUser<T>(userId: string | null, fn: (query: (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>) => Promise<T>): Promise<T> {
  await ensureAuthShim();
  const pool = getOrPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (userId) {
      await client.query("SELECT set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true)", [userId]);
    } else {
      await client.query("SELECT set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', 'anon', true)");
    }
    const res = await fn((sql, params) => client.query(sql, params));
    await client.query("COMMIT");
    return res;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

class OrPgQueryBuilder<T = any[]> implements PromiseLike<QueryResult<T>> {
  private table: string;
  private userId: string | null;
  private mode: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private selectCols = "*";
  private selectOpts?: { count?: string; head?: boolean };
  private payload: unknown = null;
  private onConflictCol?: string;
  private filters: Filter[] = [];
  private orderBy: string[] = [];
  private limitVal?: number;
  private offsetVal?: number;
  private wantSingle = false;
  private wantMaybeSingle = false;
  private wantReturning = false;

  constructor(table: string, userId: string | null) {
    this.table = table;
    this.userId = userId;
  }

  select(cols = "*", opts?: { count?: string; head?: boolean }) {
    if (this.mode === "insert" || this.mode === "update" || this.mode === "upsert") {
      this.wantReturning = true;
      this.selectCols = cols;
    } else {
      this.mode = "select";
      this.selectCols = cols;
      this.selectOpts = opts;
    }
    return this;
  }
  insert(rows: unknown) { this.mode = "insert"; this.payload = rows; return this; }
  update(vals: Record<string, unknown>) { this.mode = "update"; this.payload = vals; return this; }
  upsert(rows: unknown, opts?: { onConflict?: string }) { this.mode = "upsert"; this.payload = rows; this.onConflictCol = opts?.onConflict; return this; }
  delete() { this.mode = "delete"; return this; }

  eq(col: string, val: unknown) { this.filters.push({ op: "=", col, val }); return this; }
  neq(col: string, val: unknown) { this.filters.push({ op: "<>", col, val }); return this; }
  gt(col: string, val: unknown) { this.filters.push({ op: ">", col, val }); return this; }
  gte(col: string, val: unknown) { this.filters.push({ op: ">=", col, val }); return this; }
  lt(col: string, val: unknown) { this.filters.push({ op: "<", col, val }); return this; }
  lte(col: string, val: unknown) { this.filters.push({ op: "<=", col, val }); return this; }
  in(col: string, vals: unknown[]) { this.filters.push({ op: "IN", col, val: vals }); return this; }
  is(col: string, val: unknown) { this.filters.push({ op: "IS", col, val }); return this; }
  not(col: string, op: string, val: unknown) { this.filters.push({ op: `NOT_${op.toUpperCase()}`, col, val }); return this; }
  filter(col: string, op: string, val: unknown) { this.filters.push({ op: op.toUpperCase(), col, val }); return this; }
  or(expr: string) { this.filters.push({ op: "OR_RAW", col: expr, val: null }); return this; }
  order(col: string, opts?: { ascending?: boolean }) { this.orderBy.push(`${ident(col)} ${opts?.ascending === false ? "DESC" : "ASC"}`); return this; }
  limit(n: number) { this.limitVal = n; return this; }
  range(from: number, to: number) { this.offsetVal = from; this.limitVal = Math.max(1, to - from + 1); return this; }
  single(): OrPgQueryBuilder<any> { this.wantSingle = true; return this as unknown as OrPgQueryBuilder<any>; }
  maybeSingle(): OrPgQueryBuilder<any> { this.wantMaybeSingle = true; return this as unknown as OrPgQueryBuilder<any>; }
  returns<U>(): OrPgQueryBuilder<U> { return this as unknown as OrPgQueryBuilder<U>; }

  private buildWhere(params: unknown[]): string {
    if (!this.filters.length) return "";
    const clauses: string[] = [];
    for (const f of this.filters) {
      if (f.op === "IS") clauses.push(`${ident(f.col)} IS ${f.val === null ? "NULL" : "NOT NULL"}`);
      else if (f.op === "NOT_IS") clauses.push(`${ident(f.col)} IS NOT ${f.val === null ? "NULL" : "FALSE"}`);
      else if (f.op === "IN") {
        const arr = Array.isArray(f.val) ? f.val : [];
        if (!arr.length) { clauses.push("FALSE"); continue; }
        params.push(arr);
        clauses.push(`${ident(f.col)} = ANY($${params.length})`);
      } else if (f.op === "OR_RAW") {
        clauses.push("TRUE");
      } else {
        params.push(f.val);
        clauses.push(`${ident(f.col)} ${f.op === "EQ" ? "=" : f.op} $${params.length}`);
      }
    }
    return ` WHERE ${clauses.join(" AND ")}`;
  }

  private colsSql(): string {
    if (!this.selectCols || this.selectCols.trim() === "*") return "*";
    return this.selectCols
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s && !s.includes("("))
      .map(ident)
      .join(", ") || "*";
  }

  private async exec(): Promise<QueryResult<any>> {
    try {
      const params: unknown[] = [];
      const tbl = ident(this.table);
      let sql = "";
      if (this.mode === "select") {
        const cols = this.selectOpts?.head ? "count(*)::int AS __cnt" : this.colsSql();
        sql = `SELECT ${cols} FROM ${tbl}${this.buildWhere(params)}`;
        if (this.orderBy.length) sql += ` ORDER BY ${this.orderBy.join(", ")}`;
        if (this.limitVal !== undefined) sql += ` LIMIT ${Number(this.limitVal)}`;
        if (this.offsetVal !== undefined) sql += ` OFFSET ${Number(this.offsetVal)}`;
      } else if (this.mode === "insert" || this.mode === "upsert") {
        const rows = Array.isArray(this.payload) ? this.payload : [this.payload];
        const keys = Object.keys(rows[0] as Record<string, unknown>);
        const colsSql = keys.map(ident).join(", ");
        const valuesGroups = rows.map((row) => {
          const r = row as Record<string, unknown>;
          return `(${keys.map((k) => { params.push(r[k] ?? null); return `$${params.length}`; }).join(", ")})`;
        });
        sql = `INSERT INTO ${tbl} (${colsSql}) VALUES ${valuesGroups.join(", ")}`;
        if (this.mode === "upsert" && this.onConflictCol) {
          const cc = this.onConflictCol.split(",").map((c) => ident(c.trim())).join(", ");
          sql += ` ON CONFLICT (${cc}) DO UPDATE SET ${keys.map((k) => `${ident(k)} = EXCLUDED.${ident(k)}`).join(", ")}`;
        }
        if (this.wantReturning || this.wantSingle || this.wantMaybeSingle) sql += ` RETURNING ${this.colsSql()}`;
      } else if (this.mode === "update") {
        const vals = this.payload as Record<string, unknown>;
        const keys = Object.keys(vals);
        const sets = keys.map((k) => { params.push(vals[k] ?? null); return `${ident(k)} = $${params.length}`; });
        sql = `UPDATE ${tbl} SET ${sets.join(", ")}${this.buildWhere(params)}`;
        if (this.wantReturning || this.wantSingle || this.wantMaybeSingle) sql += ` RETURNING ${this.colsSql()}`;
      } else if (this.mode === "delete") {
        sql = `DELETE FROM ${tbl}${this.buildWhere(params)}`;
        if (this.wantReturning) sql += ` RETURNING ${this.colsSql()}`;
      }

      const res = await runWithUser(this.userId, (q) => q(sql, params));
      if (this.selectOpts?.head) return { data: null, count: Number(res.rows[0]?.__cnt ?? 0), error: null };
      if (this.wantSingle) {
        if (!res.rows.length) return { data: null, error: { message: "Row not found", code: "PGRST116" } };
        return { data: res.rows[0], error: null };
      }
      if (this.wantMaybeSingle) return { data: res.rows[0] ?? null, error: null };
      return { data: res.rows, count: res.rowCount, error: null };
    } catch (err) {
      return { data: null, error: { message: err instanceof Error ? err.message : String(err), code: "PGRST000" } };
    }
  }

  then<TResult1 = QueryResult<T>, TResult2 = never>(
    onfulfilled?: ((value: QueryResult<T>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.exec().then(onfulfilled, onrejected);
  }
}

export function createCloudSqlSupabaseCompat(user: { id: string; email: string } | null, allowCookieSet = true) {
  const userId = user?.id ?? null;
  return {
    from(table: string) {
      return new OrPgQueryBuilder(table, userId);
    },
    async rpc(fn: string, args: Record<string, unknown> = {}): Promise<QueryResult<any>> {
      try {
        const entries = Object.entries(args);
        const params = entries.map(([, v]) => v);
        const argSql = entries.map(([k], i) => `${ident(k)} => $${i + 1}`).join(", ");
        const sql = `SELECT * FROM public.${ident(fn)}(${argSql})`;
        const res = await runWithUser(userId, (q) => q(sql, params));
        const first = res.rows[0];
        if (res.rows.length === 1 && first && Object.keys(first).length === 1 && fn in first) {
          return { data: first[fn], error: null };
        }
        return { data: res.rows.length === 1 ? first : res.rows, error: null };
      } catch (err) {
        console.error("[cloudsql rpc error]", fn, err instanceof Error ? err.message : err);
        return { data: null, error: { message: err instanceof Error ? err.message : String(err), code: "PGRST000" } };
      }
    },
    auth: {
      async getUser() {
        return { data: { user: user ? { id: user.id, email: user.email } : null }, error: null };
      },
      async getSession() {
        const token = user ? signSessionToken(user.id, user.email) : null;
        return { data: { session: token && user ? { access_token: token, user: { id: user.id, email: user.email } } : null }, error: null };
      },
      async signInWithPassword({ email, password }: { email: string; password: string }) {
        const res = await getOrPool().query("SELECT id, email, encrypted_password FROM public.app_auth_users WHERE email = $1 LIMIT 1", [email.trim().toLowerCase()]);
        const row = res.rows[0];
        if (!row || !row.encrypted_password || !(await bcrypt.compare(password, row.encrypted_password))) {
          return { data: { user: null, session: null }, error: { message: "Invalid credentials" } };
        }
        const token = signSessionToken(row.id, row.email);
        if (allowCookieSet) {
          const store = await cookies();
          store.set(COOKIE_NAME, token, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 7, secure: process.env.NODE_ENV === "production" });
        }
        return { data: { user: { id: row.id, email: row.email }, session: { access_token: token } }, error: null };
      },
      async signOut() {
        if (allowCookieSet) {
          const store = await cookies();
          store.delete(COOKIE_NAME);
        }
        return { error: null };
      },
      async updateUser({ password }: { password?: string }) {
        if (!userId || !password) return { data: { user: null }, error: { message: "Unauthorized" } };
        const hash = await bcrypt.hash(password, 10);
        await getOrPool().query("UPDATE public.app_auth_users SET encrypted_password = $1 WHERE id = $2", [hash, userId]);
        return { data: { user: { id: userId, email: user?.email } }, error: null };
      },
      async exchangeCodeForSession(_code: string) {
        return { data: { session: null }, error: { message: "Not supported" } };
      },
      async resetPasswordForEmail(_email: string, _opts?: unknown) {
        return { data: {}, error: null };
      },
    },
    storage: {
      from(_bucket: string) {
        return {
          async createSignedUrl(path: string, _exp: number): Promise<QueryResult<{ signedUrl: string }>> { return { data: { signedUrl: path }, error: null }; },
          async createSignedUploadUrl(path: string): Promise<QueryResult<{ signedUrl: string; token: string }>> { return { data: { signedUrl: path, token: "" }, error: null }; },
          async remove(_paths: string[]): Promise<QueryResult<any[]>> { return { data: [], error: null }; },
          async download(_path: string): Promise<QueryResult<Blob>> { return { data: null as unknown as Blob, error: { message: "Not stored in GCS yet", code: "404" } }; },
        };
      },
    },
  };
}

export async function getCookieSessionUser() {
  const store = await cookies();
  return verifySessionToken(store.get(COOKIE_NAME)?.value);
}
