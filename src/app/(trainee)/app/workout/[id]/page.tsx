import { isUuid } from "@/lib/uuid";
import {pendingNotice} from "@/server/collection";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadWorkout } from "@/lib/workout/load";
import { requireService } from "@/lib/session";
import { formatDate, formatTime } from "@/lib/dates";
import { StartWorkoutButton } from "../../start-button";
import { WorkoutScreen } from "./workout-screen";
import "./workout.css";

export const metadata = { title: "אימון" };

export default async function WorkoutPage({ params }: { params: Promise<{ id: string }> }) {
  await requireService();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const w = await loadWorkout(id);
  if ("error" in w) notFound();
  if ("notStarted" in w) {
    return (
      <div className="panel stack" style={{ maxWidth: 560, marginInline: "auto", width: "100%" }}>
        <h1 className="display" style={{ fontSize: 30 }}>{w.title}</h1>
        <p className="muted">{formatDate(w.scheduledAt)} · <bdi className="num">{formatTime(w.scheduledAt)}</bdi></p>
        <p>האימון עוד לא התחיל. כשתתחילי, כל התרגילים יופיעו ברשימה אחת והסימונים יישמרו גם בלי חיבור.</p>
        <StartWorkoutButton calendarWorkoutId={id} resume={false} />
        <Link href="/app">חזרה לדף הבית</Link>
      </div>
    );
  }
  return <WorkoutScreen key={w.sessionId} healthNotice={await pendingNotice("health")} initial={w} />;
}
