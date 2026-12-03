import { requireCoach } from "@/lib/session";
import { CoachShell } from "@/components/shell/coach-shell";

export default async function CoachLayout({ children }: { children: React.ReactNode }) {
  const s = await requireCoach();
  return <CoachShell name={s.displayName} owner={s.caps.owner}>{children}</CoachShell>;
}
