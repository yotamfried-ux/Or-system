import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

const reviewVariants = ["i2", "a", "b", "c"];
// Synthetic demo accounts created by scripts/review-seed.mjs (same as src/app/review/actions.ts).
const demoAccounts = { coach: "or@review.or.test", trainee: "noa@review.or.test", newbie: "new@review.or.test" } as const;

// SEC05 page CSP with a per-request nonce, plus Supabase cookie-session refresh.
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
  let response = NextResponse.next({ request: { headers: requestHeaders } });
  // Cookies set on the response for this request; re-applied whenever the response object is rebuilt.
  const outCookies: { name: string; value: string; options?: Parameters<typeof response.cookies.set>[2] }[] = [];
  const syncRequestCookies = () => requestHeaders.set("cookie", request.cookies.getAll().map((c) => `${c.name}=${c.value}`).join("; "));

  // Review deployment only (synthetic data): cookie-less links for testing/AI tools that cannot press buttons or keep
  // cookies. ?v=i2|a|b|c picks the design and ?as=coach|trainee|newbie|visitor picks the demo role, within this one request.
  const review = process.env.REVIEW_DEPLOYMENT === "on";
  const qv = request.nextUrl.searchParams.get("v");
  if (review && process.env.REVIEW_VARIANTS === "on" && qv && reviewVariants.includes(qv)) {
    request.cookies.set("or_v", qv);
    outCookies.push({ name: "or_v", value: qv, options: { path: "/", sameSite: "lax", httpOnly: true } });
    syncRequestCookies();
    response = NextResponse.next({ request: { headers: requestHeaders } });
  }
  const as = review ? request.nextUrl.searchParams.get("as") : null;

  if (supabaseUrl && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    const supabase = createServerClient(supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value } of list) request.cookies.set(name, value);
          syncRequestCookies();
          outCookies.push(...list);
          response = NextResponse.next({ request: { headers: requestHeaders } });
          for (const { name, value, options } of outCookies) response.cookies.set(name, value, options);
        },
      },
    });
    const { data } = await supabase.auth.getUser();
    const email = as && as in demoAccounts ? demoAccounts[as as keyof typeof demoAccounts] : null;
    const password = process.env.REVIEW_DEMO_PASSWORD;
    if (as === "visitor" && data.user) await supabase.auth.signOut();
    else if (email && password && data.user?.email !== email) {
      if (data.user) await supabase.auth.signOut();
      await supabase.auth.signInWithPassword({ email, password });
    }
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
