import {requestIdentity,sameOrigin} from "@/server/auth";

const headers={"Cache-Control":"no-store"};

/** Answers where to go next: choosing a password, or signing in when the address already has an account. */
export async function POST(request:Request) {
  if(!sameOrigin(request)||!request.headers.get("content-type")?.startsWith("text/plain")||
    Number(request.headers.get("content-length"))>1024) return new Response(null,{status:403});
  const body=new URLSearchParams(await request.text());
  const email=body.get("email")??"", token=body.get("token")??"";
  const {auth}=await requestIdentity();
  const next=await auth.openInvitation(email,token,body.get("code")??"");
  if(!next) return new Response(null,{status:400,headers});
  if(next==="password") return new Response("/reset/update",{headers});
  const join="/join?token="+token;
  const signedIn=(await auth.live()).some(u=>u.role==="trainee"&&u.email.toLowerCase()===email.trim().toLowerCase());
  return new Response(signedIn?join:
    `/login?area=trainee&next=${encodeURIComponent(join)}#email=${encodeURIComponent(email)}`,{headers});
}
