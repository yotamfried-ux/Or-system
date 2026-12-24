import type { NextRequest } from "next/server";
import { loginPath } from "@/lib/session";
import { requestIdentity, sameOrigin } from "@/server/auth";

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return new Response(null,{status:403});
  const { auth } = await requestIdentity();
  const role = (await auth.getUser()).data.user?.role;
  await auth.signOut();
  // Relative Location: request.url carries the server bind host (localhost/0.0.0.0), which the browser would reject under form-action 'self'.
  return new Response(null, { status: 303, headers: { Location: role ? await loginPath(role) : "/login" } });
}
