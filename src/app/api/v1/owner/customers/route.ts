import { z } from "zod";
import { getSession } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { jsonError } from "@/lib/security/json-error";

const CustomerQuerySchema = z.object({
  mode: z.enum(["list", "count"]).optional(),
  query: z.string().trim().max(120).optional(),
  tier: z.string().trim().max(64).optional(),
  status: z.string().trim().max(64).optional(),
  expiring_within_days: z.coerce.number().int().min(0).max(365).optional(),
  offset: z.coerce.number().int().min(0).max(100_000).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
}).strict();

export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return jsonError("login_required", 401);
  if (!s.caps.owner) return jsonError("owner_required", 403);

  const url = new URL(req.url);
  const rawParams = Object.fromEntries(url.searchParams.entries());
  const parsed = CustomerQuerySchema.safeParse(rawParams);
  if (!parsed.success) return jsonError("invalid_query", 400);

  const { mode = "list", query = "", tier = "", status = "", expiring_within_days = 0, offset = 0, limit = 25 } = parsed.data;

  const filters: Record<string, string | number> = {};
  if (query) filters.query = query;
  if (tier) filters.tier = tier;
  if (status) filters.status = status;
  if (expiring_within_days > 0) filters.expiring_within_days = expiring_within_days;

  const db = await requestDb();

  if (mode === "count") {
    const { data, error } = await db.rpc("owner_customers_count_v1", { p_filters: filters });
    if (error) return jsonError("customers_query_failed", 400);
    return Response.json({ total: Number(data ?? 0) }, { headers: { "Cache-Control": "no-store" } });
  }

  const { data, error } = await db.rpc("owner_customers_v1", {
    p_filters: filters,
    p_sort: "name",
    p_offset: offset,
    p_limit: limit,
  });
  if (error) return jsonError("customers_query_failed", 400);
  return Response.json(data ?? { total: 0, offset, limit, rows: [] }, { headers: { "Cache-Control": "no-store" } });
}
