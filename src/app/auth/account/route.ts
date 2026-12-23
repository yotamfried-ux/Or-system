import {redirect} from "next/navigation";
import {getAnySession} from "@/lib/session";

// The account page of whoever is signed in, for links that do not know the role.
export async function GET(request:Request) {
  const s=await getAnySession();
  const query=new URL(request.url).searchParams.get("email")==="changed"?"?email=changed":"";
  redirect(s?(s.role==="coach"?"/coach/account":"/app/account")+query:"/login"+query);
}
