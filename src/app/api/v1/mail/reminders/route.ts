import { sameOrigin } from "@/server/auth";
import { errorResponse, jsonResponse } from "@/server/http";
import { setReminders } from "@/server/reminders";

export const dynamic = "force-dynamic";

/** Turns one person's reminders off, or on again. The signed code comes from the message and allows this choice only.
 *  Mail programs post here by themselves (RFC 8058) with the code in the address, without cookies and without an
 *  origin, and may only turn off. The page /reminders posts the code in the body. Opening the address does nothing. */
export async function POST(request: Request) {
  if (Number(request.headers.get("content-length")) > 512) return errorResponse("invalid_body", 400);
  const code = new URL(request.url).searchParams.get("code");
  if (code) return (await setReminders(code, false)) === null ? errorResponse("invalid_code", 400) : jsonResponse({ reminders: false });
  if (!sameOrigin(request)) return errorResponse("forbidden", 403);
  const body = await request.json().catch(() => null) as { code?: unknown; on?: unknown } | null;
  if (typeof body?.code !== "string" || typeof body.on !== "boolean") return errorResponse("invalid_body", 400);
  const now = await setReminders(body.code, body.on);
  return now === null ? errorResponse("invalid_code", 400) : jsonResponse({ reminders: now });
}
