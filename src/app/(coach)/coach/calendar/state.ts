import { localDate } from "@/lib/dates";

const stateLabel: Record<string, string> = { planned: "מתוכנן", in_progress: "בביצוע", completed: "בוצע", partial: "חלקי", cancelled: "בוטל" };

/** A workout still marked as planned after its day is over did not happen. */
export const workoutState = (state: string, at: Date | string) => state === "planned" && localDate(at) < localDate(new Date()) ? "לא בוצע" : stateLabel[state] ?? state;

/** Where the coach reads what was done, once there is something to read. */
export const recordHref = (relationshipId: string, id: string, state: string) =>
  ["in_progress", "completed", "partial"].includes(state) ? `/coach/clients/${relationshipId}?tab=training&workout=${id}#record` : null;
