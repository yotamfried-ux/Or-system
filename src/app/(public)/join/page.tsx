import Link from "next/link";
import {redirect} from "next/navigation";
import { Wordmark } from "@/components/ui/brand";
import { getSession } from "@/lib/session";
import { waLink } from "@/content/business";
import { requestDb } from "@/lib/db/server";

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
      redirect(!result.error?"/onboarding":result.error.message==="trainee_has_coach"?"/join?state=coached":"/join?state=invalid");
    }
    await db.auth.activate(String(form.get("email")??""),token);
    redirect("/join?state=pending");
  }
  return <main id="main" className="panel stack" style={{maxWidth:480,width:"calc(100% - 32px)",margin:"10vh auto",padding:24}}>
    <Wordmark size={36}/><h1>הצטרפות בהזמנה</h1>
    {state==="pending"?<p role="status">אם הכתובת תואמת להזמנה חדשה, בקשת האימות תישלח אליה בדוא״ל. אם שום דבר לא מגיע בתוך כמה דקות, אפשר לבקש מאור הזמנה חדשה.</p>:
      state==="coached"?<>
        <p role="alert">כבר יש לך ליווי פעיל, ולכן ההזמנה הזו לא נכנסה לתוקף. שום דבר בליווי הנוכחי לא השתנה. כדי לעבור לליווי אחר צריך קודם לסיים את הנוכחי, ואז לפתוח שוב את הקישור מההזמנה.</p>
        <Link className="btn btn--primary" href="/app">חזרה לליווי שלי</Link></>:
      valid?<form className="stack" action={accept}>
        {session?<p>אישור ההזמנה לחשבון <bdi>{session.email}</bdi></p>:<label className="field">כתובת הדוא״ל שהוזמנה
          <input className="input" name="email" type="email" dir="ltr" autoComplete="email" required maxLength={254}/></label>}
        <button className="btn btn--primary">{session?"אישור הזמנה":"בקשת קישור לאימות הכתובת"}</button>
      </form>:<>
        <p role="alert">אי אפשר להצטרף עם הקישור הזה. ייתכן שהוא כבר נוצל, שפג תוקפו או שהוא נשלח לכתובת אחרת. כדאי לפתוח שוב את המייל האחרון מאור, ואם זה לא עוזר, לבקש ממנה הזמנה חדשה.</p>
        <a className="btn btn--primary" href={waLink({text:"היי אור, הקישור שבהזמנה לא עובד לי. אפשר לקבל הזמנה חדשה?"})} rel="noopener" target="_blank">בקשת הזמנה חדשה בוואטסאפ</a></>}
    {!session&&<Link className="btn" href={valid?"/login?area=trainee&next="+encodeURIComponent("/join?token="+token):"/login?area=trainee"}>כניסה לחשבון קיים</Link>}
  </main>;
}
