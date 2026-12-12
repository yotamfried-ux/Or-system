import {requestIdentity,sameOrigin} from "@/server/auth";

export async function POST(request:Request) {
  if(!sameOrigin(request)||!request.headers.get("content-type")?.startsWith("text/plain")||
    Number(request.headers.get("content-length"))>128) return new Response(null,{status:403});
  const {auth}=await requestIdentity();
  const {error}=await auth.exchangeCodeForSession(await request.text());
  return new Response(null,{status:error?400:204,headers:{"Cache-Control":"no-store"}});
}
