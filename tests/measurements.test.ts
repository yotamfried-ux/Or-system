import { describe, expect, it } from "vitest";
import { changeText, dateText, doubt, measurementsDue, neighbours, parsed, refused, TAPE } from "../src/lib/measurements";
import { photoMonth } from "../src/lib/dates";
import { nextOccurrence } from "../src/lib/cadence";

describe("measurementsDue", () => {
  it("asks for both when nothing was ever measured", () => {
    const r = measurementsDue([], "2026-12-05");
    expect(r.map((x) => [x.kind, x.due, x.last])).toEqual([["weight", true, null], ["circumferences", true, null]]);
  });
  it("weight is due after 7 days, circumferences after 30", () => {
    const rows = [{ measured_on: "2026-11-28", weight_kg: 63, circumferences_cm: {} }, { measured_on: "2026-11-10", weight_kg: null, circumferences_cm: { waist: 70 } }];
    const [w, c] = measurementsDue(rows, "2026-12-05");
    expect([w.due, w.daysSince, w.dueOn]).toEqual([true, 7, "2026-12-05"]);
    expect([c.due, c.daysSince, c.dueOn]).toEqual([false, 25, "2026-12-10"]);
  });
  it("is not due the day after a measurement", () => {
    const [w] = measurementsDue([{ measured_on: "2026-12-04", weight_kg: "62.5", circumferences_cm: null }], "2026-12-05");
    expect(w.due).toBe(false);
  });
  it("supports per-plan and per-trainee cadence overrides", () => {
    const rows = [{ measured_on: "2026-11-28", weight_kg: 63, circumferences_cm: { waist: 70 } }];
    const [w, c] = measurementsDue(rows, "2026-12-12", { weightEveryDays: 14, circumferencesEveryDays: 14 });
    expect([w.due, w.cadence, w.dueOn]).toEqual([true, "פעם בשבועיים", "2026-12-12"]);
    expect([c.due, c.cadence, c.dueOn]).toEqual([true, "פעם בשבועיים", "2026-12-12"]);
  });
});

describe("nextOccurrence (coach follow-up date)", () => {
  it("returns a date on or after today", () => {
    const d = nextOccurrence("2026-11-02", "weekly", "2026-12-05");
    expect(d >= "2026-12-05").toBe(true);
  });
});

it("retains each source instruction and table column in the measurement guide",async()=>{
  const {readFileSync}=await import("node:fs");
  const {default:source}=await import("../src/content/measurements.json");
  const rows=readFileSync("docs/specification/client-source/measurement-guide.md","utf8")
    .trim().split(/\r?\n/).slice(1).map(x=>x.replace(/^## /,""));
  const table=rows.findIndex(x=>x.startsWith("|"));
  expect([...source.guide,...source.profile]).toEqual(rows.slice(0,table));
  expect(source.headers).toEqual(rows[table].split("|").slice(1,-1).map(x=>x.trim()));
});

it("shows beside each field only words that the guide itself uses",async()=>{
  const {default:source}=await import("../src/content/measurements.json");
  const text=source.guide.join("\n");
  for(const [key,line] of Object.entries(source.spots)) expect(text,key).toContain(line);
  expect(TAPE.every(m=>m.key in source.spots)).toBe(true);
});

describe("asking before an unusual number", () => {
  const near = { value: 64.5, date: "2026-12-15" };
  it("asks about a slip and about a large change, and not about ordinary weeks", () => {
    expect(doubt("weight", 635, near)).toBe("משקל 635 ק״ג? במדידה ב־15.12.2026 נרשם 64.5 ק״ג.");
    expect(doubt("weight", 635)).toContain("מספר חריג");
    expect(doubt("weight", 72, near)).not.toBeNull();
    expect(doubt("weight", 62.9, near)).toBeNull();
    expect(doubt("weight", 63.5)).toBeNull();
    expect(doubt("waist", 7.1)).not.toBeNull();
    expect(doubt("steps", 9000, { value: 3000, date: "2026-12-15" })).toBeNull();
  });
  it("compares with the measurement before the date, or the first after it", () => {
    const row = (measured_on: string, weight_kg: number | null) => ({ measured_on, weight_kg, steps: null, body_fat_percent: null, circumferences_cm: null });
    const rows = [row("2026-12-20", 64), row("2026-12-10", null), row("2026-12-01", 66)];
    expect(neighbours(rows, "2026-12-20").weight).toEqual({ value: 66, date: "2026-12-01" });
    expect(neighbours(rows, "2026-12-01").weight).toEqual({ value: 64, date: "2026-12-20" });
    expect(neighbours([], "2026-12-01")).toEqual({});
  });
  it("reads numbers as people type them", () => {
    expect([parsed("63,5"), parsed(" "), parsed("8,123", "steps"), parsed("שישים")]).toEqual([63.5, null, 8123, NaN]);
    expect([refused("weight", NaN), refused("steps", 7000.5), refused("bodyFat", 140)].every(Boolean)).toBe(true);
    expect([refused("weight", 62.5), refused("waist", null), refused("steps", 8123)]).toEqual([null, null, null]);
  });
  it("says which way a number went", () => {
    expect([changeText("waist", 74, 75.5), changeText("weight", 65, 64), changeText("weight", 64, 64)]).toEqual(["1.5 ס״מ פחות", "1 ק״ג יותר", "בלי שינוי"]);
    expect(dateText("2026-12-04")).toBe("4.12.2026");
  });
});

it("accepts a photo month up to the current one", () => {
  expect(["2026-12", "2026-11", "2027-01", "2026-13", "1999-01", null, "2026-11-01"].map(m => photoMonth(m, "2026-12-24"))).toEqual(["2026-12", "2026-11", null, null, null, null, null]);
});
