import { isUuid } from "@/lib/uuid";
import Link from "next/link";
import { PageTitle } from "@/components/ui/page-title";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/session";
import { coachClientById } from "@/lib/coach";
import { loadAttached, loadThread, type ThreadQuery } from "@/lib/chat";
import { ChatThread } from "@/components/chat/thread";
import { Icon } from "@/components/ui/icons";
import { workoutSuggestions } from "@/lib/suggest-server";
import { asUser } from "@/server/trainee";
import { formatDate, workoutTime } from "@/lib/dates";
import { workoutName } from "@/server/coach-training";
import { SuggestionCard } from "@/components/coach/suggestion-card";

export const metadata = { title: "שיחה" };

const nextWorkout = (id: string) => asUser(async (db) => (await db.query<{ name: string; at: Date }>(`
  select ${workoutName("a", "c")} as name,c.scheduled_at as at from public.calendar_workouts c left join public.program_assignments a on a.id=c.assignment_id
  where c.relationship_id=$1 and c.state='planned' and c.scheduled_at>now() order by c.scheduled_at,c.id limit 1`, [id])).rows[0]);

export default async function CoachThread({ params,searchParams }: { searchParams:Promise<ThreadQuery>; params: Promise<{ id: string }> }) {
  const s = await requireCoach();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const c = await coachClientById(id);
  if (!c) notFound();
  const query = await searchParams;
  const [next, messages, suggestions, attached] = await Promise.all([nextWorkout(id), loadThread(id, s.userId, query), workoutSuggestions(id, s.userId), loadAttached(id, query)]);
  return (
    <div className="stack" style={{ gap: 12, maxWidth: 860, marginInline: "auto", width: "100%" }}>
      <header className="page-head">
        <div><PageTitle parent="/coach/messages">שיחה עם <bdi>{c.name}</bdi></PageTitle>{next && <p className="meta">האימון הבא: <Link href={`/coach/clients/${id}?tab=training`}><bdi>{next.name}</bdi>, {formatDate(next.at, { weekday: "short", day: "numeric", month: "numeric" })} <bdi className="num">{workoutTime(next.at)}</bdi></Link></p>}</div>
        <Link className="btn btn--quiet" href={`/coach/clients/${id}`}><Icon name="user" />לפרופיל</Link>
      </header>
      <SuggestionCard items={suggestions} relationshipId={id} />
      <ChatThread key={attached.map((x) => x.id).join()} attached={attached} relationshipId={id} {...messages} otherName={c.name.split(" ")[0]} path={`/coach/messages/${id}`} />
    </div>
  );
}
