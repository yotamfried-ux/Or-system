"use client";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type BrowserRes<T = any> = { data: T; error: { message: string; code?: string } | null };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
class BrowserQueryBuilder<T = any[]> implements PromiseLike<BrowserRes<T>> {
  private table: string;
  private cols = "*";
  private filters: Array<{ op: string; col: string; val: unknown }> = [];
  private orderSpec?: { col: string; ascending?: boolean };
  private limitVal?: number;
  private wantSingle = false;

  constructor(table: string) { this.table = table; }
  select(cols = "*") { this.cols = cols; return this; }
  eq(col: string, val: unknown) { this.filters.push({ op: "eq", col, val }); return this; }
  in(col: string, val: unknown[]) { this.filters.push({ op: "in", col, val }); return this; }
  order(col: string, opts?: { ascending?: boolean }) { this.orderSpec = { col, ascending: opts?.ascending }; return this; }
  limit(n: number) { this.limitVal = n; return this; }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  single(): BrowserQueryBuilder<any> { this.wantSingle = true; return this as unknown as BrowserQueryBuilder<any>; }

  private async exec(): Promise<BrowserRes> {
    const res = await fetch("/api/cloudsql/query", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "select", table: this.table, cols: this.cols, filters: this.filters, order: this.orderSpec, limit: this.limitVal, single: this.wantSingle }),
    });
    return res.json();
  }

  then<TResult1 = BrowserRes<T>, TResult2 = never>(
    onfulfilled?: ((value: BrowserRes<T>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.exec().then(onfulfilled, onrejected);
  }
}

export function supabaseBrowser() {
  return {
    from(table: string) {
      return new BrowserQueryBuilder(table);
    },
    async rpc(fn: string, args: Record<string, unknown> = {}): Promise<BrowserRes> {
      const res = await fetch("/api/cloudsql/query", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "rpc", fn, args }),
      });
      return res.json();
    },
    auth: {
      async getSession() {
        const res = await fetch("/api/auth/token", { cache: "no-store" });
        if (!res.ok) return { data: { session: null }, error: null };
        const json = (await res.json()) as { access_token?: string | null };
        return { data: { session: json.access_token ? { access_token: json.access_token } : null }, error: null };
      },
      mfa: {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        async listFactors(): Promise<BrowserRes<{ totp: any[] }>> { return { data: { totp: [] }, error: null }; },
        async challengeAndVerify(_args: { factorId: string; code: string }): Promise<BrowserRes> {
          return { data: null, error: { message: "MFA not configured" } };
        },
      },
    },
  };
}
