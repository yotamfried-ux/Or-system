import { describe, expect, it } from "vitest";
import { detectSignals, suggestEdits } from "../src/lib/suggest";

const at = "2026-12-04T10:00:00Z";
describe("rule-based workout suggestions", () => {
  it("detects knee pain from a chat message", () => {
    const [s] = detectSignals([{ body: "היי אור, הברך כואבת לי אחרי הסקוואט אתמול", at, source: "chat" }]);
    expect([s.kind, s.area]).toEqual(["pain", "ברך"]);
  });
  it("detects difficulty without pain", () => {
    const [s] = detectSignals([{ body: "המשקל בלחיצת כתפיים כבד מדי, לא מצליחה לסיים", at, source: "chat" }]);
    expect([s.kind, s.area]).toEqual(["difficulty", "כתף"]);
  });
  it("ignores ordinary messages", () => {
    expect(detectSignals([{ body: "סיימתי את האימון, היה מעולה!", at, source: "chat" }])).toEqual([]);
  });
  it("a pain report always counts, and suggests approved alternatives in that body area", () => {
    const sig = detectSignals([{ body: "כאב בברך בירידה", at, source: "pain_report" }]);
    const [s] = suggestEdits(sig, [{ id: "1", name: "סקוואט עם מוט", category: "רגליים", alternatives: [{ id: "2", name: "סקוואט גביע" }] }, { id: "3", name: "חתירה", category: "גב", alternatives: [{ id: "4", name: "פולי" }] }]);
    expect(s.swaps).toEqual([{ from: "סקוואט עם מוט", to: "סקוואט גביע" }]);
  });
});
