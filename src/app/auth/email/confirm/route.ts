import {requestIdentity,sameOrigin} from "@/server/auth";

export async function POST(request:Request) {
  if(!sameOrigin(request)||!request.headers.get("content-type")?.startsWith("text/plain")||
    Number(request.headers.get("content-length"))>128) return new Response(null,{status:403});
  const {account}=await requestIdentity();
  const result=await account.applyEmailChange(await request.text());
  if(!result) return new Response(null,{status:400,headers:{"Cache-Control":"no-store"}});
  return Response.json(result,{headers:{"Cache-Control":"no-store"}});
}
