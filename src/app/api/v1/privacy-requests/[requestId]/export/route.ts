// E04/L06: the requester generates their approved access/export file; download
// uses the shared one-time route POST /api/v1/exports/:id/download.
import { z } from "zod";
import { generateExport } from "@/server/exports";
import { bearerCredential, errorResponse, jsonResponse, rpcError } from "@/server/http";
import { jobClient, userClient } from "@/server/supabase";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const body = z.object({ id: z.uuid() }).strict();

export async function POST(request: Request, context: { params: Promise<{ requestId: string }> }) {
  const token = bearerCredential(request.headers.get("authorization"));
  if (!token) return errorResponse("login_required", 401);
  const requestId = z.uuid().safeParse((await context.params).requestId);
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!requestId.success || !parsed.success) return errorResponse("privacy_request_unavailable", 404);
  const user = userClient(token);
  const service = jobClient();
  if (!user || !service) return errorResponse("service_unavailable", 503);
  const requested = await user.rpc("request_subject_export_v1", { p_job_id: parsed.data.id, p_request_id: requestId.data });
  if (requested.error) return rpcError(requested.error);
  if (requested.data?.state !== "generating") return jsonResponse({ id: parsed.data.id, state: requested.data?.state });
  const generated = await generateExport((fn, args) => service.rpc(fn, args), parsed.data.id);
  if (!generated.ok) return errorResponse(generated.code, generated.status);
  return jsonResponse({ id: parsed.data.id, state: "ready", rowCount: generated.rowCount,
    downloadToken: generated.downloadToken, expiresAt: generated.expiresAt }, 201);
}
