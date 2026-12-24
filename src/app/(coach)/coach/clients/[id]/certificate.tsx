"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Icon } from "@/components/ui/icons";
import { formatShortDate } from "@/lib/dates";
import type { Certificate } from "@/server/clearance";
import { decideCertificate } from "./actions";

export function CertificateReview({ relationshipId, certificate: c, today }: { relationshipId: string; certificate: Certificate; today: string }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [until, setUntil] = useState(c.latest); const [error, setError] = useState("");
  const decide = (approved: boolean) => start(async () => {
    setError("");
    const r = await decideCertificate(relationshipId, c.id, approved, approved ? until : null);
    if (r.ok) router.refresh(); else setError(r.message);
  });
  return (
    <section className="panel stack" id="certificate" aria-labelledby="ce-t">
      <div className="panel-title"><h2 id="ce-t">אישור רפואי</h2><span className="meta">הונפק ב-<bdi className="num">{formatShortDate(c.issued)}</bdi></span></div>
      {c.state === "approved" && <p className="banner banner--ok"><Icon name="check" size={18} /><span>האישור התקבל, בתוקף עד <bdi className="num">{formatShortDate(c.valid_until!)}</bdi>.</span></p>}
      {c.state === "rejected" && <p className="banner banner--info"><Icon name="info" size={18} />האישור הוחזר. אפשר לבקש בהודעה אישור אחר.</p>}
      <a className="btn btn--quiet" style={{ justifySelf: "start" }} href={`/api/v1/health/clearance/${c.id}`} target="_blank" rel="noopener"><Icon name="eye" />צפייה באישור</a>
      {c.state === "pending" && (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); decide(true); }}>
          <div className="field" style={{ maxWidth: 260 }}><label htmlFor="ce-until">בתוקף עד</label>
            <input id="ce-until" type="date" className="input" required min={today} max={c.latest} value={until} disabled={pending} onChange={(e) => setUntil(e.target.value)} />
            <span className="hint">אם הרופא/ה קבע/ה תאריך מוקדם יותר, רושמים אותו.</span></div>
          {error && <p className="banner banner--urgent" role="alert">{error}</p>}
          <div className="row"><button className="btn btn--primary" disabled={pending}>קבלת האישור</button>
            <button type="button" className="btn btn--quiet" disabled={pending} onClick={() => decide(false)}>האישור לא מתאים</button></div>
        </form>
      )}
    </section>
  );
}
