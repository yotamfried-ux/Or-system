import { NextResponse, type NextRequest } from "next/server";
import { variants, variantsEnabled } from "@/lib/variant";

/** GET /review/variant?v=a&next=/coach — sets the review-only variant cookie. 404 when variants are disabled. */
export function GET(request: NextRequest) {
  if (!variantsEnabled()) return new NextResponse(null, { status: 404 });
  const v = request.nextUrl.searchParams.get("v") ?? "i2";
  const next = request.nextUrl.searchParams.get("next") ?? "/";
  // Navigate with a relative client-side refresh: Next turns redirect Locations into absolute URLs using the server's own
  // host, which can differ from the host the browser used (the cookie is then not sent).
  const target = next.startsWith("/") && !next.startsWith("//") ? next.replace(/[<>"']/g, "") : "/";
  const res = new NextResponse(`<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${target}"><title>…</title>`, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  if ((variants as readonly string[]).includes(v)) res.cookies.set("or_v", v, { path: "/", sameSite: "lax", httpOnly: true });
  return res;
}
