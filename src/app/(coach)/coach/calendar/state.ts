import { localDate } from "@/lib/dates";

const stateLabel: Record<string, string> = { planned: "מתוכנן", in_progress: "בביצוע", completed: "בוצע", partial: "חלקי", cancelled: "בוטל" };

/** A workout still marked as planned after its day is over did not happen. Without a program nobody records it, so the coach says. */
export const workoutState = (state: string, at: Date | string, open?: { missed: boolean }) =>
  state !== "planned" ? stateLabel[state] ?? state
    : open?.missed ? "לא התקיים" : localDate(at) >= localDate(new Date()) ? stateLabel.planned : open ? "עוד לא סומן" : "לא בוצע";

/** Where the coach reads what was done, once there is something to read. */
export const recordHref = (relationshipId: string, id: string, state: string) =>
  ["in_progress", "completed", "partial"].includes(state) ? `/coach/clients/${relationshipId}?tab=training&workout=${id}#record` : null;
