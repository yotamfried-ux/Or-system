import { describe, expect, it } from "vitest";
import { followupEntry } from "../src/lib/followup-entry";
import { contactProblem } from "../src/lib/contact-details";

const form = (values: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(values)) f.set(k, v); return f; };

describe("a refused value is named by its field", () => {
  it("follow-up schedule", () => {
    const good = { date: "2026-12-24", hour: "08:00", cadence: "fortnightly" };
    expect(followupEntry(form(good))).toEqual({ date: "2026-12-24", hour: "08:00", cadence: "fortnightly", enabled: false });
    expect(followupEntry(form({ ...good, enabled: "on" }))).toMatchObject({ enabled: true });
    for (const date of ["", "1999-12-31", "2101-01-01", "2026-02-30", "20260-01-01"]) expect(followupEntry(form({ ...good, date })), date).toMatchObject({ ok: false, field: "date" });
    expect(followupEntry(form({ ...good, hour: "24:00" }))).toMatchObject({ field: "hour" });
    expect(followupEntry(form({ ...good, cadence: "daily" }))).toMatchObject({ field: "cadence" });
  });

  const contact = { full_name: "דנה", email: "a@b.co", phone: "+972501234567", city: "חיפה" };
  it("contact details", () => {
    expect(contactProblem(contact)).toBeNull();
    expect(contactProblem({ ...contact, email: "", phone: "", city: "" })).toBeNull();
    for (const [field, value] of [["full_name", " "], ["full_name", "א".repeat(201)], ["email", "a@b"], ["phone", "abc"], ["city", "א".repeat(201)]] as const)
      expect(contactProblem({ ...contact, [field]: value })?.field).toBe(field);
  });
});
