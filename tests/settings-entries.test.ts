import { describe, expect, it } from "vitest";
import { followupEntry } from "../src/lib/followup-entry";
import { landingProblem } from "../src/lib/landing-entry";
import { contactProblem } from "../src/lib/contact-details";
import { readBooking } from "../src/lib/booking-settings";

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

  const page = { "hero.title": "כותרת", "order.about": "1", "order.services": "2", "order.plans": "0", "order.gallery": "3" };
  const image = "landing/00000000-0000-4000-8000-000000000001.jpg";
  it("landing page accepts a full and an empty form", () => {
    expect(landingProblem(form(page))).toBeNull();
    expect(landingProblem(form({ ...page, "contact.phone": "+972 50-1234567", "contact.email": "a@b.co", "contact.instagram": "or.fit_1", plan0: "premium-3m", object0: image, alt0: "תמונה", object2: image, alt2: "גלריה" }))).toBeNull();
  });
  it.each([["hero.title", ""], ["about.body", "<b>"], ["contact.phone", "abc"], ["contact.email", "a@b"], ["contact.instagram", "@or"], ["order.gallery", "2"],
    ["plan0", "Premium"], ["object0", "x.jpg"]])("landing page names %s", (field, value) => {
    expect(landingProblem(form({ ...page, [field]: value }))?.field).toBe(field);
  });
  it("landing page names what is missing beside a filled field", () => {
    expect(landingProblem(form({ ...page, note3: "x" }))?.field).toBe("plan3");
    expect(landingProblem(form({ ...page, plan0: "a1", plan1: "a1" }))?.field).toBe("plan1");
    expect(landingProblem(form({ ...page, object0: image }))?.field).toBe("alt0");
    expect(landingProblem(form({ ...page, alt0: "תיאור" }))?.field).toBe("object0");
    expect(landingProblem(form({ ...page, object3: image, alt3: "x" }))?.field).toBe("object3");
  });

  const booking = { "personal.schedule": "any", "online.schedule": "any", "group.schedule": "limited" };
  it.each([["group.day0", "12:00-11:00"], ["group.day6", "1,2,3,4,5,6,7"], ["dates", "2028-02-31"], ["group.capacity", "0"], ["personal.horizon_days", "731"], ["online.schedule", ""]])(
    "booking policy names %s", (field, value) => {
      expect(() => readBooking(form({ ...booking, [field]: value }), {})).toThrow(expect.objectContaining({ field }));
    });

  const contact = { full_name: "דנה", email: "a@b.co", phone: "+972501234567", city: "חיפה" };
  it("contact details", () => {
    expect(contactProblem(contact)).toBeNull();
    expect(contactProblem({ ...contact, email: "", phone: "", city: "" })).toBeNull();
    for (const [field, value] of [["full_name", " "], ["full_name", "א".repeat(201)], ["email", "a@b"], ["phone", "abc"], ["city", "א".repeat(201)]] as const)
      expect(contactProblem({ ...contact, [field]: value })?.field).toBe(field);
  });
});
