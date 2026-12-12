import { NextResponse, type NextRequest } from "next/server";
import { createCloudSqlSupabaseCompat, getCookieSessionUser } from "@/lib/cloudsql-client";

export async function POST(request: NextRequest) {
  const user = await getCookieSessionUser();
  if (!user) return NextResponse.json({ data: null, error: { message: "Unauthorized" } }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as {
    kind?: "rpc" | "select";
    fn?: string;
    args?: Record<string, unknown>;
    table?: string;
    cols?: string;
    filters?: Array<{ op: string; col: string; val: unknown }>;
    order?: { col: string; ascending?: boolean };
    limit?: number;
    single?: boolean;
  };
  const sb = createCloudSqlSupabaseCompat(user, false);
  if (body.kind === "rpc" && body.fn) {
    const res = await sb.rpc(body.fn, body.args ?? {});
    return NextResponse.json(res);
  }
  if (body.kind === "select" && body.table) {
    let q = sb.from(body.table).select(body.cols ?? "*");
    for (const f of body.filters ?? []) {
      if (f.op === "eq") q = q.eq(f.col, f.val);
      else if (f.op === "in" && Array.isArray(f.val)) q = q.in(f.col, f.val);
    }
    if (body.order) q = q.order(body.order.col, { ascending: body.order.ascending });
    if (body.limit) q = q.limit(body.limit);
    if (body.single) q = q.single();
    const res = await q;
    return NextResponse.json(res);
  }
  return NextResponse.json({ data: null, error: { message: "Bad request" } }, { status: 400 });
}
