import { NextResponse, type NextRequest } from "next/server";
import { bareDomainTarget } from "@/server/app-origin";
import { areaOf } from "@/lib/auth/next";
export async function proxy(request: NextRequest) {
  // PostgreSQL text cannot hold a zero byte: a crafted URL is a bad request, not a server error.
  if (/%00/.test(request.nextUrl.pathname + request.nextUrl.search)) return new NextResponse(null, { status: 400 });
  const moved = bareDomainTarget(request.headers.get("host"), request.nextUrl.pathname + request.nextUrl.search);
  if (moved) return NextResponse.redirect(moved, 307);
  const nonce = btoa(crypto.randomUUID());
  const dev = process.env.NODE_ENV !== "production";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: https://storage.googleapis.com`,
    "font-src 'self'",
    "worker-src 'self'",
    `connect-src 'self'${dev ? " ws:" : ""}`,
    "media-src 'self' blob: https://storage.googleapis.com",
    "frame-src https://www.youtube-nocookie.com https://player.vimeo.com",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "base-uri 'none'",
    "object-src 'none'",
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("content-security-policy", csp);
  // Which of the visitor's accounts this page is for (src/server/auth.ts): a coach and a trainee may both be signed in.
  const asked = request.nextUrl.searchParams.get("area");
  const area = areaOf(request.nextUrl.pathname) ?? (asked === "coach" || asked === "trainee" ? asked : null);
  if (area) requestHeaders.set("x-or-area", area);
  else requestHeaders.delete("x-or-area");
  // The page itself, so that a sign-in on the way can lead back to it (src/lib/session.ts).
  requestHeaders.set("x-or-page", request.nextUrl.pathname + request.nextUrl.search);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  const review = process.env.REVIEW_DEPLOYMENT === "on";
  if (review || process.env.LANDING_INDEXING !== "on") response.headers.set("x-robots-tag","noindex, nofollow");

  response.headers.set("content-security-policy", csp);
  return response;
}

export const config = {
  matcher: ["/((?!api/|_next/static|_next/image|fonts/|exercises/|or/|favicon.ico|icon.svg|robots.txt|sitemap.xml).*)"],
};
