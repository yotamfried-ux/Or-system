import { describe, expect, it } from "vitest";
import { safeNext } from "../src/lib/auth/next";

describe("safeNext", () => {
  it("keeps same-area paths", () => {
    expect(safeNext("/app/progress", "trainee")).toBe("/app/progress");
    expect(safeNext("/onboarding", "trainee")).toBe("/onboarding");
    expect(safeNext("/join?token=" + "a".repeat(64), "trainee")).toBe("/join?token=" + "a".repeat(64));
    expect(safeNext("/coach/clients", "coach")).toBe("/coach/clients");
  });
  it("never sends a trainee into the coach area or a coach into the trainee area", () => {
    expect(safeNext("/coach", "trainee")).toBe("/app");
    expect(safeNext("/coach/account", "trainee")).toBe("/app");
    expect(safeNext("/app", "coach")).toBe("/coach");
    expect(safeNext("/coaching", "coach")).toBe("/coach");
  });
  it("rejects open redirects and path tricks", () => {
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "/app\\..\\coach", "/%2f%2fevil.example",
      "/app/%2e%2e/coach", "/app/../coach", "javascript:alert(1)", "/app\n/x", " /app", "/app%5c", "", null, undefined, 42, "/" + "a".repeat(600)]) {
      expect(safeNext(bad, "trainee")).toBe("/app");
    }
  });
});
