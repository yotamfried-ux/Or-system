import Link from "next/link";
import { DataError, must } from "@/lib/supabase/must";
import { redirect } from "next/navigation";
import { requireTrainee } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dayShort, formatDate, formatTime, localDate, localMidnightUtc, localRangeToUtc, weekRange } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import { Ring, Sunrise } from "@/components/ui/brand";
import { StartWorkoutButton } from "./start-button";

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
    supabase.from("calendar_workouts").select("id, scheduled_at, state, workout_key, assignment_id").eq("relationship_id", s.relationshipId).in("state", ["planned", "in_progress"]).gte("scheduled_at", localMidnightUtc(week.today).toISOString()).order("scheduled_at").limit(1),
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
  const nextName = next ? await workoutName(next) : null;
  const healthState = (health.data as { declaration?: { state?: string } } | null)?.declaration?.state;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head">
        <div><p className="meta">{formatDate(new Date())}</p><h1>היי {firstName(s.displayName)}</h1></div>
      </header>

      {healthState === "expired" && (
        <p className="banner banner--urgent" role="status"><Icon name="alert" />הצהרת הבריאות שלך אינה בתוקף. <Link href="/app/account/health">לחידוש ההצהרה</Link></p>
      )}

      <div className="th-grid">
        <section className="th-hero" aria-labelledby="next-t">
          <svg className="th-hero__arc" viewBox="0 0 400 220" aria-hidden="true"><path d="M20 220a180 180 0 0 1 360 0" fill="#fffefb" opacity=".55" /><path d="M80 220a120 120 0 0 1 240 0" fill="none" stroke="#fffefb" strokeWidth="2" opacity=".8" /></svg>
          {next ? (
            <>
              <span className="chip chip--now" style={{ justifySelf: "start" }}><Sunrise size={16} />{localDate(next.scheduled_at) === week.today ? "האימון של היום" : `האימון הבא · ${formatDate(next.scheduled_at, { weekday: "long" })}`}</span>
              <h2 id="next-t" className="display">{nextName}</h2>
              <p className="th-hero__meta"><Icon name="clock" size={18} /><span className="num"><bdi>{formatTime(next.scheduled_at)}</bdi></span></p>
              {lastCoach?.[0] && <p className="th-note"><Icon name="chat" size={18} /><span><b>מאור:</b> {lastCoach[0].body}</span></p>}
              <StartWorkoutButton calendarWorkoutId={next.id} resume={next.state === "in_progress"} />
            </>
          ) : (
            <div className="stack-sm"><h2 id="next-t" className="display">אין אימון מתוכנן כרגע</h2><p>כשאור תשבץ אימון, הוא יופיע כאן. אפשר לכתוב לה <Link href="/app/messages">בהודעות</Link>.</p></div>
          )}
        </section>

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
                <li className="th-task"><div><b>שאלון מעקב</b><span className="meta">{checkins[0].status === "overdue" ? "המועד עבר — אפשר עדיין למלא" : `מתאריך ${checkins[0].scheduled_date}`}</span></div><Link className="btn btn--sm btn--quiet" href={`/app/checkin/${checkins[0].id}`}>למילוי</Link></li>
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
