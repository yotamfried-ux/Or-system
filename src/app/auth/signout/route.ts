import { NextResponse, type NextRequest } from "next/server";
import { requestDb } from "@/lib/db/server";

import { sameOrigin } from "@/server/auth";
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return new Response(null,{status:403});
  const storeDb = await requestDb();
  await storeDb.auth.signOut();
  return NextResponse.redirect(new URL("/login", request.url), { status: 303 });
}
