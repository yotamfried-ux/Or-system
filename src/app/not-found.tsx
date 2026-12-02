import Link from "next/link";
import { Wordmark } from "@/components/ui/brand";
import { Icon } from "@/components/ui/icons";

export const metadata = { title: "העמוד לא נמצא · אור", robots: { index: false } };

/** Branded Hebrew 404. Links back to a safe start; the session decides where /login leads. */
export default function NotFound() {
  return (
    <main id="main" className="nf">
      <Link href="/" aria-label="אור, לדף הבית"><Wordmark size={34} /></Link>
      <svg className="nf__arc" viewBox="0 0 320 120" aria-hidden="true" focusable="false">
        <path d="M20 112a140 140 0 0 1 280 0" fill="none" stroke="var(--line-strong)" strokeWidth="2" strokeDasharray="4 8" />
        <path d="M110 112a50 50 0 0 1 100 0" fill="var(--sun)" />
        <path d="M8 113h304" stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      <h1 className="display">העמוד הזה לא נמצא</h1>
      <p className="muted">ייתכן שהקישור ישן או שנפלה בו טעות. אפשר לחזור להתחלה ולהמשיך משם.</p>
      <div className="row" style={{ justifyContent: "center" }}>
        <Link className="btn btn--primary" href="/login"><Icon name="arrow" />לכניסה לחשבון</Link>
        <Link className="btn btn--quiet" href="/">לדף הבית של אור</Link>
      </div>
    </main>
  );
}
