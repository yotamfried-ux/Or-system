import Link from "next/link";
import { DataError, must } from "@/lib/supabase/must";
import { redirect } from "next/navigation";
import { requireTrainee } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dayShort, formatDate, formatShortDate, formatTime, localDate, localMidnightUtc, localRangeToUtc, weekRange } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { Ring, Sunrise } from "@/components/ui/brand";
import { StartWorkoutButton } from "./start-button";
import { variant } from "@/lib/variant";
import { TraineeTodayAlt, type TodayData } from "@/components/variants/trainee-today";

export const metadata = { title: "היום" };

type Cal = { id: string; scheduled_at: string; state: string; workout_key: string; assignment_id: string };

export default async function TraineeHome() {
  const s = await requireTrainee();
  if (!s.relationshipId) return <NoRelationship />;
  const supabase = await supabaseServer();
  const ob = must(await supabase.from("onboarding").select("completed_at").eq("relationship_id", s.relationshipId).maybeSingle(), true);
  if (!ob?.completed_at) redirect("/onboarding");

  const week = weekRange();
  const range = localRangeToUtc(week.start, week.end);
  const [calR, upcomingR, checkinsR, lastCoachR, health] = await Promise.all([
    supabase.from("calendar_workouts").select("id, scheduled_at, state, workout_key, assignment_id").eq("relationship_id", s.relationshipId).gte("scheduled_at", range.from).lt("scheduled_at", range.to).order("scheduled_at"),
    supabase.from("calendar_workouts").select("id, scheduled_at, state, workout_key, assignment_id").eq("relationship_id", s.relationshipId).in("state", ["planned", "in_progress"]).gte("scheduled_at", localMidnightUtc(week.today).toISOString()).order("scheduled_at").limit(4),
    supabase.from("checkins").select("id, status, scheduled_date, overdue_at").eq("relationship_id", s.relationshipId).neq("status", "submitted").order("scheduled_at", { ascending: false }).limit(1),
    supabase.from("chat_messages").select("body, created_at, sender_id").eq("relationship_id", s.relationshipId).neq("sender_id", s.userId).order("created_at", { ascending: false }).limit(1),
    supabase.rpc("health_status_v1", { p_relationship_id: s.relationshipId }),
  ]);
  for (const r of [calR, upcomingR, checkinsR, lastCoachR, health]) if (r.error) throw new DataError(r.error.code ?? "unknown");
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
  // health_status_v1 returns { state, declaration_id, expires_on } (or_private.health_status)
  const healthState = (health.data as { state?: string } | null)?.state;

  const v = await variant();
  if (v === "a" || v === "b" || v === "c") {
    const data: TodayData = {
      firstName: firstName(s.displayName), today: week.today, planned, done, partial, healthState: healthState ?? null,
      days: week.days.map((d) => { const items = thisWeek.filter((c) => localDate(c.scheduled_at) === d && c.state !== "cancelled"); return { date: d, count: items.length, ...dayState(items, d, week.today) }; }),
      next: next ? { id: next.id, at: next.scheduled_at, name: nextName ?? "האימון שלך", resume: next.state === "in_progress", isToday } : null,
      later: later.map((c, i) => ({ id: c.id, at: c.scheduled_at, name: names[i + 1] ?? "אימון" })),
      note: lastCoach?.[0]?.body ?? null,
      checkin: checkins?.[0] ? { id: checkins[0].id, overdue: checkins[0].status === "overdue", date: checkins[0].scheduled_date } : null,
    };
    return <TraineeTodayAlt v={v} d={data} />;
  }

  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head">
        <div><p className="meta">{formatDate(new Date())}</p><h1>היי {firstName(s.displayName)}</h1></div>
      </header>

      {(healthState === "declaration_expired" || healthState === "declaration_required") && (
        <p className="banner banner--urgent" role="status"><Icon name="alert" />{healthState === "declaration_required" ? "עוד לא נחתמה הצהרת בריאות." : "הצהרת הבריאות שלך אינה בתוקף."} <Link href="/app/account/health">לחתימה על ההצהרה</Link></p>
      )}

      <div className="th-grid">
        <div className="stack">
        <section className="th-hero" aria-labelledby="next-t">
          {/* Signature horizon: the whole sun sits inside the drawing (no cropped edge). Sun-yellow only when the workout is today ("now"). */}
          <svg className="th-hero__sky" viewBox="0 0 640 170" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">
            <path d="M170 160a150 150 0 0 1 300 0" fill="none" stroke="#fffefb" strokeWidth="2" opacity=".7" />
            <path d="M225 160a95 95 0 0 1 190 0" fill="none" stroke="#fffefb" strokeWidth="2" opacity=".9" />
            <path d="M265 160a55 55 0 0 1 110 0" fill={isToday ? "var(--sun)" : "#fffefb"} />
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
            <div className="panel-title"><h2 id="wk-t">השבוע שלך</h2>
              <Ring value={done} max={Math.max(planned, 1)} size={72} stroke={8} label={<b className="num"><bdi>{done}/{planned}</bdi></b>} />
            </div>
            <ol className="horizon" aria-label="ימי השבוע">
              {week.days.map((d) => {
                const items = thisWeek.filter((c) => localDate(c.scheduled_at) === d && c.state !== "cancelled");
                const st = dayState(items, d, week.today);
                return (
                  <li key={d}>
                    <span className="day">{dayShort(d)}</span>
                    <span className={`mark mark--${st.key}`} aria-hidden="true">{st.key === "done" ? <Icon name="check" size={18} /> : st.key === "today" ? <Sunrise /> : st.key === "rest" ? "—" : null}</span>
                    <span className="state">{st.label}</span>
                  </li>
                );
              })}
            </ol>
            <p className="meta" style={{ marginTop: 12 }}>{partial ? `אימון חלקי נספר כחלקי. ` : ""}ימים בלי אימון הם ימי מנוחה, והם חלק מהתוכנית.</p>
          </section>

          <section className="panel" aria-labelledby="tk-t">
            <div className="panel-title"><h2 id="tk-t">מחכה לך</h2></div>
            <ul className="list">
              {checkins?.[0] ? (
                <li className="th-task"><div><b>שאלון מעקב</b><span className="meta">{checkins[0].status === "overdue" ? "המועד עבר — אפשר עדיין למלא" : `מתאריך ${formatShortDate(checkins[0].scheduled_date + "T12:00:00Z")}`}</span></div><Link className="btn btn--sm btn--quiet" href={`/app/checkin/${checkins[0].id}`}>למילוי</Link></li>
              ) : null}
              <li className="th-task"><div><b>מדידה או תמונות התקדמות</b><span className="meta">משקל, היקפים ותמונות חודשיות</span></div><Link className="btn btn--sm btn--quiet" href="/app/progress">להתקדמות</Link></li>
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

function firstName(n: string | null) { return n?.split(" ")[0] ?? ""; }

async function workoutName(c: Cal) {
  const supabase = await supabaseServer();
  const a = must(await supabase.from("program_assignments").select("program_id, program_version").eq("id", c.assignment_id).single(), true);
  if (!a) return "האימון שלך";
  const v = must(await supabase.from("program_versions").select("workouts").eq("program_id", a.program_id).eq("version", a.program_version).single(), true);
  return (v?.workouts as { key: string; name: string }[] | undefined)?.find((w) => w.key === c.workout_key)?.name ?? "האימון שלך";
}

function NoRelationship() {
  return (
    <div className="panel empty">
      <h3>החשבון עוד לא מחובר לאור</h3>
      <p>אם קיבלת הזמנה במייל, פתחי את הקישור שבה כדי להצטרף. אחרת, פני לאור.</p>
    </div>
  );
}
