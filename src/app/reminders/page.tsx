import Link from "next/link";
import { Wordmark } from "@/components/ui/brand";
import { TurnOff } from "./turn-off";
import "../(auth)/auth.css";

export const metadata = { title: "תזכורות במייל", robots: { index: false } };

/** Reached from the link at the bottom of a reminder. Nobody is signed in here, and nothing about the person is shown. */
export default function Reminders() {
  return (
    <div className="auth">
      <main id="main" className="auth__main stack">
        <Link href="/" aria-label="לדף הבית של אור" className="auth__brand"><Wordmark size={34} /></Link>
        <section className="panel stack" aria-labelledby="rm-t"><h1 id="rm-t" style={{ fontSize: 26 }}>תזכורות במייל</h1><TurnOff /></section>
      </main>
    </div>
  );
}
