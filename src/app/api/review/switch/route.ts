import { NextResponse, type NextRequest } from "next/server";
import { createSession, findUserByEmail } from "@/lib/auth/db";
import {
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signSessionCookie,
} from "@/lib/auth/session";
import { reviewDeployment } from "@/lib/review";

const demo = {
  coach: ["or@review.or.test", "/coach"],
  trainee: ["noa@review.or.test", "/app"],
  newbie: ["new@review.or.test", "/onboarding"],
} as const;

function sanitizeNext(raw: string | null): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return null;
  return raw;
}

/**
 * Switches the active Cloud SQL `or_session` cookie to a synthetic demo account (or clears it for `visitor`).
 * Only enabled on the local stack or a deployment marked REVIEW_DEPLOYMENT=on.
 */
export async function GET(request: NextRequest) {
  if (!(reviewDeployment() || process.env.NODE_ENV !== "production")) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  const as = request.nextUrl.searchParams.get("as");
  const safeNext = sanitizeNext(request.nextUrl.searchParams.get("next"));

  if (as === "visitor") {
    const response = NextResponse.redirect(new URL(safeNext ?? "/", request.url));
    response.cookies.delete(SESSION_COOKIE_NAME);
    return response;
  }

  if (as && as in demo) {
    const [email, defaultPath] = demo[as as keyof typeof demo];
    const response = NextResponse.redirect(new URL(safeNext ?? defaultPath, request.url));
    const user = await findUserByEmail(email);
    if (user) {
      const session = await createSession(user.id);
      response.cookies.set(
        SESSION_COOKIE_NAME,
        signSessionCookie(session.id, session.expiresAt),
        sessionCookieOptions(session.expiresAt),
      );
    }
    return response;
  }

  return NextResponse.redirect(new URL(safeNext ?? "/", request.url));
}
