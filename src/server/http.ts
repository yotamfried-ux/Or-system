import { createHash, timingSafeEqual } from "node:crypto";

export function bearerCredential(header: string | null): string | null {
  return /^Bearer ([A-Za-z0-9._~-]{1,8192})$/i.exec(header ?? "")?.[1] ?? null;
}

/** Client address for abuse controls (rate limits, throttles). Cloud Run's Google front end appends the address it
 *  observed as the LAST X-Forwarded-For entry; earlier entries are client-supplied and must never key a limit.
 *  X-Real-IP is not set by Google and is ignored. Without a usable hop every request shares one bucket (fail closed).
 *  If an external HTTPS load balancer is placed in front, it appends its own address: revisit before that change. */
export function clientAddress(headers: Headers): string {
  const hops = (headers.get("x-forwarded-for") ?? "").split(",").map((h) => h.trim()).filter(Boolean);
  const last = hops.at(-1);
  return last && last.length <= 64 && /^[0-9a-fA-F.:]+$/.test(last) ? last : "unknown";
}

export function cronAuthorized(header: string | null, secret: string | undefined): boolean {
  const token = bearerCredential(header);
  if (!token || !secret) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(token), digest(secret));
}

export function providerStatus(code: string): number {
  switch (code) {
    case "42501":
    case "PGRST116":
      return 404;
    case "PGRST301":
    case "PGRST303":
      return 401;
    case "23505":
    case "40001":
    case "PT409":
      return 409;
    case "22023":
    case "23514":
    case "22P02":
      return 400;
    case "PT429":
      return 429;
    default:
      return 503;
  }
}

export function jsonResponse(body: object, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
  });
}

export function errorResponse(code: string, status: number): Response {
  return jsonResponse({ error: { code } }, status);
}

// Maps database errors to stable public codes; owner and step-up refusals are
// distinguishable so a client can prompt for MFA, everything else stays opaque.
export function rpcError(error: { code?: string; message?: string }): Response {
  if (error.message === "step_up_required") return errorResponse("step_up_required", 403);
  if (error.message === "owner_required") return errorResponse("owner_required", 403);
  const status = providerStatus(error.code ?? "");
  const safe = /^[a-z][a-z0-9_]{1,63}$/.test(error.message ?? "") && status !== 503 && status !== 404;
  return errorResponse(safe ? (error.message as string) : status === 404 ? "not_found" : status === 401 ? "login_required" : "request_failed", status);
}
