import { z } from "zod";
import { bearerCredential, errorResponse, jsonResponse, providerStatus } from "@/server/http";
import { jobClient, userClient } from "@/server/supabase";

export const dynamic = "force-dynamic";
const lifetime = 60;

export async function GET(request: Request, context: { params: Promise<{ mediaId: string }> }) {
  const token = bearerCredential(request.headers.get("authorization"));
  if (!token) return errorResponse("login_required", 401);
  const id = z.uuid().safeParse((await context.params).mediaId);
  if (!id.success) return errorResponse("invalid_media_id", 400);

  const user = userClient(token);
  if (!user) return errorResponse("service_unavailable", 503);
  const { data: rows, error } = await user.rpc("private_media_download_v1", { p_media_id: id.data });
  if (error) {
    const status = providerStatus(error.code);
    return errorResponse(status === 404 ? "media_unavailable" : status === 401 ? "login_required" : "request_failed", status);
  }
  const object = rows?.[0];
  if (!object) return errorResponse("media_unavailable", 404);

  const signer = jobClient();
  if (!signer) return errorResponse("service_unavailable", 503);
  const { data, error: signingError } = await signer.storage
    .from(object.bucket_id)
    .createSignedUrl(object.object_name, lifetime);
  if (signingError || !data) return errorResponse("media_unavailable", 503);
  return jsonResponse({ url: data.signedUrl, expiresInSeconds: lifetime });
}
