import { NextResponse } from "next/server";
import { reviewTools } from "@/lib/review";

// Bookmarks may navigate to the review picker. Only a server action may switch identity. Absent outside review deployments.
export function GET(request: Request) {
  if (!reviewTools()) return new NextResponse("Not found", { status: 404 });
  return NextResponse.redirect(new URL("/review", request.url));
}
