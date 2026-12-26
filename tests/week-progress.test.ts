import { describe, expect, it } from "vitest";
import { sunHeight, wasAway, weekProgress, weekText, type WeekWorkout } from "../src/lib/week-progress";

const start = "2026-12-27", today = "2026-12-30";
const on = (day: string, state = "planned", more: Partial<WeekWorkout> = {}): WeekWorkout => ({ scheduled_at: `${day}T10:00:00Z`, state, open: false, missed: false, ...more });
const count = (all: WeekWorkout[], freezes: { starts_on: string; ends_on: string }[] = []) => { const { planned, done, partial } = weekProgress(all, freezes, start, today); return [planned, done, partial]; };

describe("what counts in a week", () => {
  it("counts completed workouts out of the planned ones, and part of one apart", () => {
    expect(count([on("2026-12-27", "completed"), on("2026-12-28", "partial"), on("2026-12-30"), on("2027-01-01")])).toEqual([4, 1, 1]);
    expect(count([])).toEqual([0, 0, 0]);
  });
  it("keeps a workout of the program that passed without being done", () => expect(count([on("2026-12-28"), on("2027-01-01")])).toEqual([2, 0, 0]));
  it("never counts a cancelled workout", () => expect(count([on("2026-12-28", "cancelled"), on("2027-01-01", "cancelled"), on("2026-12-29", "completed")])).toEqual([1, 1, 0]));
  it("counts a moved workout only where it stands now", () => expect(count([on("2027-01-04"), on("2026-12-29", "completed")])).toEqual([1, 1, 0]));
  it("uses the day in Israel, also on both ends of the week", () => {
    expect(count([on("2026-12-26", "completed", { scheduled_at: "2026-12-26T22:30:00Z" })])).toEqual([1, 1, 0]);
    expect(count([on("2027-01-02", "completed", { scheduled_at: "2027-01-02T22:30:00Z" })])).toEqual([0, 0, 0]);
  });
  it("leaves out a freeze, and still counts what was done in it", () => {
    const freeze = [{ starts_on: "2026-12-28", ends_on: "2027-01-01" }];
    expect(count([on("2026-12-28"), on("2026-12-31"), on("2027-01-01"), on("2026-12-29", "completed")], freeze)).toEqual([2, 1, 0]);
    expect(weekProgress([], freeze, start, today).frozen).toBe(4);
  });
  it("waits for Or with a workout without a program", () => {
    expect(count([on("2026-12-28", "planned", { open: true })])).toEqual([0, 0, 0]);
    expect(count([on("2026-12-31", "planned", { open: true })])).toEqual([1, 0, 0]);
    expect(count([on("2026-12-31", "planned", { open: true, missed: true })])).toEqual([0, 0, 0]);
    expect(count([on("2026-12-28", "completed", { open: true })])).toEqual([1, 1, 0]);
  });
  it("counts a workout that is running", () => expect(count([on("2026-12-30", "in_progress")])).toEqual([1, 0, 0]));
});

describe("the sun and its words", () => {
  it("rises with the week", () => {
    expect(sunHeight({ planned: 0, done: 0, partial: 0 })).toBe(0);
    expect(sunHeight({ planned: 4, done: 2, partial: 1 })).toBe(0.625);
    expect(sunHeight({ planned: 3, done: 3, partial: 0 })).toBe(1);
  });
  it("never blames", () => {
    const say = (planned: number, done: number, partial: number, when: "past" | "now" | "future", frozen = 0) => weekText({ planned, done, partial, frozen }, when);
    expect(say(3, 1, 1, "now")).toEqual({ title: "1 מתוך 3 אימונים הושלמו", note: "ועוד אימון אחד שבוצע חלקית" });
    expect(say(3, 3, 0, "now").title).toBe("כל 3 האימונים הושלמו");
    expect(say(3, 0, 0, "now").title).toBe("3 אימונים מתוכננים");
    expect(say(3, 0, 0, "past").note).toContain("אין צורך להשלים");
    expect(say(0, 0, 0, "now", 7).title).toBe("הקפאה");
    expect(say(3, 0, 2, "now")).toEqual({ title: "2 אימונים בוצעו חלקית", note: "מתוך 3 שתוכננו" });
  });
});

it("greets again after two weeks, and only those who trained before", () => {
  expect(wasAway(null, today)).toBe(false);
  expect(wasAway("2026-12-17T10:00:00Z", today)).toBe(false);
  expect(wasAway("2026-12-16T10:00:00Z", today)).toBe(true);
});
