import { z } from "zod";
import { phoneQuery } from "@/lib/phone";
import { getSession } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { jsonResponse } from "@/server/http";

const integer = z.string().regex(/^\d+$/).transform(Number).pipe(z.int().nonnegative().max(2147483647));
const search = z.strictObject({
  mode: z.enum(["list", "count"]).default("list"),
  sort: z.enum(["name", "last_activity", "remaining_sessions", "expiry"]).default("name"),
  offset: integer.default(0),
  limit: integer.pipe(z.number().min(1)).transform(n => Math.min(n, 100)).default(25),
  query: z.string().trim().max(100).refine(v => !v.includes("\0")).transform(phoneQuery).optional(),
  tier: z.enum(["basic", "premium", "personal", "group", "frontal", "online"]).optional(),
  status: z.enum(["active", "frozen", "onboarding", "ended"]).optional(),
  quick: z.enum(["all", "attention", "ending", "inactive"]).optional(),
  plan_code: z.string().trim().min(1).max(100).optional(),
  expiring_within_days: integer.pipe(z.number().max(366)).optional(),
});

const page = z.object({
  total: z.int().nonnegative(),
  offset: z.int().nonnegative(),
  limit: z.int().positive(),
  rows: z.array(z.looseObject({ relationship_id: z.guid() })),
});

export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return jsonResponse({ error: "login_required" }, 401);
  if (!s.caps.owner) return jsonResponse({ error: "owner_required" }, 403);

  const params = new URL(req.url).searchParams;
  const parsed = search.safeParse(Object.fromEntries(params));
  if (!parsed.success || params.size !== new Set(params.keys()).size) {
    return jsonResponse({ error: "invalid_customer_search" }, 400);
  }
  const { mode, sort, offset, limit, ...filters } = parsed.data;
  const failed = () => jsonResponse({ error: "customer_search_failed" }, 500);
  try {
    const db = await requestDb();
    if (mode === "count") {
      const { data, error } = await db.rpc("owner_customers_count_v1", { p_filters: filters });
      if (error || typeof data !== "number" || !Number.isSafeInteger(data) || data < 0) return failed();
      return jsonResponse({ total: data });
    }
    const { data, error } = await db.rpc("owner_customers_v1", {
      p_filters: filters, p_sort: sort, p_offset: offset, p_limit: limit,
    });
    const result = page.safeParse(data);
    if (error || !result.success) return failed();
    const found = result.data;
    if (found.offset !== offset || found.limit !== limit ||
        found.rows.length !== Math.min(limit, Math.max(0, found.total - offset))) return failed();
    return jsonResponse(found);
  } catch {
    return failed();
  }
}
