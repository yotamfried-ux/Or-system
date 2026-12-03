import { requireTrainee } from "@/lib/session";
import { TraineeShell } from "@/components/shell/trainee-shell";

export default async function TraineeLayout({ children }: { children: React.ReactNode }) {
  await requireTrainee();
  return <TraineeShell>{children}</TraineeShell>;
}
