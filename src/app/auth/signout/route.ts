import type { NextRequest } from "next/server";
import { requestDb } from "@/lib/db/server";
import { checkRateLimit, clientKeyFromHeaders, rateLimitResponse } from "@/lib/security/rate-limit";

import { sameOrigin } from "@/server/auth";

const SIGNOUT_LIMIT = { limit: 30, windowMs: 60_000 };

export async function POST(request: NextRequest) {
  const rl = checkRateLimit("auth:signout", clientKeyFromHeaders(request.headers), SIGNOUT_LIMIT);
  if (!rl.allowed) return rateLimitResponse(rl);
  if (!sameOrigin(request)) return new Response(null,{status:403});
  const storeDb = await requestDb();
  await storeDb.auth.signOut();
  // Relative Location: request.url carries the server bind host (localhost/0.0.0.0), which the browser would reject under form-action 'self'.
  return new Response(null, { status: 303, headers: { Location: "/login" } });
}
