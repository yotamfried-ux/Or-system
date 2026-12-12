import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/session";
import { coachClients } from "@/lib/coach";
import { loadThread } from "@/lib/chat";
import { ChatThread } from "@/components/chat/thread";
import { Icon } from "@/components/ui/icons";
import { workoutSuggestions } from "@/lib/suggest-server";
import { SuggestionCard } from "@/components/coach/suggestion-card";

export const metadata = { title: "שיחה" };

export default async function CoachThread({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireCoach();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const c = (await coachClients()).find((x) => x.relationshipId === id);
  if (!c) notFound();
  const [messages, suggestions] = await Promise.all([loadThread(id, s.userId), workoutSuggestions(id, s.userId)]);
  return (
    <div className="stack" style={{ gap: 16, maxWidth: 860, marginInline: "auto", width: "100%" }}>
      <header className="page-head">
        <div><p className="meta"><Link href="/coach/messages">הודעות</Link></p><h1>שיחה עם <bdi>{c.name}</bdi></h1></div>
        <Link className="btn btn--quiet" href={`/coach/clients/${id}`}><Icon name="user" />לפרופיל</Link>
      </header>
      <SuggestionCard items={suggestions} relationshipId={id} />
      <ChatThread relationshipId={id} messages={messages} otherName={c.name.split(" ")[0]} path={`/coach/messages/${id}`} />
    </div>
  );
}
