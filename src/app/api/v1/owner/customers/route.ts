import { getSession } from "@/lib/session";
import { requestDb } from "@/lib/db/server";

export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "login_required" }, { status: 401 });
  if (!s.caps.owner) return Response.json({ error: "owner_required" }, { status: 403 });

  const url = new URL(req.url);
  const mode = url.searchParams.get("mode") ?? "list";
  const query = (url.searchParams.get("query") ?? "").trim();
  const tier = (url.searchParams.get("tier") ?? "").trim();
  const status = (url.searchParams.get("status") ?? "").trim();
  const exp = Number(url.searchParams.get("expiring_within_days") ?? 0);

  const filters: Record<string, string | number> = {};
  if (query) filters.query = query;
  if (tier) filters.tier = tier;
  if (status) filters.status = status;
  if (Number.isFinite(exp) && exp > 0) filters.expiring_within_days = Math.floor(exp);

  const db = await requestDb();

  if (mode === "count") {
    const { data, error } = await db.rpc("owner_customers_count_v1", { p_filters: filters });
    if (error) return Response.json({ error: error.message }, { status: 400 });
    return Response.json({ total: Number(data ?? 0) }, { headers: { "Cache-Control": "no-store" } });
  }

  const offsetRaw = Number(url.searchParams.get("offset") ?? 0);
  const limitRaw = Number(url.searchParams.get("limit") ?? 25);
  const offset = Number.isFinite(offsetRaw) && offsetRaw >= 0 ? Math.floor(offsetRaw) : 0;
  const limit = Number.isFinite(limitRaw) && limitRaw >= 1 ? Math.min(Math.floor(limitRaw), 100) : 25;

  const { data, error } = await db.rpc("owner_customers_v1", {
    p_filters: filters,
    p_sort: "name",
    p_offset: offset,
    p_limit: limit,
  });
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return Response.json(data ?? { total: 0, offset, limit, rows: [] }, { headers: { "Cache-Control": "no-store" } });
}
