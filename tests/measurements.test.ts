import { describe, expect, it } from "vitest";
import { measurementsDue } from "../src/lib/measurements";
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
