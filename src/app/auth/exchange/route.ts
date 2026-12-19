import {requestIdentity,sameOrigin} from "@/server/auth";
import {readTextWithLimit} from "@/lib/security/json-error";
import {checkRateLimit,clientKeyFromHeaders,rateLimitResponse} from "@/lib/security/rate-limit";

const AUTH_EXCHANGE_LIMIT = { limit: 20, windowMs: 60_000 };

export async function POST(request:Request) {
  const rl = checkRateLimit("auth:exchange", clientKeyFromHeaders(request.headers), AUTH_EXCHANGE_LIMIT);
  if (!rl.allowed) return rateLimitResponse(rl);
  if(!sameOrigin(request)||!request.headers.get("content-type")?.startsWith("text/plain"))
    return new Response(null,{status:403});
  const code = await readTextWithLimit(request, 128);
  if (code === null) return new Response(null,{status:403});
  const {auth}=await requestIdentity();
  const {error}=await auth.exchangeCodeForSession(code);
  return new Response(null,{status:error?400:204,headers:{"Cache-Control":"no-store"}});
}
