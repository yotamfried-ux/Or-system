import { METHOD_LABELS } from "@/lib/payment-methods";
import { isUuid } from "@/lib/uuid";
import {MeasurementDate} from "@/components/measurement-date";
import {measurementPhotoCounts} from "@/server/gallery";
import { ExerciseLinksDialog } from "../../programs/exercise-links-dialog";
import {asUser} from "@/server/trainee";
import { Tracking } from "./followup";
import { Gallery, type GalleryQuery } from "@/components/gallery";
import { MetricView } from "@/components/ui/metric-view";
import { METRICS, seriesOf } from "@/lib/measurements";
import Link from "next/link";
import { PageTitle } from "@/components/ui/page-title";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/session";
import { loadClientProfile, workoutLabel, profileSections, type ProfileSection, type ProfileQuery } from "@/lib/client-profile";
import { requestDb } from "@/lib/db/server";
import { ageOn, formatDate, formatShortDate, formatTime, localDate, workoutTime } from "@/lib/dates";
import { tierLabel } from "@/lib/clients";
import { Icon } from "@/components/ui/icons";
import { Fold } from "@/components/ui/fold";
import { SituationLine } from "@/components/coach/situation";
import { situations } from "@/lib/coach";
import { PainSeenButton } from "./pain-seen";
import { PainReply } from "@/components/coach/pain-reply";
import { StartMembership, ReplaceMembership } from "./start-membership";
import { offered, type Offer } from "@/lib/price";
import { BookingRestrictionControls, CustomerContactEditor, EndCoaching, type FreezeInfo, MembershipLifecycleControls } from "./business-controls";
import "../../reports/reports.css";
import { Charges } from "../../reports/payments";
import { UndoProvider } from "@/components/ui/undo-bar";
import type { ChargesPage } from "@/lib/charges";
import { money } from "@/lib/price";
import { LedgerEntryActions, PaymentFold, RecordPaymentForm } from "../../reports/finance-panel";
import { OutcomeArea } from "./outcome";
import { workoutSuggestions } from "@/lib/suggest-server";
import { SuggestionCard } from "@/components/coach/suggestion-card";
import { DeclarationPanel } from "./declaration";
import { certificateState } from "@/server/certificate";
import { clientDeclaration } from "@/server/declaration";
import { workoutRecord } from "@/server/coach-training";
import { EndAssignment } from "../../programs/assignment";
import { itemHref } from "@/lib/calendar";
import { recordHref, workoutState } from "../../calendar/state";
import { WorkoutRecordPanel } from "./workout-record";
import "./profile.css";

export const metadata = { title: "פרופיל מתאמן/ת" };
const tabs = [["overview", "סקירה"], ["training", "אימונים"], ["tracking", "מעקב"], ["membership", "מסגרת"]] as const;
type Tab = (typeof tabs)[number][0];
const scoreLabel: Record<string, string> = { energy: "אנרגיה", sleep: "שינה", load: "עומס", recovery: "התאוששות", hunger: "רעב", fullness: "שובע", habits: "הרגלים" };

