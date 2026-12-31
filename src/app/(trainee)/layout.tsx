import { requireTrainee, serviceAccess } from "@/lib/session";
import { OnlyThisAccount } from "@/components/device/keep";
import { AboveKeyboard } from "@/components/shell/above-keyboard";
import { LiveScreen } from "@/components/shell/live-screen";
import { otherSideMark } from "@/server/live";
import { TraineeShell } from "@/components/shell/trainee-shell";

export default async function TraineeLayout({ children }: { children: React.ReactNode }) {
  const s = await requireTrainee();
  const [access, mark] = await Promise.all([s.relationshipId ? serviceAccess() : null, otherSideMark()]);
  return <TraineeShell limited={!access?.entitled}><OnlyThisAccount id={s.userId} />{children}<AboveKeyboard /><LiveScreen mark={mark} /></TraineeShell>;
}
