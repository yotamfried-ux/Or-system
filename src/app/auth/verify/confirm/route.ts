import {requestIdentity,sameOrigin} from "@/server/auth";
import {registrationGate} from "@/server/registration";

export async function POST(request:Request) {
  if(!sameOrigin(request)||!request.headers.get("content-type")?.startsWith("text/plain")||
    Number(request.headers.get("content-length"))>128) return new Response(null,{status:403});
  // A link issued while registration was open stops working if the gate is closed again.
  if(!(await registrationGate()).open) return new Response(null,{status:400,headers:{"Cache-Control":"no-store"}});
  const {registration}=await requestIdentity();
  const ok=await registration.completeRegistration(await request.text());
  return new Response(null,{status:ok?204:400,headers:{"Cache-Control":"no-store"}});
}
