import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

import { sameOrigin } from "@/server/auth";
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return new Response(null,{status:403});
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL("/login", request.url), { status: 303 });
}
