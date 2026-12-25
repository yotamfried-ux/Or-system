import { expect, it } from "vitest";
import { money, offered, priceEntry, reach, type Offer, type PriceVersion } from "../src/lib/price";

const form = (x: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries({ title: "Basic", price: "590", basis: "month", months: "3", from: "2027-01-10", tier: "basic", offered: "on", included: "", ...x })) f.set(k, v); return f; };
const today = "2027-01-10";

it("reads the price form and names the first wrong field", () => {
  expect(priceEntry(form({ price: "590.5", included: "- ליווי\n\n• צ׳אט " }), today)).toMatchObject({ price_minor: 59050, price_basis: "month", included: ["ליווי", "צ׳אט"], session_count: null, available: true });
  for (const [change, field] of [[{ title: " " }, "title"], [{ price: "5,900" }, "price"], [{ price: "1.234" }, "price"], [{ basis: "" }, "basis"], [{ months: "4" }, "months"],
    [{ tier: "personal", sessions: "0" }, "sessions"], [{ from: "2027-01-09" }, "from"], [{ from: "" }, "from"], [{ included: "x".repeat(201) }, "included"]] as const) {
    expect(priceEntry(form(change), today)).toMatchObject({ ok: false, field });
  }
});
it("keeps sessions only where they belong, and a kind only for a new package", () => {
  expect(priceEntry(form({ sessions: "8" }), today)).toMatchObject({ session_count: null });
  expect(priceEntry(form({ sessions: "8", tier: "group" }), today)).toMatchObject({ session_count: 8 });
  expect(priceEntry(form({}), today)).not.toHaveProperty("tier");
  expect(priceEntry(form({ new: "1" }), today)).toMatchObject({ tier: "basic" });
});
it("chooses the price of the first day, and nothing while a package is closed", () => {
  const v = (id: string) => ({ id }) as PriceVersion;
  const list: Offer[] = [{ plan_id: "a", from: "2027-01-10", offer: v("old") }, { plan_id: "a", from: "2027-02-01", offer: v("new") }, { plan_id: "a", from: "2027-03-01", offer: null }];
  expect(offered(list, "2027-01-31").map((x) => x.id)).toEqual(["old"]);
  expect(offered([...list].reverse(), "2027-02-01").map((x) => x.id)).toEqual(["new"]);
  expect(offered(list, "2027-03-01")).toEqual([]);
  expect(offered(list, "2027-01-09")).toEqual([]);
});
it("says whom a change reaches", () => {
  expect(reach(0, today, today)).toContain("מהיום");
  expect(reach(1, "2027-02-01", today)).toMatch(/מ־1\.2\.2027.*גם בחידוש/);
  expect(reach(12, today, today)).toContain("ל־12 מתאמנים");
  expect(money(59000)).toMatch(/590/); expect(money(59000)).not.toContain("590.00"); expect(money(59050)).toContain("590.50");
});
