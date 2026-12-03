import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { coachClients } from "@/lib/coach";
import { loadInbox } from "@/lib/chat";
import { formatShortDate } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";

export const metadata = { title: "הודעות" };

export default async function CoachMessages() {
  const s = await requireCoach();
  const clients = (await coachClients()).filter((c) => c.active);
  const inbox = await loadInbox(clients.map((c) => c.relationshipId), s.userId);
  const rows = clients.map((c) => ({ c, last: inbox.get(c.relationshipId) })).sort((a, b) => (b.last?.createdAt ?? "").localeCompare(a.last?.createdAt ?? ""));
  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head"><div><h1>הודעות</h1><p>שיחה אחת עם כל מתאמנת. ההודעות נשמרות בשרת ומגיעות לשני הצדדים.</p></div></header>
      <section className="panel panel--flush" aria-label="שיחות">
        {rows.length === 0 ? <div className="empty"><Icon name="chat" size={28} /><h3>אין עדיין מתאמנות פעילות</h3></div> : (
          <ul className="list">
            {rows.map(({ c, last }) => (
              <li key={c.relationshipId} style={{ padding: "12px 16px", borderTop: "1px solid var(--line)" }}>
                <Link href={`/coach/messages/${c.relationshipId}`} style={{ display: "grid", gap: 2, color: "var(--ink)", textDecoration: "none", minHeight: 44 }}>
                  <span className="spread"><b><bdi>{c.name}</bdi></b>{last && <span className="meta num">{formatShortDate(last.createdAt)}</span>}</span>
                  <span className="meta" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{last ? `${last.mine ? "את: " : ""}${last.body}` : "אין הודעות עדיין"}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
