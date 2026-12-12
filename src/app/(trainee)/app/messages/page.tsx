import { requireTrainee } from "@/lib/session";
import { loadThread } from "@/lib/chat";
import { ChatThread } from "@/components/chat/thread";

export const metadata = { title: "הודעות" };

export default async function TraineeMessages() {
  const s = await requireTrainee();
  if (!s.relationshipId) return <div className="panel empty"><h3>החשבון עוד לא מחובר לאור</h3></div>;
  const messages = await loadThread(s.relationshipId, s.userId);
  return (
    <div className="stack" style={{ gap: 16, maxWidth: 860, marginInline: "auto", width: "100%" }}>
      <header className="page-head"><div><h1>הודעות עם אור</h1><p>אפשר לשאול, לעדכן ולשלוח הערות על האימונים. במצב חירום רפואי יש לפנות לעזרה רפואית.</p></div></header>
      <ChatThread relationshipId={s.relationshipId} messages={messages} otherName="אור" path="/app/messages" />
    </div>
  );
}
