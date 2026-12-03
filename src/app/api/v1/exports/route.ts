// B13–B15: owner-only private export. Authorization, scope validation, step-up,
// rate/concurrency limits and audit are enforced in the database; generation is
// server-side and the file is stored only until its one-time download.
import { z } from "zod";
import { generateExport } from "@/server/exports";
import { bearerCredential, errorResponse, jsonResponse, rpcError } from "@/server/http";
import { jobClient, userClient } from "@/server/supabase";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const body = z.object({
  id: z.uuid(),
  kind: z.enum(["customers", "financial"]),
  filters: z.record(z.string().max(40), z.union([z.string().max(100), z.number().int()])).default({}),
  columns: z.array(z.string().regex(/^[a-z_]{1,40}$/)).min(1).max(20),
}).strict();

export async function POST(request: Request) {
  const token = bearerCredential(request.headers.get("authorization"));
  if (!token) return errorResponse("login_required", 401);
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse("invalid_export_scope", 400);
  const user = userClient(token);
  const service = jobClient();
  if (!user || !service) return errorResponse("service_unavailable", 503);

  const requested = await user.rpc("request_export_v1", {
    p_job_id: parsed.data.id, p_kind: parsed.data.kind, p_filters: parsed.data.filters, p_columns: parsed.data.columns,
  });
  if (requested.error) return rpcError(requested.error);
  if (requested.data?.state !== "generating") return jsonResponse({ id: parsed.data.id, state: requested.data?.state });

  const generated = await generateExport((fn, args) => service.rpc(fn, args), parsed.data.id);
  if (!generated.ok) return errorResponse(generated.code, generated.status);
  return jsonResponse({
    id: parsed.data.id, state: "ready", rowCount: generated.rowCount,
    downloadToken: generated.downloadToken, expiresAt: generated.expiresAt,
  }, 201);
}
