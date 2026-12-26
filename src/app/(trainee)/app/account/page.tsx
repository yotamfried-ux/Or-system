import { asUser, currentFreeze } from "@/server/trainee";
import { FreezeNote } from "../freeze-note";
import { activeHealth } from "@/lib/onboarding";
import { certificateState } from "@/server/certificate";
import {declarationShared} from "@/server/declaration";
import {Certificate} from "@/components/health/certificate";
import {ShareDeclaration} from "@/components/health/share";
import {Collection} from "@/components/collection/field";
import { PolicyPreview } from "@/components/policy";
import { Guide } from "@/components/guide";
import Link from "next/link";
import { requireTrainee, serviceAccess } from "@/lib/session";
import { requestIdentity } from "@/server/auth";
import { emailConfigured } from "@/server/email";
import { AccountHeader, DevicesSection, PasswordSection, ProfileSection } from "@/components/account/sections";
import { ContactForm, RemoveFactorForm } from "@/components/account/forms";
import { ReminderChoice } from "@/components/account/reminders";
import { QuickSection } from "@/components/account/quick";
import { callName } from "@/lib/call-name";
import { requestDb } from "@/lib/db/server";
import { formatShortDate, localDate } from "@/lib/dates";
import { waLink } from "@/content/business";
import { tierLabel } from "@/lib/clients";
import { Icon } from "@/components/ui/icons";
import { CancellationButton } from "./forms";
import { UpgradeOptions, type UpgradeOption } from "./upgrade";

export const metadata = { title: "החשבון שלי" };
type SP = { password?: string; factor?: string; devices?: string; email?: string };
const healthText: Record<string, string> = { current: "בתוקף", declaration_required: "עוד לא נחתמה", declaration_expired: "פג תוקף — נדרש חידוש", clearance_required: "בתוקף", clearance_under_review: "בתוקף", clearance_expired: "בתוקף" };

