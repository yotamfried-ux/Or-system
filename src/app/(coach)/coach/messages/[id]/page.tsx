import { isUuid } from "@/lib/uuid";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/session";
import { coachClientById } from "@/lib/coach";
import { loadThread, type ThreadQuery } from "@/lib/chat";
import { ChatThread } from "@/components/chat/thread";
import { Icon } from "@/components/ui/icons";
import { workoutSuggestions } from "@/lib/suggest-server";
import { SuggestionCard } from "@/components/coach/suggestion-card";

export const metadata = { title: "שיחה" };

export default async function CoachThread({ params,searchParams }: { searchParams:Promise<ThreadQuery>; params: Promise<{ id: string }> }) {
  const s = await requireCoach();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const c = await coachClientById(id);
  if (!c) notFound();
  const [messages, suggestions] = await Promise.all([searchParams.then(query => loadThread(id, s.userId, query)), workoutSuggestions(id, s.userId)]);
  return (
    <div className="stack" style={{ gap: 16, maxWidth: 860, marginInline: "auto", width: "100%" }}>
      <header className="page-head">
        <div><p className="meta"><Link href="/coach/messages">הודעות</Link></p><h1>שיחה עם <bdi>{c.name}</bdi></h1></div>
        <Link className="btn btn--quiet" href={`/coach/clients/${id}`}><Icon name="user" />לפרופיל</Link>
      </header>
      <SuggestionCard items={suggestions} relationshipId={id} />
      <ChatThread relationshipId={id} {...messages} otherName={c.name.split(" ")[0]} path={`/coach/messages/${id}`} />
    </div>
  );
}
