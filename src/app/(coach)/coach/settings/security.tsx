import {redirect} from "next/navigation";
import {requireCoach} from "@/lib/session";
import {requestIdentity} from "@/server/auth";

async function verify(form:FormData) {
  "use server";
  const s=await requireCoach();
  const code=String(form.get("otp")??"").trim();
  const valid=s.caps.owner && await (await requestIdentity()).auth.stepUp(code);
  redirect(valid?"/coach/settings#factor":"/coach/settings?factor=failed#factor");
}
export function Factor({verified,failed,owner}:{verified:boolean;failed:boolean;owner:string}) {
  const configured=owner===process.env.OWNER_TOTP_USER_ID && !!process.env.OWNER_TOTP_SECRET;
  return <section id="factor" className="panel stack">
    <h2>אימות נוסף לפעולות רגישות</h2>
    {verified?<p role="status">האימות בתוקף עד 15 דקות מרגע הזנת הקוד.</p>:configured?
      <form action={verify} className="stack">
        <label className="field">קוד בן שש ספרות מאפליקציית האימות
          <input className="input" name="otp" dir="ltr" pattern="[0-9]{6}" inputMode="numeric" autoComplete="one-time-code" required maxLength={6}/>
        </label>
        {failed&&<p role="alert">לא הצלחנו לאמת את הקוד. יש להמתין לקוד חדש ולנסות שוב.</p>}
        <button className="btn btn--primary">אימות הקוד</button>
      </form>:<p>יש לחבר את אפליקציית האימות לחשבון בעלת העסק לפני ביצוע פעולות רגישות.</p>}
  </section>;
}
