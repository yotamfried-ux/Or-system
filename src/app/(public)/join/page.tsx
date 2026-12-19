import Link from "next/link";
import {redirect} from "next/navigation";
import { Wordmark } from "@/components/ui/brand";
import { getSession } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { SiteFooter } from "../site";
import "../landing.css";

export const metadata = {title:"הצטרפות בהזמנה",robots:{index:false}};
export default async function Join({searchParams}:{searchParams:Promise<{token?:string;state?:string}>}) {
  const {token,state}=await searchParams;
  const session=await getSession();
  const valid=token&&/^[a-f0-9]{64}$/.test(token);
  async function accept(form:FormData) {
    "use server";
    if(!token||!/^[a-f0-9]{64}$/.test(token)) redirect("/join?state=invalid");
    const db=await requestDb();
    if((await db.auth.getUser()).data.user) {
      const result=await db.rpc("accept_invitation_v1",{p_token:token});
      redirect(result.error?"/join?state=invalid":"/onboarding");
    }
    await db.auth.activate(String(form.get("email")??""),token);
    redirect("/join?state=pending");
  }
  return <div style={{ "--lp-w": "min(480px, calc(100% - 32px))" } as React.CSSProperties}><main id="main" className="panel stack" style={{maxWidth:480,width:"calc(100% - 32px)",margin:"10vh auto 0",padding:24}}>
    <Wordmark size={36}/><h1>הצטרפות בהזמנה</h1>
    {state==="pending"?<p role="status">אם הכתובת תואמת להזמנה חדשה, בקשת האימות תישלח אליה בדוא״ל.</p>:
      valid?<form className="stack" action={accept}>
        {session?<p>אישור ההזמנה לחשבון <bdi>{session.email}</bdi></p>:<label className="field">כתובת הדוא״ל שהוזמנה
          <input className="input" name="email" type="email" dir="ltr" autoComplete="email" required maxLength={254}/></label>}
        <button className="btn btn--primary">{session?"אישור הזמנה":"בקשת קישור לאימות הכתובת"}</button>
      </form>:<p role="alert">אין הזמנה זמינה לחשבון הזה. יש לבדוק את הקישור ואת הכתובת שהוזמנה.</p>}
    {!session&&<Link className="btn" href={valid?"/login?next="+encodeURIComponent("/join?token="+token):"/login"}>כניסה לחשבון קיים</Link>}
  </main><SiteFooter /></div>;
}
