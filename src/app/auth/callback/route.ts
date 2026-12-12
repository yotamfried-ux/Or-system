import { NextResponse, type NextRequest } from "next/server";
import { requestDb } from "@/lib/db/server";

// A recovery token cannot establish a normal login.
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  if (code) {
    const storeDb = await requestDb();
    const { error } = await storeDb.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL("/reset/update", request.url));
  }
  return NextResponse.redirect(new URL("/login?link=expired", request.url));
}
