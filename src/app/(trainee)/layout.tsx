import { requireTrainee, serviceAccess } from "@/lib/session";
import { OnlyThisAccount } from "@/components/device/keep";
import { TraineeShell } from "@/components/shell/trainee-shell";

export default async function TraineeLayout({ children }: { children: React.ReactNode }) {
  const s = await requireTrainee();
  const access = s.relationshipId ? await serviceAccess() : null;
  return <TraineeShell limited={!access?.entitled}><OnlyThisAccount id={s.userId} />{children}</TraineeShell>;
}
