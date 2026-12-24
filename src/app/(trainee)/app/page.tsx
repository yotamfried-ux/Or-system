import { missingDocuments } from "@/lib/onboarding";
import { preferences } from "@/server/trainee";
import { Guide } from "@/components/guide";
import Link from "next/link";
import { DataError, must } from "@/lib/db/must";
import { redirect } from "next/navigation";
import { requireTrainee, serviceAccess } from "@/lib/session";
import { ServicePending } from "./service-pending";
import { requestDb } from "@/lib/db/server";
import { dayShort, formatDate, formatShortDate, formatTime, localDate, localMidnightUtc, localRangeToUtc, weekRange } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { Sunrise } from "@/components/ui/brand";
import { WeekDial } from "@/components/ui/week-dial";
import { clearanceContext } from "@/server/clearance";
import { callName } from "@/lib/call-name";
import { StartWorkoutButton } from "./start-button";
import {measurementSchedule} from "@/server/measurement-schedule";

export const metadata = { title: "היום" };

type Cal = { id: string; scheduled_at: string; state: string; workout_key: string; assignment_id: string };

export default async function TraineeHome() {
  const s = await requireTrainee();
  if (!s.relationshipId) return <NoRelationship />;
  const storeDb = await requestDb();
  const ob = must(await storeDb.from("onboarding").select("completed_at, preferred_address").eq("relationship_id", s.relationshipId).maybeSingle(), true);
  if (!ob?.completed_at) redirect("/onboarding");
  const name = callName(ob.preferred_address, s.displayName);
  const [due, access, health] = await Promise.all([
    missingDocuments(s.relationshipId),
    serviceAccess(),
    storeDb.rpc("health_status_v1", { p_relationship_id: s.relationshipId }),
  ]);
  if (due.health || due.terms) redirect("/onboarding");
  if (health.error) throw new DataError(health.error.code ?? "unknown");
  const healthState = (health.data as { state?: string } | null)?.state;
  const needsCertificate = healthState==="clearance_required"||healthState==="clearance_expired";
  const canUpload = needsCertificate && !!(await clearanceContext(s.relationshipId));
  const clearanceWarning = (needsCertificate||healthState==="clearance_under_review") && (
    <div className="banner banner--urgent th-clearance" role="status"><Icon name="alert" /><div className="stack-sm">
      <p>{healthState==="clearance_under_review"?"האישור הרפואי התקבל וממתין לבדיקה.":healthState==="clearance_expired"?"תוקף האישור הרפואי פג.":"לפי הצהרת הבריאות נדרש אישור רפואי."} מתחילים להתאמן אחרי שהאישור נבדק.</p>
      {canUpload ? <Link className="btn btn--primary btn--sm" style={{justifySelf:"start"}} href="/app/account#certificate"><Icon name="camera" size={18}/>העלאת האישור</Link>
        : <Link href="/app/account#certificate">למצב האישור בחשבון</Link>}
    </div></div>
  );
  if (!access?.entitled) return <>{clearanceWarning}<ServicePending name={name} /></>;

  const prefs=await preferences(s.relationshipId);
  const week = weekRange();
  const range = localRangeToUtc(week.start, week.end);
  const [calR, upcomingR, checkinsR, lastCoachR, metricsR] = await Promise.all([
    storeDb.from("calendar_workouts").select("id, scheduled_at, state, workout_key, assignment_id").eq("relationship_id", s.relationshipId).gte("scheduled_at", range.from).lt("scheduled_at", range.to).order("scheduled_at"),
    storeDb.from("calendar_workouts").select("id, scheduled_at, state, workout_key, assignment_id").eq("relationship_id", s.relationshipId).in("state", ["planned", "in_progress"]).gte("scheduled_at", localMidnightUtc(week.today).toISOString()).order("scheduled_at").limit(4),
    storeDb.from("checkins").select("id, status, scheduled_date, period_start, overdue_at").eq("relationship_id", s.relationshipId).neq("status", "submitted").order("scheduled_at", { ascending: false }).limit(12),
    storeDb.from("chat_messages").select("body, created_at, sender_id").eq("relationship_id", s.relationshipId).neq("sender_id", s.userId).order("created_at", { ascending: false }).limit(1),
    measurementSchedule(s.relationshipId),
  ]);
  for (const r of [calR, upcomingR, checkinsR, lastCoachR]) if (r.error) throw new DataError(r.error.code ?? "unknown");
  const dueMeasures = metricsR.filter((d) => d.due && !d.quiet);
  const cal = calR.data, upcoming = upcomingR.data, checkins = checkinsR.data, lastCoach = lastCoachR.data;
  const thisWeek = ((cal ?? []) as Cal[]).filter((c) => week.days.includes(localDate(c.scheduled_at)));
  const planned = thisWeek.filter((c) => c.state !== "cancelled").length;
  const done = thisWeek.filter((c) => c.state === "completed").length;
  const partial = thisWeek.filter((c) => c.state === "partial").length;
  const next = (upcoming as Cal[] | null)?.[0] ?? null;
  const later = ((upcoming as Cal[] | null) ?? []).slice(1);
  const names = await Promise.all([next, ...later].map((c) => (c ? workoutName(c) : Promise.resolve(null))));
  const nextName = names[0];
  const isToday = !!next && localDate(next.scheduled_at) === week.today;
  const dayStates = week.days.map((d) => ({ date: d, ...dayState(thisWeek.filter((c) => localDate(c.scheduled_at) === d && c.state !== "cancelled"), d, week.today) }));

  return (
    <div className="stack" style={{ gap: 20 }}>
      {prefs && !prefs.tour_seen && <Guide tier={prefs.tier} name={name} start={prefs.welcome_seen?"tour":"welcome"}/>}
      <header className="page-head">
        <div><p className="meta">{formatDate(new Date())}</p><h1>היי {name}</h1></div>
      </header>

      {clearanceWarning}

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
              <span className={`chip ${isToday ? "chip--now" : "chip--schedule"}`} style={{ justifySelf: "start" }}><Sunrise size={16} />{isToday ? "האימון של היום" : `האימון הבא · ${formatDate(next.scheduled_at, { weekday: "long" })}`}</span>
              <h2 id="next-t" className="display">{nextName}</h2>
              <p className="th-hero__meta"><Icon name="clock" size={18} />{!isToday && <span>{formatShortDate(next.scheduled_at)} ·</span>}<span className="num"><bdi>{formatTime(next.scheduled_at)}</bdi></span></p>
              {lastCoach?.[0] && <p className="th-note"><Icon name="chat" size={18} /><span><b>מאור:</b> {lastCoach[0].body}</span></p>}
              <StartWorkoutButton calendarWorkoutId={next.id} resume={next.state === "in_progress"} />
            </>
          ) : (
            <div className="stack-sm"><h2 id="next-t" className="display">אין אימון מתוכנן כרגע</h2><p>כשאור תשבץ אימון, הוא יופיע כאן. אפשר לכתוב לה <Link href="/app/messages">בהודעות</Link>.</p></div>
          )}
        </section>

        <section className="panel" aria-labelledby="later-t">
          <div className="panel-title"><h2 id="later-t">בהמשך</h2><Link className="meta" href="/app/calendar">ללוח המלא</Link></div>
          {later.length === 0 ? <p className="muted">אין עוד אימונים משובצים. אור משבצת את הבאים בלוח.</p> : (
            <ul className="th-later">
              {later.map((c, i) => (
                <li key={c.id}>
                  <span className="th-later__day"><b>{formatDate(c.scheduled_at, { weekday: "long" })}</b><span className="num">{formatShortDate(c.scheduled_at)}</span></span>
                  <span className="th-later__what">{names[i + 1]}</span>
                  <span className="num th-later__time"><bdi>{formatTime(c.scheduled_at)}</bdi></span>
                </li>
              ))}
            </ul>
          )}
        </section>
        </div>

        <div className="stack">
          <section className="panel" aria-labelledby="wk-t">
            <div className="panel-title"><h2 id="wk-t">השבוע שלך</h2><Link className="meta" href="/app/calendar">ללוח</Link></div>
            <div className="th-week">
            <WeekDial days={dayStates} done={done} planned={planned} partial={partial} size={156} />
            <ol className="horizon" aria-label="ימי השבוע">
              {dayStates.map((st) => (
                <li key={st.date}>
                  <span className="day">{dayShort(st.date)}</span>
                  <span className={`mark mark--${st.key}`} aria-hidden="true">{st.key === "done" ? <Icon name="check" size={18} /> : st.key === "today" ? <Sunrise /> : st.key === "rest" ? "—" : null}</span>
                  <span className="state">{st.label}</span>
                </li>
              ))}
            </ol>
            </div>
            <p className="meta" style={{ marginTop: 12 }}>{partial ? `אימון חלקי נספר כחלקי. ` : ""}ימים בלי אימון הם ימי מנוחה, והם חלק מהתוכנית.</p>
          </section>

          <section className="panel" id="checkins" aria-labelledby="tk-t">
            <div className="panel-title"><h2 id="tk-t">מחכה לך</h2></div>
            <ul className="list">
              {checkins?.map(checkin=>(
                <li key={checkin.id} className="th-task"><div><b>שאלון מעקב {(Date.parse(checkin.scheduled_date)-Date.parse(checkin.period_start))/86400000===7?"שבועי":(Date.parse(checkin.scheduled_date)-Date.parse(checkin.period_start))/86400000>=28?"חודשי":""}</b><span className="meta">{checkin.status === "overdue" ? "המועד עבר — אפשר עדיין למלא" : `מתאריך ${formatShortDate(checkin.scheduled_date + "T12:00:00Z")}`}</span></div><Link className="btn btn--sm btn--quiet" href={`/app/checkin/${checkin.id}`}>למילוי</Link></li>
              ))}
              {dueMeasures.length > 0 && <li className="th-task"><div><b>הגיע הזמן למדוד {dueMeasures.map((d) => d.label).join(" ו")}</b><span className="meta">{dueMeasures.map((d) => `${d.label} ${d.cadence}`).join(" · ")}</span></div><Link className="btn btn--sm btn--quiet" href="/app/progress">למדידה</Link></li>}
              {!checkins?.[0] && dueMeasures.length === 0 && <li className="th-task"><div><b>אין משימות פתוחות</b><span className="meta">שאלון המעקב והמדידות מעודכנים.</span></div></li>}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

