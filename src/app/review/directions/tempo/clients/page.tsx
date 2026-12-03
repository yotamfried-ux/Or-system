import { clients } from "@/review/fixtures";
import { CoachShell } from "../_c/shell";
import { Icon } from "../_c/icons";
import { ClientsView } from "../_c/clients-view";

export const metadata = { title: "הלקוחות שלי · Tempo" };

export default function ClientsPage() {
  const need = clients.filter((c) => ["attention", "checkin", "health"].includes(c.status)).length;
  const ending = clients.filter((c) => c.status === "ending").length;
  return (
    <CoachShell current="clients">
      <header className="t-pagehead">
        <div>
          <p className="t-eyebrow">ניהול לקוחות</p>
          <h1 className="t-display">הלקוחות שלי</h1>
        </div>
        <div className="t-actions">
          <button type="button" className="t-btn t-btn--lime"><Icon name="plus" /> הזמנת לקוחה</button>
          <button type="button" className="t-btn t-btn--outline"><Icon name="download" /> ייצוא רשימה</button>
        </div>
      </header>
      <dl className="t-bignums t-bignums--row">
        <div><dt>בסך הכל</dt><dd><bdi>{clients.length}</bdi></dd></div>
        <div className="is-alert"><dt>דורשות טיפול</dt><dd><bdi>{need}</bdi></dd></div>
        <div><dt>מסתיימות בקרוב</dt><dd><bdi>{ending}</bdi></dd></div>
      </dl>
      <ClientsView clients={clients} />
    </CoachShell>
  );
}
