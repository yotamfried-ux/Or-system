import { certificateState } from "@/server/certificate";
import { missingDocuments } from "@/lib/onboarding";
import { currentFreeze, preferences, proteinLog, readPage } from "@/server/trainee";
import { Collection } from "@/components/collection/field";
import { FreezeNote } from "./freeze-note";
import { ProgramReady } from "./program-ready";
import { Protein } from "./protein";
import { Guide } from "@/components/guide";
import Link from "next/link";
import { DataError, must } from "@/lib/db/must";
import { redirect } from "next/navigation";
import { requireTrainee, serviceAccess } from "@/lib/session";
import { ServicePending } from "./service-pending";
import { requestDb } from "@/lib/db/server";
import { formatDate, formatShortDate, localDate, weekRange, workoutTime } from "@/lib/dates";
import { readDone, readGroups, readNext, readWeek, wayOf } from "@/server/program";
import { wasAway, weekText } from "@/lib/week-progress";
import { Icon } from "@/components/ui/icons";
import { Sunrise } from "@/components/ui/brand";
import { WeekSun } from "@/components/ui/week-sun";
import { GroupsLink } from "@/components/groups/groups-link";
import { callName } from "@/lib/call-name";
import { waLink } from "@/content/business";
import { StartWorkoutButton } from "./start-button";
import {measurementSchedule} from "@/server/measurement-schedule";
import { measureNow } from "@/lib/rhythm";

export const metadata = { title: "היום" };

