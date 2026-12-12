import {privateUrl} from "@/server/gcs";
import { z } from "zod";
import { errorResponse, jsonResponse, providerStatus } from "@/server/http";
import { userClient } from "@/server/supabase";

export const dynamic = "force-dynamic";
const lifetime = 60;

export async function GET(request: Request, context: { params: Promise<{ mediaId: string }> }) {
  const user = await userClient(request);
  if (!user) return errorResponse("login_required", 401);
  const id = z.uuid().safeParse((await context.params).mediaId);
  if (!id.success) return errorResponse("invalid_media_id", 400);

  if (!user) return errorResponse("service_unavailable", 503);
  const { data: rows, error } = await user.rpc("private_media_download_v1", { p_media_id: id.data });
  if (error) {
    const status = providerStatus(error.code);
    return errorResponse(status === 404 ? "media_unavailable" : status === 401 ? "login_required" : "request_failed", status);
  }
  const object = rows?.[0];
  if (!object) return errorResponse("media_unavailable", 404);

  const url=await privateUrl(object.bucket_id,object.object_name).catch(()=>null);
  if(!url) return errorResponse("media_unavailable",503);
  return jsonResponse({url,expiresInSeconds:lifetime});
}
