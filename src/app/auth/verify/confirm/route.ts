import {requestIdentity,sameOrigin} from "@/server/auth";
import {readTextWithLimit} from "@/lib/security/json-error";
import {checkRateLimit,clientKeyFromHeaders,rateLimitResponse} from "@/lib/security/rate-limit";
import {registrationGate} from "@/server/registration";

const AUTH_VERIFY_LIMIT = { limit: 20, windowMs: 60_000 };

export async function POST(request:Request) {
  const rl = checkRateLimit("auth:verify:confirm", clientKeyFromHeaders(request.headers), AUTH_VERIFY_LIMIT);
  if (!rl.allowed) return rateLimitResponse(rl);
  if(!sameOrigin(request)||!request.headers.get("content-type")?.startsWith("text/plain"))
    return new Response(null,{status:403});
  const token = await readTextWithLimit(request, 128);
  if (token === null) return new Response(null,{status:403});
  // A link issued while registration was open stops working if the gate is closed again.
  if(!(await registrationGate()).open) return new Response(null,{status:400,headers:{"Cache-Control":"no-store"}});
  const {registration}=await requestIdentity();
  const ok=await registration.completeRegistration(token);
  return new Response(null,{status:ok?204:400,headers:{"Cache-Control":"no-store"}});
}
