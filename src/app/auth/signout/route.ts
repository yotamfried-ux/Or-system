import type { NextRequest } from "next/server";
import { requestDb } from "@/lib/db/server";

import { sameOrigin } from "@/server/auth";
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return new Response(null,{status:403});
  const storeDb = await requestDb();
  await storeDb.auth.signOut();
  // Relative Location: request.url carries the server bind host (localhost/0.0.0.0), which the browser would reject under form-action 'self'.
  return new Response(null, { status: 303, headers: { Location: "/login" } });
}
