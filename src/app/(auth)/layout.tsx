import Link from "next/link";
import { Wordmark } from "@/components/ui/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: "32px 16px" }}>
      <main id="main" style={{ width: "100%", maxWidth: 420 }} className="stack">
        <Link href="/" aria-label="לדף הבית של אור" style={{ textDecoration: "none", justifySelf: "start" }}><Wordmark size={34} /></Link>
        {children}
      </main>
    </div>
  );
}