export default async function Account({ searchParams }: { searchParams: Promise<SP> }) {
  const s = await requireTrainee();
  const sp = await searchParams;
  const storeDb = await requestDb();
  const { account, quick: keys } = await requestIdentity();
  const [mem, landing, health, factor, others, quick, access, contact, freeze, reminders] = await Promise.all([
    s.relationshipId ? storeDb.rpc("membership_summary_v1", { p_relationship_id: s.relationshipId }) : Promise.resolve({ data: null, error: null }),
    storeDb.rpc("landing_page_v1"),
    s.relationshipId ? storeDb.rpc("health_status_v1", { p_relationship_id: s.relationshipId }) : Promise.resolve({ data: null, error: null }),
    account.factorState(), account.otherSessions(), keys.count(), serviceAccess(),
    s.relationshipId ? storeDb.from("onboarding").select("phone, city, tier, completed_at, preferred_address").eq("relationship_id", s.relationshipId).maybeSingle() : Promise.resolve({ data: null, error: null }),
    s.relationshipId ? currentFreeze(s.relationshipId) : null,
    asUser(async (db) => (await db.query<{ on: boolean }>('select or_private.my_reminders() as "on"')).rows[0].on),
  ]);
  const c = (contact.data ?? null) as { phone: string | null; city: string | null; tier:string|null; completed_at:string|null; preferred_address:string|null } | null;
  const m = (mem.error ? null : mem.data) as null | { id: string; tier: string; status: string; starts_on: string; ends_on: string; revision: number; remaining_days: number; remaining_sessions: number | null; cancellation_requested_on?: string | null; cancellation_deadline: string | null; notice_deadline: string | null; service_policy?: string; freeze_max_days: number | null; freeze_notice_days: number | null };
  const running = m?.status === "active" && localDate(new Date()) < m.ends_on;
  const pendingCancel = !!(m && (m as { cancellation_requested_on?: string | null }).cancellation_requested_on);
  const lp = (landing.error ? null : landing.data) as null | { published?: boolean; plans?: { code: string; tier: string; title: string; contract_months: number; session_count?: number; response_cadence?: string }[] };
  const options: UpgradeOption[] = (lp?.published ? lp.plans ?? [] : []).filter((p) => p.tier !== m?.tier).map((p) => ({ code: p.code, title: p.title,
    detail: [`${p.contract_months} חודשים`, p.session_count ? `${p.session_count} מפגשים` : null, p.response_cadence && !p.response_cadence.includes("[") ? p.response_cadence : null].filter(Boolean).join(" · ") }));
  const hs = (health.data as { state?: string; expires_on?: string; declaration_id?: string } | null);
  const [canSign, certificate, shared] = await Promise.all([
    activeHealth().then(Boolean),
    s.relationshipId ? certificateState(s.relationshipId) : null,
    hs?.declaration_id ? declarationShared(hs.declaration_id) : false,
  ]);
  return (
    <div className="acct" style={{ maxWidth: 960, marginInline: "auto" }}>
      <AccountHeader name={callName(c?.preferred_address,s.displayName)}>הפרטים האישיים, הסיסמה והמסגרת שלך אצל אור. כאן אפשר גם לבדוק את מצב הצהרת הבריאות. התשובות ותמונות ההתקדמות נשמרות בנפרד.</AccountHeader>
      <nav className="acct-toc" aria-label="בעמוד הזה">
        <a href="#profile">פרטים</a><a href="#password">סיסמה</a><a href="#quick">כניסה מהירה</a><a href="#mail">תזכורות</a><a href="#devices">מכשירים</a><a href="#service">המסגרת שלי</a><a href="#privacy">פרטיות</a>
      </nav>

      <ProfileSection emailChanged={sp.email === "changed"} name={s.displayName} email={s.email} role="מתאמנ/ת" emailDelivery={emailConfigured()} note="השם מופיע לאור בהודעות ובכרטיס שלך. טלפון ועיר משמשים אותה ליצירת קשר.">
        {c ? <Collection point="onboarding"><ContactForm phone={c.phone ?? ""} city={c.city ?? ""} /></Collection> : <p className="meta">טלפון ועיר נשמרים בשאלון ההיכרות, ויופיעו כאן אחרי שממלאים אותו.</p>}
      </ProfileSection>
      <PasswordSection changed={sp.password === "changed"} />

      <QuickSection active={quick > 0} />

      <section id="mail" className="panel acct-sec" aria-labelledby="ml-t">
        <div className="acct-sec__head"><h2 id="ml-t">תזכורות במייל</h2><p>מייל לפני אימון, כששאלון מעקב מחכה וכשהגיע הזמן למדידה. בלילה לא נשלחים מיילים.</p></div>
        <ReminderChoice on={reminders} />
      </section>

      {factor.enrolled && <section id="factor" className="panel acct-sec" aria-labelledby="fa-t">
        <div className="acct-sec__head"><h2 id="fa-t">קוד מאפליקציית אימות</h2><p>בחשבון שלך חוברה בעבר אפליקציית אימות, ולכן כל כניסה עם סיסמה דורשת גם קוד. אפשר לנתק אותה ולהיכנס עם סיסמה בלבד.</p></div>
        <RemoveFactorForm />
      </section>}
      {sp.factor === "removed" && <p className="banner banner--ok" role="status"><Icon name="check" size={18} />אפליקציית האימות נותקה. מעכשיו נכנסים עם סיסמה בלבד.</p>}

      <DevicesSection others={others} signedOut={sp.devices === "signedout"} />

      <PolicyPreview/>

      <Guide start="help" tier={m?.tier??(c?.completed_at?c.tier:null)} name={callName(c?.preferred_address,s.displayName)}/>
      <section id="service" className="panel stack" aria-labelledby="m-t"><div className="panel-title"><h2 id="m-t">המסגרת שלי</h2></div>
        {m ? <>
          <p><b>{tierLabel[m.tier] ?? m.tier}</b> · <bdi className="num">{formatShortDate(m.starts_on)}–{formatShortDate(m.ends_on)}</bdi> · {!running ? "הסתיימה" : <>נותרו <bdi className="num">{m.remaining_days}</bdi> ימים</>}{running && m.remaining_sessions !== null ? <> · <bdi className="num">{m.remaining_sessions}</bdi> מפגשים</> : null}</p>
          {freeze && <FreezeNote freeze={freeze} />}
          {!running && <p>כדי לחדש, כותבים לאור <a href={waLink({ text: "היי אור, אשמח לחדש את המסגרת שלי" })} rel="noopener" target="_blank">בוואטסאפ</a>.</p>}
          {m.service_policy==="v2" && running && <>
            {m.freeze_max_days!==null && m.freeze_notice_days!==null &&
              <p>לפי ההסכם החתום אפשר לבקש מאור הקפאה של עד {m.freeze_max_days} ימים במצטבר לחבילה.</p>}
            <p>בקשת סיום יש להגיש 14 ימי עסקים לפני החידוש.
              {!pendingCancel && m.notice_deadline && <> המועד האחרון הוא <bdi>{formatShortDate(m.notice_deadline)}</bdi>.</>}
              {!m.notice_deadline && " חסרים נתונים בלוח ימי העסקים. אפשר לשלוח את הבקשה לבדיקה של אור."}
              {pendingCancel && m.cancellation_deadline && m.cancellation_requested_on && m.cancellation_requested_on>m.cancellation_deadline &&
                " הבקשה נשלחה לאחר המועד וממתינה לבדיקה של אור."}
            </p>
          </>}
          {pendingCancel && <p className="banner banner--info" role="status">נשלחה בקשה לסיום המסגרת{m.cancellation_deadline ? ` · מועד ההודעה לפי התקנון: ${formatShortDate(m.cancellation_deadline)}` : ""}.</p>}
          <p className="meta">הקפאה וחידוש נעשים מול אור.</p>
        </> : access && !access.entitled
          ? <p className="muted">החשבון פעיל, ושירות האימון עוד לא הופעל. {access.onboarding_completed ? "אור עוברת על שאלון ההיכרות וחוזרת אלייך לגבי המסלול המתאים." : <>השלב הבא: <Link href="/onboarding">שאלון ההיכרות</Link>.</>}</p>
          : <p className="muted">אין מסגרת פעילה כרגע.</p>}
      </section>

      {s.relationshipId && options.length > 0 && access?.entitled && <section className="panel stack" aria-labelledby="u-t"><div className="panel-title"><h2 id="u-t">שדרוג או שינוי מסלול</h2></div>
        <p className="muted">בוחרים מסלול ואור מקבלת בקשה בצ׳אט. שום חיוב לא מתבצע מכאן; השינוי נכנס לתוקף רק אחרי שיחה ואישור.</p>
        <UpgradeOptions relationshipId={s.relationshipId} options={options} />
      </section>}

      <section id="health" className="panel stack" style={{scrollMarginTop:96}} aria-labelledby="h-t"><div className="panel-title"><h2 id="h-t">הצהרת בריאות</h2></div>
        <p>מצב: <b>{hs?.state === "declaration_required" && !canSign ? "ההצהרה עוד לא מוכנה. נבקש ממך לחתום כשתהיה." : healthText[hs?.state ?? ""] ?? "לא ידוע"}</b>{hs?.expires_on ? <> · תוקף ההצהרה עד <bdi className="num">{formatShortDate(hs.expires_on)}</bdi></> : null}</p>
        {hs?.declaration_id&&(shared?<p className="muted">אור רואה את התשובות והפירוט.</p>:<ShareDeclaration id={hs.declaration_id}/>)}
        {certificate&&(certificate.needed||certificate.files.length>0)&&<Certificate state={certificate}/>}
        {(hs?.state === "declaration_expired" || hs?.state === "declaration_required") && canSign && <Link className="btn btn--primary" style={{ justifySelf: "start" }} href="/app/account/health">לחתימה על הצהרה</Link>}
      </section>

      <nav id="privacy" className="panel acc-links" aria-label="פרטיות ועוד בחשבון">
        <Link href="/app/account/privacy"><span><b>פרטיות והסכמות</b><span className="meta">הסכמות, בקשות עיון ומחיקה, מדיניות ותקנון</span></span><Icon name="arrow" size={18} /></Link>
        {m && running && <div className="acc-cancel"><span className="meta">רוצים לסיים את המסגרת?</span><CancellationButton key={m.id+":"+m.revision} id={m.id} revision={m.revision} pending={pendingCancel} deadline={m.notice_deadline} /></div>}
      </nav>
    </div>
  );
}
