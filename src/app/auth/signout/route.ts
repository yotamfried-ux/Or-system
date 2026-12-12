import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { revokeSession } from "@/lib/auth/db";
import { SESSION_COOKIE_NAME, verifySessionCookie } from "@/lib/auth/session";

export async function POST(request: NextRequest) {
  const cookieStore = await cookies();
  try {
    const rawCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const verified = verifySessionCookie(rawCookie);
    if (verified) {
      await revokeSession(verified.sessionId);
    }
  } catch {
    // Logout must never throw even if verification or DB revocation fails.
  }

  cookieStore.delete(SESSION_COOKIE_NAME);
  return NextResponse.redirect(new URL("/login", request.url), { status: 303 });
}
