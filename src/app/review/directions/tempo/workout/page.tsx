import { workout } from "@/review/fixtures";
import { WorkoutView } from "../_c/workout-view";

export const metadata = { title: "אימון פעיל · Tempo" };

export default function WorkoutPage() {
  return <WorkoutView workout={workout} />;
}
