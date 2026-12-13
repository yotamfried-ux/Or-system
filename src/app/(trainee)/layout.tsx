import { requireTrainee, serviceAccess } from "@/lib/session";
import { TraineeShell } from "@/components/shell/trainee-shell";

export default async function TraineeLayout({ children }: { children: React.ReactNode }) {
  const s = await requireTrainee();
  const access = s.relationshipId ? await serviceAccess() : null;
  return <TraineeShell limited={!access?.entitled}>{children}</TraineeShell>;
}