export default async function ClientProfilePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<GalleryQuery & ProfileQuery & { tab?: string; pain?: string; payments?:string; restrictions?:string }> }) {
  const s = await requireCoach();
  const { id } = await params; const sp = await searchParams;
  if (!isUuid(id)) notFound();
  const p = await loadClientProfile(id,sp);
  if (!p) notFound();
  const tab = (tabs.find(([k]) => k === sp.tab)?.[0] ?? (sp.pain ? "overview" : "overview")) as Tab;
  const photoCounts=tab==="tracking"?await measurementPhotoCounts(id,p.metrics):new Map<string,number>();
  const record=tab==="training"&&isUuid(sp.workout)?await workoutRecord(id,sp.workout):null;
  const openPains = p.open;
  const {pages,more}=p;
  function historyNav(key:ProfileSection,label:string,anchor:string) {
    const current=pages[key];
    if(current===1&&!more[key]) return null;
    function url(n:number) {
      const params=new URLSearchParams({tab});
      for(const name of profileSections) {
        const page=name===key?n:pages[name];
        if(page>1) params.set(name,String(page));
      }
      for(const name of ["months","legacy","videos","against","pain","payments","restrictions"] as const) {
        const v=sp[name];
        if(typeof v==="string"&&v.length<=36) params.set(name,v);
      }
      return "/coach/clients/"+id+"?"+params+"#"+anchor;
    }
    return <nav className="row" style={{padding:12,flexWrap:"wrap"}} aria-label={"עמודי "+label}>
      {current>1&&<Link href={url(current-1)}>הקודם</Link>}
      <span>עמוד {current}</span>
      {more[key]&&<Link href={url(current+1)}>הבא</Link>}
      {current>2&&<Link href={url(1)}>לעמוד הראשון</Link>}
    </nav>;
  }
  const focus = sp.pain ? openPains.find((x) => x.id === sp.pain) : null;
  const m = p.membership as null | { id:string;revision:number;cancellation_requested_on:string|null;tier: string; status: string; starts_on: string; ends_on: string; remaining_days: number; remaining_sessions: number | null; price_minor: number; currency: string; initial_months: number | null; initial_sessions: number | null; freeze_max_days?: number | null; freeze_notice_days?: number | null };
  const offers = tab === "membership" && s.caps.owner ? await asUser(async (db) => (await db.query<{ v: Offer[] }>("select or_private.plan_offers() v")).rows[0].v) : [];
  const suggestions = tab === "overview" ? await workoutSuggestions(id, s.userId) : [];
  const situation = p.client.active ? (await asUser((db) => situations(db, s.caps.owner, [id])))[0] : undefined;
  const noTerm = situation?.key === "ended" ? "המסגרת הסתיימה" : "עוד אין מסגרת";
  const today = localDate(new Date());
  const showDeclaration = tab === "overview" && p.client.active;
  const declaration = showDeclaration ? await clientDeclaration(id) : null;
  const certificates = showDeclaration ? await certificateState(id) : { needed: false, files: [] };
  const db = await requestDb();
  const pageNo=(n?:string)=>n && /^[1-9]\d{0,6}$/.test(n)?Number(n):1;
  const payments=pageNo(sp.payments), restrictions=pageNo(sp.restrictions);
  function pager(type:"payments"|"restrictions",more:boolean) {
    const current=type==="payments"?payments:restrictions;
    const url=(n:number)=>`/coach/clients/${id}?tab=membership&payments=${type==="payments"?n:payments}&restrictions=${type==="restrictions"?n:restrictions}#${type==="payments"?"cpay-t":"rst-t"}`;
    return (current>1||more) && <nav className="row" aria-label={type==="payments"?"עמודי תשלומים":"עמודי הגבלות"}>
      {current>1&&<Link href={url(current-1)}>הקודם</Link>}<span>עמוד {current}</span>{more&&<Link href={url(current+1)}>הבא</Link>}
    </nav>;
  }
  type OwnerDetail = {
    payments: {id:string;received_on:string;amount_minor:number;currency:string;method:string;external_reference:string;refunded_minor:number;status:string}[];
    restrictions: {id:string;actions:string[];reason:string;starts_at:string;ends_at:string|null}[];
  };
  const charges = s.caps.owner && tab === "membership" ? await asUser(async (c) => (await c.query<{ v: ChargesPage }>("select or_private.charges_page($1) v", [id])).rows[0].v) : null;
  const ownerDetail = s.caps.owner && tab==="membership" && p.client.active
    ? await asUser(async db=>(await db.query<{detail:OwnerDetail}>(
      "select or_private.customer_business_page($1,$2,$3) detail",[id,(payments-1)*20,(restrictions-1)*20])).rows[0].detail)
    : null;
  const freezes = m && s.caps.owner && tab === "membership" ? await asUser(async (db) => (await db.query<{ extends: boolean; items: FreezeInfo["items"]; monthly: boolean; priced: boolean; renewal: number | null }>(
    `select ms.price_basis='month' and ms.price_minor is not null monthly,
      coalesce(ms.price_minor>0 or (ms.price_minor=0 and ms.price_basis is not null),false) priced,
      case when ms.price_basis='month' and ms.price_minor is not null then coalesce(ms.renewal_price_minor,ms.price_minor)
        when ms.renewal_price_months=case when ms.tier in ('basic','premium') then 1 else ms.initial_months end then ms.renewal_price_minor
        when ms.tier not in ('basic','premium') and (ms.price_minor>0 or ms.price_basis is not null) then ms.price_minor end::float8 renewal, coalesce((select p.freeze_extends_term from membership_policies p where p.id=ms.policy_id),false) "extends",
      coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'startsOn',f.starts_on,'endsOn',f.ends_on) order by f.starts_on)
        from membership_freezes f where f.membership_id=ms.id and f.cancelled_at is null and f.ends_on>$2),'[]') items
     from memberships ms where ms.id=$1`, [m.id, today])).rows[0]) : null;
  const onboardingRes = s.caps.owner && tab === "overview"
    ? await db.from("onboarding").select("revision, full_name, email, phone, city, birth_date, age_years").eq("relationship_id", id).maybeSingle()
    : null;
  const obData = onboardingRes?.data;
  const age = obData?.birth_date ? ageOn(obData.birth_date) : obData?.age_years ?? null;
  const next = p.upcoming[0], last = p.past.find((w) => recordHref(id, w.id, w.state));
  // Without a program there is no record of exercises, so the way leads to the workout in the calendar.
  const readHref = (w: { id: string; state: string; scheduledAt: string; assignmentId: string | null }) => w.assignmentId ? recordHref(id, w.id, w.state)! : itemHref(w.id, w.scheduledAt);
  const actions: [string, string][] = [[p.assignments.length ? "עריכת התוכנית" : "בניית תוכנית", `/coach/programs/for/${id}`], ["תזכורות לפני אימון", "tracking#reminders"], ...(s.caps.owner ? [["רישום תשלום", "membership#pay"], ...(m ? [["חידוש או הקפאה", "membership#term"]] : [["פתיחת מסגרת", "membership"]]), ["הגבלת הזמנות", "membership#limit"], ["עריכת פרטי קשר", "overview#contact"]] as [string, string][] : []), ["סיום ליווי", "membership#end"]];
  const lastCheckin = p.checkins.find((c) => c.status === "submitted");
  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head">
        <div><PageTitle parent="/coach/clients"><bdi>{p.client.name}</bdi></PageTitle><p>{m ? <>{tierLabel[m.tier] ?? m.tier} · עד <bdi className="num">{formatShortDate(m.ends_on)}</bdi></> : noTerm}{!p.client.active && " · לא פעילה"}</p></div>
        <div className="row"><Link className="btn btn--quiet" href={`/coach/messages/${id}`}><Icon name="chat" />הודעה</Link><Link className="btn btn--primary" href={`/coach/calendar?new=1&rel=${id}`}><Icon name="calendar" />שיבוץ אימון</Link>
          {p.client.active && <details className="menu"><summary className="btn btn--quiet">עוד פעולות</summary><ul>
            {/* Plain links, so that the browser itself finds the section and opens it. */}
            {actions.map(([label, to]) => <li key={to}><a href={to.startsWith("/") ? to : `/coach/clients/${id}?tab=${to}`}>{label}</a></li>)}
          </ul></details>}</div>
      </header>

      {(openPains.length > 0 || pages.open>1) && (
        <section className="banner banner--urgent cp-pain" role="alert" aria-labelledby="pain-t">
          <Icon name="alert" />
          <div className="stack-sm">
            <h2 id="pain-t" className="cp-pain__t">{openPains.length ? "דיווח כאב פתוח" : "אין דיווחים פתוחים בעמוד זה"}</h2>
            {historyNav("open","דיווחים פתוחים","pain-t")}
            {openPains.map((x) => (
              <div key={x.id} className={`cp-pain__item ${focus?.id === x.id ? "is-focus" : ""}`} id={`pain-${x.id}`}>
                <p className="cp-pain__notes">“{x.notes}”</p>
                <p className="meta">{formatDate(x.createdAt)} · <bdi className="num">{formatTime(x.createdAt)}</bdi>{x.calendarWorkoutId && <> · <Link href={`/coach/clients/${id}?tab=training&workout=${x.calendarWorkoutId}#record`}>במהלך אימון</Link></>}</p>
                <PainReply pain={{ relationshipId: id, notificationId: x.notificationId!, who: p.client.name, notes: x.notes }} />
              </div>
            ))}
          </div>
        </section>
      )}

      <nav className="tabs" aria-label="אזורי הפרופיל">
        {tabs.map(([k, l]) => <Link key={k} href={`/coach/clients/${id}?tab=${k}`} aria-current={tab === k ? "page" : undefined}>{l}</Link>)}
      </nav>

      {tab === "overview" && (
        <section className="panel cp-now" aria-label="מה קורה עכשיו">
          {situation && <SituationLine s={situation} all />}
          <ul>
            <li><span>האימון הבא</span>{next ? <Link href={`/coach/calendar?w=${localDate(new Date(next.scheduledAt))}`}><b>{workoutLabel(p, next.assignmentId, next.workoutKey)}</b> · {formatDate(next.scheduledAt, { weekday: "short", day: "numeric", month: "numeric" })} · <bdi className="num">{workoutTime(next.scheduledAt)}</bdi></Link>
              : m ? <Link href={`/coach/calendar?new=1&rel=${id}`}>לא נקבע, לשיבוץ</Link> : <em>עוד לא נקבע</em>}</li>
            <li><span>אימון אחרון</span>{last ? <Link href={readHref(last)}><b>{workoutLabel(p, last.assignmentId, last.workoutKey)}</b> · {formatDate(last.scheduledAt, { weekday: "short", day: "numeric", month: "numeric" })} · {workoutState(last.state, last.scheduledAt, last.assignmentId ? undefined : last)}</Link> : <em>עוד לא בוצע אימון</em>}</li>
            <li><span>מסגרת</span><Link href={`/coach/clients/${id}?tab=membership`}>{m ? <>{tierLabel[m.tier] ?? m.tier} · עד <bdi className="num">{formatShortDate(m.ends_on)}</bdi>{m.remaining_sessions !== null && <> · נותרו <bdi className="num">{m.remaining_sessions}</bdi> אימונים</>}</> : noTerm}</Link></li>
            {obData?.phone && <li><span>טלפון</span><a href={`tel:${obData.phone.replace(/[^\d+]/g, "")}`}><bdi className="num" dir="ltr">{obData.phone}</bdi></a></li>}
          </ul>
        </section>
      )}
      {showDeclaration && <DeclarationPanel declaration={declaration} certificates={certificates} />}
      {tab === "overview" && <SuggestionCard items={suggestions} relationshipId={id} />}
      {tab === "overview" && s.caps.owner && p.client.active && onboardingRes?.data && (
        <Fold id="contact" title={<h2 className="fold__t">פרטי קשר</h2>} value={<>{[obData?.city, obData?.email].filter(Boolean).map((x) => <span key={x}><bdi>{x}</bdi> · </span>)}{age !== null ? <>גיל <bdi className="num">{age}</bdi></> : "עריכה"}</>}>
          <CustomerContactEditor
            relationshipId={id}
            revision={onboardingRes.data.revision ?? 0}
            initial={{
              full_name: obData?.full_name ?? p.client.name,
              email: obData?.email ?? "",
              phone: obData?.phone ?? "",
              city: obData?.city ?? "",
            }}
          />
        </Fold>
      )}
      {tab === "overview" && (
        <div className="cp-grid">
          <section className="panel" aria-labelledby="nx-t">
            <div className="panel-title"><h2 id="nx-t">האימונים הבאים</h2><Link className="meta" href={`/coach/clients/${id}?tab=training`}>לכל האימונים</Link></div>
            {p.upcoming.length === 0 ? <p className="muted">אין אימונים משובצים. <Link href={`/coach/calendar?new=1&rel=${id}`}>לשיבוץ</Link></p> : (
              <ul className="cp-list">{p.upcoming.slice(0, 3).map((w) => <li key={w.id}><b>{workoutLabel(p, w.assignmentId, w.workoutKey)}</b><span className="meta">{formatDate(w.scheduledAt)} · <bdi className="num">{workoutTime(w.scheduledAt)}</bdi></span></li>)}</ul>
            )}
          </section>
          <section className="panel" aria-labelledby="ck-t">
            <div className="panel-title"><h2 id="ck-t">שאלון אחרון</h2><Link className="meta" href={`/coach/clients/${id}?tab=tracking`}>למעקב</Link></div>
            {lastCheckin ? <CheckinSummary c={lastCheckin} /> : <p className="muted">עוד לא מולא שאלון.</p>}
          </section>
          <section className="panel" aria-labelledby="ph-t">
            <div className="panel-title"><h2 id="ph-t">דיווחי כאב</h2></div>
            {historyNav("pains","דיווחי כאב","ph-t")}
            {p.pains.length === 0 ? <p className="muted">אין דיווחים.</p> : <ul className="cp-list">{p.pains.map((x) => <li key={x.id}><span>{x.notes}</span><span className="meta">{formatShortDate(x.createdAt)}{x.notificationId ? " · פתוח" : " · נקרא"}</span></li>)}</ul>}
          </section>
        </div>
      )}

      {tab === "training" && (
        <div className="stack">
          {record && <WorkoutRecordPanel key={record.id} client={{ id, name: p.client.name, active: p.client.active }} record={record} close={`/coach/clients/${id}?tab=training`} />}
          {isUuid(sp.workout) && !record && <p className="banner banner--info" role="status"><Icon name="info" />האימון לא נמצא אצל המתאמנת הזו.</p>}
          <section className="panel" aria-labelledby="as-t">
            <div className="panel-title"><h2 id="as-t">תוכנית אימון</h2></div>
            {p.client.active && <ExerciseLinksDialog name={p.client.name} target={{kind:"bonus",id}}/>}
            {historyNav("programs","תוכניות","as-t")}
            {p.assignments.length === 0 ? <p className="muted">עוד אין תוכנית.</p> : <ul className="as-people">{p.assignments.map((a) => <li key={a.id}><span><Link href={`/coach/programs/${a.programId}?version=${a.version}`}><b>{a.name}</b></Link> <span className="meta">{a.workouts.map((w) => w.name).join(" / ")}</span></span>{p.client.active && <EndAssignment id={a.id} program={a.name} client={p.client.name} />}</li>)}</ul>}
            {p.client.active && <p><Link className="btn btn--sm btn--primary" href={`/coach/programs/for/${id}`}><Icon name={p.assignments.length ? "edit" : "plus"} size={16} />{p.assignments.length ? "עריכת התוכנית" : "בניית תוכנית"}</Link></p>}
          </section>
          <section className="panel panel--flush" aria-labelledby="up-t">
            <div className="panel-title" style={{ padding: "16px 16px 0" }}><h2 id="up-t">משובצים</h2><Link className="btn btn--sm btn--quiet" href={`/coach/calendar?new=1&rel=${id}`}><Icon name="plus" size={16} />שיבוץ</Link></div>
            {historyNav("future","משובצים","up-t")}
            <WorkoutTable rows={p.upcoming} p={p} rel={id} empty="אין אימונים משובצים." />
          </section>
          <section className="panel panel--flush" aria-labelledby="ps-t">
            <div className="panel-title" style={{ padding: "16px 16px 0" }}><h2 id="ps-t">היסטוריה</h2></div>
            {historyNav("past","אימונים קודמים","ps-t")}
            <WorkoutTable rows={p.past} p={p} rel={id} empty="אין עדיין היסטוריה." />
          </section>
        </div>
      )}

      {tab === "tracking" && (
        <div className="stack">
          {p.client.active&&<Tracking id={id} tier={m?.status==="active"?m.tier:null}/>}
          <section className="panel" aria-labelledby="cks-t">
            <div className="panel-title"><h2 id="cks-t">שאלוני מעקב</h2></div>
            {historyNav("checks","שאלוני מעקב","cks-t")}
            {p.checkins.length === 0 ? <p className="muted">אין שאלונים.</p> : p.checkins.map((c) => (
              <details key={c.id} className="cp-ck" open={sp.checkin ? c.id===sp.checkin : c===lastCheckin}>
                <summary><b>{formatShortDate(c.scheduled_date + "T12:00:00Z")}</b> <span className="meta">· {c.status === "submitted" ? "מולא" : c.status === "overdue" ? "באיחור" : "פתוח"}</span></summary>
                {c.status === "submitted" ? <CheckinSummary c={c} /> : <p className="muted">ממתין למילוי.</p>}
                {c.painAlert&&<PainSeenButton relationshipId={id} notificationId={c.painAlert}/>}
              </details>
            ))}
          </section>
          <section className="panel stack"><h2>מגמות וקבצים משותפים</h2>
            <MetricView title="לאורך זמן" series={Object.fromEntries(METRICS.map(m=>[m.key,seriesOf(p.metrics,m.key)]))}/>
            {p.metrics.map(x=>x.note&&<p key={x.measured_on}><bdi className="num">{formatShortDate(x.measured_on)}</bdi> · {x.note}</p>)}
            <Gallery id={id} query={sp}/>
          </section>
          <section className="panel panel--flush" aria-labelledby="mt-t">
            <div className="panel-title" style={{ padding: "16px 16px 0" }}><h2 id="mt-t">מדידות</h2></div>
            {historyNav("measures","מדידות","mt-t")}
            {p.metrics.length === 0 ? <p className="muted" style={{ padding: 16 }}>אין מדידות.</p> : (
              <table className="dtable"><caption className="sr-only">מדידות והיקפים לפי תאריך</caption><thead><tr><th scope="col">תאריך</th><th scope="col">משקל (ק״ג)</th><th scope="col">צעדים</th><th scope="col">חזה</th><th scope="col">מותן</th><th scope="col">בטן</th><th scope="col">אגן</th><th scope="col">ירך</th><th scope="col">זרוע</th></tr></thead>
                <tbody>{p.metrics.map((x) => { const c = (x.circumferences_cm as Record<string, number> | null) ?? {}; return <tr key={x.measured_on}><td><MeasurementDate row={x} counts={photoCounts} query={sp} coachFor={id}/></td><td data-label="משקל"><bdi className="num">{x.weight_kg ?? "—"}</bdi></td><td data-label="צעדים"><bdi className="num">{x.steps ?? "—"}</bdi></td><td data-label="חזה"><bdi className="num">{c.chest != null ? c.chest.toFixed(1) : "—"}</bdi></td><td data-label="מותן"><bdi className="num">{c.waist != null ? c.waist.toFixed(1) : "—"}</bdi></td><td data-label="בטן"><bdi className="num">{c.abdomen != null ? c.abdomen.toFixed(1) : "—"}</bdi></td><td data-label="אגן"><bdi className="num">{c.hips != null ? c.hips.toFixed(1) : "—"}</bdi></td><td data-label="ירך"><bdi className="num">{c.thigh != null ? c.thigh.toFixed(1) : "—"}</bdi></td><td data-label="זרוע"><bdi className="num">{c.arm != null ? c.arm.toFixed(1) : "—"}</bdi></td></tr>; })}</tbody></table>
            )}
          </section>
        </div>
      )}

      {tab === "membership" && (
        <div className="stack" style={{ gap: 16 }}>
          <section className="panel" aria-labelledby="ms-t">
            <div className="panel-title" id="term"><h2 id="ms-t">מסגרת</h2></div>
            <OutcomeArea>
            {m ? (
              <dl className="cp-dl">
                <div><dt>מסלול</dt><dd>{tierLabel[m.tier] ?? m.tier}</dd></div>
                <div><dt>תקופה</dt><dd><bdi className="num">{formatShortDate(m.starts_on)}–{formatShortDate(m.ends_on)}</bdi></dd></div>
                <div><dt>נותרו</dt><dd><bdi className="num">{m.remaining_days}</bdi> ימים{m.remaining_sessions !== null ? <> · <bdi className="num">{m.remaining_sessions}</bdi> מפגשים</> : null}</dd></div>
                <div><dt>מחיר שנקבע</dt><dd>{(freezes ? freezes.priced : m.price_minor > 0) ? <bdi className="num">{money(m.price_minor, m.currency || "ILS")}{freezes?.monthly && " לחודש"}</bdi> : "עוד לא נקבע מחיר"}</dd></div>
              </dl>
            ) : s.caps.owner ? <StartMembership relationshipId={id} offers={offers} today={today} /> : <p className="muted">אין מסגרת פעילה. פתיחת מסגרת זמינה לבעלת העסק.</p>}
            {m && ["active","expired"].includes(m.status) && s.caps.owner && (
              <MembershipLifecycleControls
                relationshipId={id}
                membershipId={m.id}
                revision={m.revision}
                status={m.status}
                cancellation={m.cancellation_requested_on ? (today>=m.ends_on?"due":"requested"):null}
                today={today}
                term={{ endsOn: m.ends_on, months: ["basic", "premium"].includes(m.tier) ? 1 : m.initial_months, sessions: m.initial_sessions }}
                price={freezes?.renewal != null ? money(freezes.renewal, m.currency) + (freezes.monthly ? " לחודש" : "") : null}
                freeze={{ maxDays: m.freeze_max_days ?? null, noticeDays: m.freeze_notice_days ?? null, extendsTerm: !!freezes?.extends, items: freezes?.items ?? [] }}
              />
            )}
            {m?.status === "active" && s.caps.owner && offered(offers, today).some((x) => x.tier !== m.tier) && <Fold className="fold--line" title="מעבר למסלול אחר"><ReplaceMembership id={m.id} revision={m.revision} plans={offered(offers, today).filter((x) => x.tier !== m.tier)} /></Fold>}
            </OutcomeArea>
          </section>

          {ownerDetail && (
            <>
              <Fold id="limit" title={<h2 id="rst-t" className="fold__t">הגבלות הזמנה</h2>} open={ownerDetail.restrictions.length > 0 || restrictions > 1}
                value={ownerDetail.restrictions.length ? undefined : "אין"}>
                <BookingRestrictionControls relationshipId={id} restrictions={ownerDetail.restrictions.slice(0,20)} />
                {pager("restrictions",ownerDetail.restrictions.length>20)}
              </Fold>

              <section className="panel stack" style={{ gap: 12 }} aria-labelledby="cpay-t">
                <div className="panel-title"><h2 id="cpay-t">תשלומים</h2></div>
                {charges && <UndoProvider><Charges page={charges} confirmed={s.caps.step_up} named={false} level="h3" /></UndoProvider>}
                <h3 className="ch-got">מה שהתקבל</h3>
                {ownerDetail.payments.length === 0 ? (
                  <p className="muted">עוד לא נרשמו תשלומים.</p>
                ) : (
                  <ul className="rp-money">
                    {ownerDetail.payments.slice(0,20).map((pay) => (
                      <li key={pay.id}><span className="num rp-money__d">{formatShortDate(pay.received_on)}</span>
                        <span className="rp-money__m"><b>{METHOD_LABELS[pay.method] ?? pay.method}</b>
                          {pay.status === "reversed" ? <span>הרישום בוטל</span> : pay.refunded_minor > 0 && <span>הוחזרו {money(pay.refunded_minor, pay.currency)}</span>}
                          {pay.external_reference && <span className="meta">אסמכתה {pay.external_reference}</span>}</span>
                        <b className="num rp-money__v">{pay.status === "reversed" ? <s><bdi>{money(pay.amount_minor, pay.currency)}</bdi></s> : <bdi>{money(pay.amount_minor, pay.currency)}</bdi>}</b>
                        {pay.status !== "reversed" && <div className="rp-money__a"><LedgerEntryActions owner={s.userId} confirmed={s.caps.step_up} kind="payment" id={pay.id} relationshipId={id} defaultDate={today} maxRefundMajor={(pay.amount_minor-pay.refunded_minor) / 100} /></div>}
                      </li>
                    ))}
                  </ul>
                )}
                {pager("payments",ownerDetail.payments.length>20)}
                <PaymentFold owner={s.userId} title="רישום תשלום אחר"><RecordPaymentForm owner={s.userId} confirmed={s.caps.step_up} defaultDate={today} fixedName={p.client.name} fixedRelationshipId={id} fixedMembershipId={m?.id ?? null}
                  defaultAmount={m && m.currency === "ILS" && m.price_minor > 0 ? String(m.price_minor / 100) : ""} membershipLabel={m ? `${tierLabel[m.tier] ?? m.tier}, ${formatShortDate(m.starts_on)}–${formatShortDate(m.ends_on)}` : undefined} /></PaymentFold>
              </section>
            </>
          )}
          {p.client.active && <EndCoaching relationshipId={id} name={p.client.name} packageUntil={m?.status === "active" ? m.ends_on : null} planned={p.upcoming.length > 0} />}
        </div>
      )}
    </div>
  );
}

