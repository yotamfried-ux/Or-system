import { errorResponse, jsonResponse } from "@/server/http";
import { processResendWebhookEvent, verifySvixSignature, type ResendWebhookPayload } from "@/server/resend-webhook";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return errorResponse("email_webhook_unavailable", 503);
  }

  let rawBody = "";
  try {
    rawBody = await request.text();
  } catch {
    return errorResponse("invalid_body", 400);
  }

  const svixId = request.headers.get("svix-id");
  const svixTimestamp = request.headers.get("svix-timestamp");
  const svixSignature = request.headers.get("svix-signature");

  const sig = verifySvixSignature(
    rawBody,
    { id: svixId, timestamp: svixTimestamp, signature: svixSignature },
    secret,
  );
  if (!sig.ok) {
    return errorResponse("invalid_signature", 401);
  }

  let payload: ResendWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as ResendWebhookPayload;
  } catch {
    return errorResponse("invalid_json", 400);
  }

  const result = await processResendWebhookEvent(svixId!, payload);
  return jsonResponse(result, 200);
}
