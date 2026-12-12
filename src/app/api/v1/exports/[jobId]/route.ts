import { z } from "zod";
import { errorResponse, jsonResponse, rpcError } from "@/server/http";
import { userClient } from "@/server/supabase";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ jobId: string }> }) {
  const user = await userClient(request);
  if (!user) return errorResponse("login_required", 401);
  const id = z.uuid().safeParse((await context.params).jobId);
  if (!id.success) return errorResponse("export_unavailable", 404);
  if (!user) return errorResponse("service_unavailable", 503);
  const { data, error } = await user.rpc("export_status_v1", { p_job_id: id.data });
  if (error) return rpcError(error);
  return jsonResponse(data);
}
