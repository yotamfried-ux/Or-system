import { NextResponse } from "next/server";

// Bookmarks may navigate to the review picker. Only a server action may switch identity.
export function GET(request: Request) {
  return NextResponse.redirect(new URL("/review", request.url));
}
