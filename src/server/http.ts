import { createHash, timingSafeEqual } from "node:crypto";

export function bearerCredential(header: string | null): string | null {
  return /^Bearer ([A-Za-z0-9._~-]{1,8192})$/i.exec(header ?? "")?.[1] ?? null;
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
