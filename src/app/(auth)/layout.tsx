import Link from "next/link";
import { Wordmark } from "@/components/ui/brand";
import { SignedOut } from "@/components/device/keep";
import "./auth.css";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth">
      <SignedOut />
      <main id="main" className="auth__main stack">
        <Link href="/" aria-label="לדף הבית של אור" className="auth__brand"><Wordmark size={34} /></Link>
        {children}
        <p className="auth__help">צריכים עזרה בכניסה? <a href="https://wa.me/972503501535" rel="noopener" target="_blank">כתבו לאור בוואטסאפ</a></p>
        <Link className="auth__help" href="/accessibility">הצהרת נגישות ודיווח על קושי</Link>
      </main>
    </div>
  );
}
