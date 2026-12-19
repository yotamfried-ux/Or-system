import { z } from "zod";
import { errorResponse, jsonResponse } from "@/server/http";
import { processResendWebhookEvent, verifySvixSignature, type ResendWebhookPayload } from "@/server/resend-webhook";

const ResendWebhookSchema = z.object({
  type: z.string().min(1).max(120).optional(),
  created_at: z.string().max(64).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
}).passthrough();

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
    const parsed = ResendWebhookSchema.safeParse(JSON.parse(rawBody));
    if (!parsed.success) {
      return errorResponse("invalid_payload", 400);
    }
    payload = parsed.data as ResendWebhookPayload;
  } catch {
    return errorResponse("invalid_json", 400);
  }

  const result = await processResendWebhookEvent(svixId!, payload);
  return jsonResponse(result, 200);
}
