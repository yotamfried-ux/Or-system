import {requestIdentity,sameOrigin} from "@/server/auth";
import {readTextWithLimit} from "@/lib/security/json-error";
import {checkRateLimit,clientKeyFromHeaders,rateLimitResponse} from "@/lib/security/rate-limit";

const AUTH_CONFIRM_LIMIT = { limit: 20, windowMs: 60_000 };

export async function POST(request:Request) {
  const rl = checkRateLimit("auth:email:confirm", clientKeyFromHeaders(request.headers), AUTH_CONFIRM_LIMIT);
  if (!rl.allowed) return rateLimitResponse(rl);
  if(!sameOrigin(request)||!request.headers.get("content-type")?.startsWith("text/plain"))
    return new Response(null,{status:403});
  const token = await readTextWithLimit(request, 128);
  if (token === null) return new Response(null,{status:403});
  const {account}=await requestIdentity();
  const ok=await account.applyEmailChange(token);
  return new Response(null,{status:ok?204:400,headers:{"Cache-Control":"no-store"}});
}
