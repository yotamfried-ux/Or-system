import { NextResponse, type NextRequest } from "next/server";

// SEC05 page CSP with a per-request nonce.
// API routes keep the stricter API policy from next.config.ts.
export async function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const dev = process.env.NODE_ENV !== "production";
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${supabaseUrl}`,
    "font-src 'self'",
    `connect-src 'self' ${supabaseUrl}${dev ? " ws:" : ""}`,
    "media-src 'self' blob:",
    "frame-src https://www.youtube-nocookie.com https://player.vimeo.com",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "base-uri 'none'",
    "object-src 'none'",
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("content-security-policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });

  // Review deployment only (synthetic data): cookie-less links for testing/AI tools that cannot press buttons or keep
  // cookies. ?as=coach|trainee|newbie|visitor delegates the demo switch to the Node.js Cloud SQL route handler.
  const review = process.env.REVIEW_DEPLOYMENT === "on";
  const as = review ? request.nextUrl.searchParams.get("as") : null;
  if (as === "coach" || as === "trainee" || as === "newbie" || as === "visitor") {
    const nextUrl = request.nextUrl.clone();
    nextUrl.searchParams.delete("as");
    const nextPath = `${nextUrl.pathname}${nextUrl.search}`;
    return NextResponse.redirect(
      new URL(`/api/review/switch?as=${as}&next=${encodeURIComponent(nextPath)}`, request.url),
    );
  }

  // Nothing is marked noindex on the review deployment (open to AI/testing tools); elsewhere nothing is indexed unless
  // the published landing page explicitly enables it.
  if (process.env.LANDING_INDEXING !== "on" && !review) response.headers.set("x-robots-tag", "noindex, nofollow");

  response.headers.set("content-security-policy", csp);
  return response;
}

export const config = {
  matcher: ["/((?!api/|_next/static|_next/image|fonts/|favicon.ico|icon.svg|robots.txt|sitemap.xml).*)"],
};
