import { isUuid } from "@/lib/uuid";
import {pendingNotice} from "@/server/collection";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadWorkout } from "@/lib/workout/load";
import { requireService } from "@/lib/session";
import { requestIdentity } from "@/server/auth";
import { lengthText } from "@/lib/calendar";
import { formatDate, workoutTime } from "@/lib/dates";
import { readPage } from "@/server/trainee";
import { workoutSummary } from "@/server/workout-summary";
import { PageTitle } from "@/components/ui/page-title";
import { StartWorkoutButton } from "../../start-button";
import { WorkoutScreen } from "./workout-screen";
import "./workout.css";

export const metadata = { title: "אימון" };

export default async function WorkoutPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireService();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const w = await loadWorkout(id);
  if ("error" in w) notFound();
  if ("notStarted" in w) {
    return (
      <div className="panel stack" style={{ maxWidth: 560, marginInline: "auto", width: "100%" }}>
        <PageTitle parent="/app">{w.title}</PageTitle>
        <p className="muted">{formatDate(w.scheduledAt)} · <bdi className="num">{workoutTime(w.scheduledAt)}</bdi></p>
        {w.open ? <><p>{w.state === "completed" ? "האימון התקיים." : w.state === "cancelled" ? "האימון בוטל." : `האימון נמשך ${lengthText(w.minutes)}. האימון בהובלת אור, ולכן אין מה להפעיל כאן.`}</p><Link href="/app/program">לתוכנית</Link></> : <>
        <p>האימון עוד לא התחיל. אחרי ההתחלה כל התרגילים מופיעים ברשימה אחת, והסימונים נשמרים גם בלי חיבור.</p>
        <StartWorkoutButton calendarWorkoutId={id} resume={false} /></>}
      </div>
    );
  }
  const { auth } = await requestIdentity();
  const [{ data: { user } }, [healthNotice, chatNotice, saved]] = await Promise.all([auth.getUser(),
    readPage(() => Promise.all([pendingNotice("health"), pendingNotice("chat"), w.state === "active" ? null : workoutSummary(w, s.relationshipId!)]))]);
  return <WorkoutScreen key={w.sessionId} healthNotice={healthNotice} chatNotice={chatNotice} relationshipId={s.relationshipId!} initial={w} saved={saved}
    account={s.userId} until={user ? +user.not_after : 0} />;
}
