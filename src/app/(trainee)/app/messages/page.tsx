import {pendingNotice} from "@/server/collection";
import { requireService } from "@/lib/session";
import { loadAttached, loadThread, type ThreadQuery } from "@/lib/chat";
import { ChatThread } from "@/components/chat/thread";

export const metadata = { title: "הודעות" };

export default async function TraineeMessages({searchParams}:{searchParams:Promise<ThreadQuery>}) {
  const s = await requireService();
  if (!s.relationshipId) return <div className="panel empty"><h3>החשבון עוד לא מחובר לאור</h3></div>;
  const query = await searchParams;
  const [messages, attached] = await Promise.all([loadThread(s.relationshipId, s.userId, query), loadAttached(s.relationshipId, query)]);
  return (
    <div className="stack" style={{ gap: 16, maxWidth: 860, marginInline: "auto", width: "100%" }}>
      <header className="page-head"><div><h1>הודעות עם אור</h1><p>אפשר לשאול, לעדכן ולשלוח הערות על האימונים. במצב חירום רפואי יש לפנות לעזרה רפואית.</p></div></header>
      <ChatThread key={attached.map((x) => x.id).join()} attached={attached} notice={await pendingNotice("chat")} relationshipId={s.relationshipId} {...messages} otherName="אור" path="/app/messages" />
    </div>
  );
}
