import { requireCoach } from "@/lib/session";
import { CoachShell } from "@/components/shell/coach-shell";
import { AboveKeyboard } from "@/components/shell/above-keyboard";
import { LiveScreen } from "@/components/shell/live-screen";
import { otherSideMark } from "@/server/live";
import { MoveRequests } from "@/components/coach/move-requests";

export default async function CoachLayout({ children }: { children: React.ReactNode }) {
  const s = await requireCoach({ passwordChange: true });
  // Temporary password still in use: no navigation into the dashboard until a new password is chosen.
  if (s.mustChangePassword) return <div className="shell shell--first"><main id="main" className="shell__main" tabIndex={-1}>{children}</main></div>;
  const mark = await otherSideMark();
  return <><CoachShell name={s.displayName} owner={s.caps.owner}>{children}</CoachShell><MoveRequests /><AboveKeyboard /><LiveScreen mark={mark} /></>;
}