function CheckinSummary({ c }: { c: { weight_kg: number | null; previous_weight_kg: number | null; average_steps: number | null; planned_workouts: number | null; completed_workouts: number | null; partial_workouts: number | null; scores: unknown; worked: string | null; challenge: string | null; outlook:string|null; preparation:string|null; protein_goal:string|null; protein_grams:number|null; pain: boolean | null; pain_notes: string | null } }) {
  const scores = (c.scores ?? {}) as Record<string, number>;
  return (
    <div className="stack-sm">
      <p>{c.weight_kg !== null && <>משקל <bdi className="num">{c.weight_kg}</bdi> ק״ג · </>}{c.average_steps !== null && <><bdi className="num">{c.average_steps}</bdi> צעדים ביום · </>}אימונים <bdi className="num">{c.completed_workouts ?? 0}/{c.planned_workouts ?? 0}</bdi>{c.partial_workouts ? <> (<bdi className="num">{c.partial_workouts}</bdi> חלקי)</> : null}</p>
      <ul className="cp-scores">{Object.entries(scores).map(([k, v]) => <li key={k} className={v <= 2 ? "is-low" : ""}><span>{scoreLabel[k] ?? k}</span><b className="num">{v}/5</b>{v <= 2 && <span className="sr-only"> (נמוך)</span>}</li>)}</ul>
      {c.worked && <p><b>מה עבד:</b> {c.worked}</p>}
      {c.outlook&&<p><b>מבט קדימה · </b>{c.outlook}</p>}
      {c.preparation&&<p><b>הכנה למעקב · </b>{c.preparation}</p>}
      {c.protein_grams!=null&&<p>חלבון יומי · {c.protein_grams} גרם</p>}
      {c.protein_goal&&<p>עמידה ביעד · {c.protein_goal}</p>}
      {c.challenge && <p><b>אתגר:</b> {c.challenge}</p>}
      {c.pain && <p className="cp-flag"><Icon name="alert" size={16} /> דווח כאב בשאלון{c.pain_notes ? `: ${c.pain_notes}` : ""}</p>}
    </div>
  );
}

