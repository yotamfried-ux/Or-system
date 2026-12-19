import Link from "next/link";
import { Wordmark } from "@/components/ui/brand";
import "./auth.css";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth">
      <main id="main" className="auth__main stack">
        <Link href="/" aria-label="לדף הבית של אור" className="auth__brand"><Wordmark size={34} /></Link>
        {children}
        <p className="auth__help">צריכים עזרה בכניסה? <a href="https://wa.me/972503501535" rel="noopener" target="_blank">כתבו לאור בוואטסאפ</a></p>
      </main>
      <footer className="auth__foot">
        <nav aria-label="מידע משפטי">
          <Link href="/privacy">פרטיות</Link>
          <Link href="/terms">תנאי שימוש</Link>
          <Link href="/accessibility">נגישות</Link>
        </nav>
      </footer>
    </div>
  );
}
