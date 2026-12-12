import { NextResponse } from "next/server";
import { getCookieSessionUser, signSessionToken } from "@/lib/cloudsql-client";

export async function GET() {
  const user = await getCookieSessionUser();
  if (!user) return NextResponse.json({ access_token: null }, { status: 401 });
  return NextResponse.json({ access_token: signSessionToken(user.id, user.email) });
}