function dayState(items: Cal[], d: string, today: string) {
  // N02: partial is always visible as partial; a day is "done" only when every workout was completed.
  const n = items.length, c = items.filter((x) => x.state === "completed").length, p = items.filter((x) => x.state === "partial").length;
  const tally = [c ? `${c} בוצע` : null, p ? `${p} חלקי` : null].filter(Boolean).join(" · ");
  if (!n) return { key: "rest", label: "מנוחה" };
  if (d === today && c + p < n) return { key: "today", label: tally ? `היום · ${tally}` : "היום" };
  if (c === n) return { key: "done", label: "בוצע" };
  if (c + p > 0) return { key: "partial", label: tally };
  if (d < today) return { key: "missed", label: "לא בוצע" };
  return { key: "planned", label: "מתוכנן" };
}

async function workoutName(c: Cal) {
  const storeDb = await requestDb();
  const a = must(await storeDb.from("program_assignments").select("program_id, program_version").eq("id", c.assignment_id).single(), true);
  if (!a) return "האימון שלך";
  const v = must(await storeDb.from("program_versions").select("workouts").eq("program_id", a.program_id).eq("version", a.program_version).single(), true);
  return (v?.workouts as { key: string; name: string }[] | undefined)?.find((w) => w.key === c.workout_key)?.name ?? "האימון שלך";
}

function NoRelationship() {
  return (
    <div className="panel empty">
      <h3>החשבון עוד לא מחובר לאור</h3>
      <p>אם התקבלה הזמנה במייל, הקישור שבה מחבר את החשבון. אחרת, אפשר לפנות לאור.</p>
    </div>
  );
}