function WorkoutTable({ rows, p, empty, rel }: { rel: string; rows: { id: string; scheduledAt: string; state: string; workoutKey: string | null; assignmentId: string | null; missed: boolean }[]; p: Parameters<typeof workoutLabel>[0]; empty: string }) {
  if (!rows.length) return <p className="muted" style={{ padding: 16 }}>{empty}</p>;
  return (
    <table className="dtable"><caption className="sr-only">אימונים</caption><thead><tr><th scope="col">אימון</th><th scope="col">מועד</th><th scope="col">מצב</th></tr></thead>
      <tbody>{rows.map((w) => <tr key={w.id}><td>{!w.assignmentId ? <Link className="rowlink" href={itemHref(w.id, w.scheduledAt)}>{workoutLabel(p, null, null)}</Link> : recordHref(rel, w.id, w.state) ? <Link className="rowlink" href={recordHref(rel, w.id, w.state)!}>{workoutLabel(p, w.assignmentId, w.workoutKey)}<span className="meta" style={{ marginInlineStart: 8 }}>מה בוצע</span></Link> : workoutLabel(p, w.assignmentId, w.workoutKey)}</td><td data-label="מועד">{formatDate(w.scheduledAt, { weekday: "short", day: "numeric", month: "numeric" })} · <bdi className="num">{workoutTime(w.scheduledAt)}</bdi></td><td data-label="מצב">{workoutState(w.state, w.scheduledAt, w.assignmentId ? undefined : w)}</td></tr>)}</tbody></table>
  );
}
