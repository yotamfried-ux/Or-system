import Link from "next/link";
import { requireCoach } from "@/lib/session";
import { coachClients } from "@/lib/coach";
import { loadInbox } from "@/lib/chat";
import { formatShortDate } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import "@/components/chat/chat.css";

export const metadata = { title: "הודעות" };

export default async function CoachMessages() {
  const s = await requireCoach();
  const clients = (await coachClients()).filter((c) => c.active);
  const inbox = await loadInbox(clients.map((c) => c.relationshipId), s.userId);
  const rows = clients.map((c) => ({ c, last: inbox.get(c.relationshipId) })).sort((a, b) => (b.last?.createdAt ?? "").localeCompare(a.last?.createdAt ?? ""));
  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head"><div><h1>הודעות</h1><p>שיחה אחת עם כל מתאמן/ת. ההודעות נשמרות בשרת ומגיעות לשני הצדדים.</p></div></header>
      <section className="panel panel--flush" aria-label="שיחות">
        {rows.length === 0 ? <div className="empty"><Icon name="chat" size={28} /><h2>אין עדיין מתאמנים/ות פעילים/ות</h2></div> : (
          <ul className="inbox">
            {rows.map(({ c, last }) => (
              <li key={c.relationshipId}>
                <Link href={`/coach/messages/${c.relationshipId}`} className="inbox__row">
                  <span className="inbox__avatar" aria-hidden="true">{c.name.trim().charAt(0)}</span>
                  <span className="inbox__main">
                    <span className="inbox__top"><b><bdi>{c.name}</bdi></b>{last && <span className="inbox__time num">{formatShortDate(last.createdAt)}</span>}</span>
                    <span className="inbox__last">{last ? <>{last.mine && <span className="inbox__me">אני: </span>}{last.body}</> : "אין הודעות עדיין"}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
