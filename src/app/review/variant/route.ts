import { NextResponse, type NextRequest } from "next/server";
import { variants, variantsEnabled } from "@/lib/variant";

/** GET /review/variant?v=a&next=/coach — sets the review-only variant cookie. 404 when variants are disabled. */
export function GET(request: NextRequest) {
  if (!variantsEnabled()) return new NextResponse(null, { status: 404 });
  const v = request.nextUrl.searchParams.get("v") ?? "i2";
  const next = request.nextUrl.searchParams.get("next") ?? "/";
  const res = NextResponse.redirect(new URL(next.startsWith("/") && !next.startsWith("//") ? next : "/", request.url));
  if ((variants as readonly string[]).includes(v)) res.cookies.set("or_v", v, { path: "/", sameSite: "lax", httpOnly: true });
  return res;
}
