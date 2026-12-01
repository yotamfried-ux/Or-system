// One-time download. POST keeps the token out of URLs, logs and caches.
import { z } from "zod";
import { exportFilename } from "@/server/exports";
import { bearerCredential, errorResponse, jsonResponse, rpcError } from "@/server/http";
import { XLSX_MIME } from "@/server/xlsx";
import { userClient } from "@/server/supabase";

export const dynamic = "force-dynamic";

const body = z.object({ token: z.string().regex(/^[0-9a-f]{64}$/) }).strict();

export async function POST(request: Request, context: { params: Promise<{ jobId: string }> }) {
  const token = bearerCredential(request.headers.get("authorization"));
  if (!token) return errorResponse("login_required", 401);
  const id = z.uuid().safeParse((await context.params).jobId);
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!id.success || !parsed.success) return errorResponse("export_unavailable", 404);
  const user = userClient(token);
  if (!user) return errorResponse("service_unavailable", 503);
  const { data, error } = await user.rpc("claim_export_v1", { p_job_id: id.data, p_token: parsed.data.token });
  if (error) return rpcError(error);
  if (data?.state !== "downloaded" || !data.file_base64) {
    return jsonResponse({ id: id.data, state: data?.state ?? "unavailable" }, 410);
  }
  const bytes = Buffer.from(data.file_base64, "base64");
  return new Response(bytes, {
    status: 200,
    headers: {
      "content-type": XLSX_MIME,
      "content-disposition": `attachment; filename="${exportFilename(data.kind, data.created_at)}"`,
      "content-length": String(bytes.length),
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "x-export-sha256": data.sha256,
    },
  });
}