export default async function TraineeHome() {
  const s = await requireTrainee();
  if (!s.relationshipId) return <NoRelationship />;
  const storeDb = await requestDb();
  const rel = s.relationshipId;
  // Two steps, one connection each. What is asked together shares one round trip to the database.
  const [form, due, certificate, access] = await readPage(() => Promise.all([
    storeDb.from("onboarding").select("completed_at, preferred_address").eq("relationship_id", rel).maybeSingle(),
    missingDocuments(rel),
    certificateState(rel),
    serviceAccess(),
  ]));
  const ob = must(form, true);
  if (!ob?.completed_at) redirect("/onboarding");
  const name = callName(ob.preferred_address, s.displayName);
  if (due.health || due.terms) redirect("/onboarding");
  const needsCertificate = certificate.needed && certificate.files.length === 0;
  if (!access?.entitled) {
    const past = must(await storeDb.from("memberships").select("id").eq("relationship_id", rel).limit(1), true) as unknown[] | null;
    return <ServicePending name={name} certificate={needsCertificate} ended={!!past?.length} />;
  }

  const week = weekRange();
  const [prefs, thisWeek, ahead, before, checkinsR, lastCoachR, metricsR, freeze, protein, sentR, readyR, groups] = await readPage(() => Promise.all([
    preferences(rel),
    readWeek(rel, week.start),
    // A workout that is running stays on this page after midnight as well.
    readNext(rel, 4),
    readDone(rel),
    storeDb.from("checkins").select("id, status, scheduled_date, period_start, overdue_at").eq("relationship_id", rel).neq("status", "submitted").order("scheduled_at", { ascending: false }).limit(12),
    storeDb.from("chat_messages").select("body, created_at, sender_id").eq("relationship_id", rel).neq("sender_id", s.userId).order("created_at", { ascending: false }).limit(1),
    measurementSchedule(rel),
    currentFreeze(rel),
    proteinLog(rel),
    storeDb.from("checkins").select("id, scheduled_date").eq("relationship_id", rel).eq("status", "submitted").order("scheduled_at", { ascending: false }).limit(1),
    storeDb.from("notifications").select("id").eq("relationship_id", rel).eq("recipient_id", s.userId).eq("kind", "program_ready").is("read_at", null).limit(20),
    readGroups(),
  ]));
  for (const r of [checkinsR, lastCoachR, sentR, readyR]) if (r.error) throw new DataError(r.error.code ?? "unknown");
  const dueMeasures = metricsR.filter((d) => d.due && !d.quiet);
  const checkins = checkinsR.data, lastCoach = lastCoachR.data;
  const [next, ...later] = ahead, words = weekText(thisWeek.progress, "now");
  const isToday = !!next && localDate(next.scheduled_at) === week.today;
  // After a break the page greets and goes on from here. It never lists what was not done.
  const back = !!next && next.state === "planned" && !freeze?.now && wasAway(before.last, week.today);

  return (
    <div className="stack" style={{ gap: 20 }}>
      {prefs && !prefs.tour_seen && <Guide tier={prefs.tier} name={name} start={prefs.welcome_seen?"tour":"welcome"}/>}
      <header className="page-head">
        <div><p className="meta">{formatDate(new Date())}</p><h1>היי {name}</h1></div>
      </header>

      {freeze && <FreezeNote freeze={freeze} />}
      {/* Said once, and only while there is a workout to do. */}
      {next && !!readyR.data?.length && <ProgramReady ids={readyR.data.map((n: { id: string }) => n.id)} />}

      <GroupsLink items={groups} />

      <div className="th-grid">
        <div className="stack">
        <section className="th-hero" aria-labelledby="next-t">
          {/* Signature horizon: the whole sun sits inside the drawing (no cropped edge). Sun-yellow only when the workout is today ("now"). */}
          <svg className="th-hero__sky" viewBox="0 0 640 170" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">
            <path d="M170 160a150 150 0 0 1 300 0" fill="none" stroke="#ffffff" strokeWidth="2" opacity=".7" />
            <path d="M225 160a95 95 0 0 1 190 0" fill="none" stroke="#ffffff" strokeWidth="2" opacity=".9" />
            <path d="M265 160a55 55 0 0 1 110 0" fill={isToday ? "var(--hi)" : "#ffffff"} />
            <path d="M-2000 161h4640" stroke="var(--ink)" strokeWidth="2.5" />
          </svg>
          {next ? (
            <>
              <span className={`chip ${isToday ? "chip--now" : "chip--schedule"}`} style={{ justifySelf: "start" }}><Sunrise size={16} />{isToday ? "האימון של היום" : next.state === "in_progress" ? "אימון שהתחלת" : `האימון הבא · ${formatDate(next.scheduled_at, { weekday: "long" })}`}</span>
              {back ? <>
                <h2 id="next-t" className="display">טוב לראות אותך שוב</h2>
                <p>ממשיכים מכאן. {before.total === 1 ? "האימון שכבר עשית שמור." : <>כל <bdi className="num">{before.total}</bdi> האימונים שכבר עשית שמורים.</>}</p>
                <p><b>{next.label}</b></p>
              </> : <h2 id="next-t" className="display">{next.label}</h2>}
              <p className="th-hero__meta"><Icon name="clock" size={18} />{!isToday && <span>{formatShortDate(next.scheduled_at)} ·</span>}<span className="num"><bdi>{workoutTime(next.scheduled_at)}</bdi></span></p>
              {back && <p className="th-note"><Icon name="heart" size={18} /><span>הייתה הפסקה בגלל כאב או מחלה? כדאי <Link href="/app/messages">לכתוב לאור</Link> לפני שמתחילים.</span></p>}
              {lastCoach?.[0] && <p className="th-note"><Icon name="chat" size={18} /><span><b>מאור:</b> {lastCoach[0].body}</span></p>}
              {next.move === "waiting" && <p className="th-note"><Icon name="clock" size={18} /><span>המועד ממתין לאישור של אור</span></p>}
              <div className="row">
                {!next.open && <StartWorkoutButton calendarWorkoutId={next.id} resume={next.state === "in_progress"} />}
                {back && !next.grouped && <Link className="btn btn--quiet" href={`/app/program?week=${localDate(next.scheduled_at)}`}>לבחור יום אחר</Link>}
              </div>
            </>
          ) : (
            <div className="stack-sm"><h2 id="next-t" className="display">אין אימון מתוכנן כרגע</h2><p>כשאור תשבץ אימון, הוא יופיע כאן. אפשר לכתוב לה <Link href="/app/messages">בהודעות</Link>.</p></div>
          )}
        </section>

        <section className="panel" aria-labelledby="later-t">
          <div className="panel-title"><h2 id="later-t">בהמשך</h2><Link className="meta" href="/app/program">לתוכנית</Link></div>
          {later.length === 0 ? <p className="muted">אין עוד אימונים משובצים. כשאור תקבע את הבאים, הם יופיעו כאן.</p> : (
            <ul className="th-later">
              {later.map((c) => (
                <li key={c.id}>
                  <span className="th-later__day"><b>{formatDate(c.scheduled_at, { weekday: "long" })}</b><span className="num">{formatShortDate(c.scheduled_at)}</span></span>
                  <span className="th-later__what">{c.label}{!c.open && <span className="meta"> · {wayOf(c) === "online" ? "אונליין" : "פרונטלי"}</span>}{c.move === "waiting" && <span className="meta"> · ממתין לאישור של אור</span>}</span>
                  <span className="num th-later__time"><bdi>{workoutTime(c.scheduled_at)}</bdi></span>
                </li>
              ))}
            </ul>
          )}
        </section>
        </div>

        <div className="stack">
          <section className="panel" aria-labelledby="wk-t">
            <div className="panel-title"><h2 id="wk-t">השבוע שלך</h2><Link className="meta" href="/app/program">לשבוע בתוכנית</Link></div>
            <WeekSun progress={thisWeek.progress}><b>{words.title}</b>{words.note && <span className="muted">{words.note}</span>}</WeekSun>
            <p className="meta" style={{ marginTop: 12, textAlign: "center" }}>ימי מנוחה הם חלק מהתוכנית.</p>
          </section>

          <section className="panel" id="checkins" aria-labelledby="tk-t">
            <div className="panel-title"><h2 id="tk-t">מחכה לך</h2></div>
            <ul className="list">
              {needsCertificate && <li className="th-task"><div><b>לצרף אישור רפואי</b><span className="meta">כי סומנה תשובה ״כן״ בהצהרת הבריאות</span></div><Link className="btn btn--sm btn--quiet" href="/app/account#health">לצירוף</Link></li>}
              {checkins?.map(checkin=>(
                <li key={checkin.id} className="th-task"><div><b>שאלון מעקב {(Date.parse(checkin.scheduled_date)-Date.parse(checkin.period_start))/86400000===7?"שבועי":(Date.parse(checkin.scheduled_date)-Date.parse(checkin.period_start))/86400000>=28?"חודשי":""}</b><span className="meta">{checkin.status === "overdue" ? "המועד עבר — אפשר עדיין למלא" : `מתאריך ${formatShortDate(checkin.scheduled_date + "T12:00:00Z")}`}</span></div><Link className="btn btn--sm btn--quiet" href={`/app/checkin/${checkin.id}`}>למילוי</Link></li>
              ))}
              {dueMeasures.length > 0 && <li className="th-task"><div><b>{measureNow(dueMeasures.map((d) => d.kind))}</b><span className="meta">{dueMeasures.map((d) => `${d.label} ${d.cadence}`).join(" · ")}</span></div><Link className="btn btn--sm btn--quiet" href={dueMeasures[0].kind === "photos" ? "/app/progress?part=photos" : "/app/progress"}>{dueMeasures[0].kind === "photos" ? "להוספה" : "למדידה"}</Link></li>}
              {!needsCertificate && !checkins?.[0] && dueMeasures.length === 0 && <li className="th-task"><div><b>אין משימות פתוחות</b><span className="meta">שאלון המעקב והמדידות מעודכנים.</span></div></li>}
              {sentR.data?.[0] && <li className="th-task"><div><b>השאלון האחרון ששלחת</b><span className="meta">מתאריך {formatShortDate(sentR.data[0].scheduled_date + "T12:00:00Z")}</span></div><Link className="btn btn--sm btn--quiet" href={`/app/checkin/${sentR.data[0].id}`}>לתשובות</Link></li>}
            </ul>
          </section>

          {protein && <section className="panel" id="protein" aria-labelledby="pr-t">
            <div className="panel-title"><h2 id="pr-t">יומן חלבון</h2>{protein.goal !== null && <span className="meta">היעד היומי: <bdi className="num">{protein.goal}</bdi> גרם</span>}</div>
            <Collection point="measurement"><Protein relationshipId={s.relationshipId} log={protein} /></Collection>
          </section>}
        </div>
      </div>
    </div>
  );
}

function NoRelationship() {
  return (
    <div className="panel empty">
      <h3>החשבון עוד לא מחובר לאור</h3>
      <p>אם התקבלה הזמנה במייל, הקישור שבה מחבר את החשבון. אם הקישור כבר לא עובד, אפשר לבקש מאור הזמנה חדשה.</p>
      <a className="btn btn--primary" href={waLink({ text: "היי אור, החשבון שלי באפליקציה עוד לא מחובר אלייך. אפשר לקבל הזמנה חדשה?" })} rel="noopener" target="_blank"><Icon name="chat" size={18} />לכתוב לאור בוואטסאפ</a>
    </div>
  );
}
