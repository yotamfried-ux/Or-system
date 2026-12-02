import { program } from "@/review/fixtures";
import { CoachShell } from "../_c/shell";
import { BuilderView } from "../_c/builder-view";

export const metadata = { title: "בניית תוכנית · Tempo" };

export default function BuilderPage() {
  return (
    <CoachShell current="plans">
      <BuilderView program={program} />
    </CoachShell>
  );
}
