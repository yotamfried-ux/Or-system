import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { sql } from "./fixtures";
import { WHATSAPP, WA_MESSAGES } from "../../src/content/business";
import * as L from "../../src/content/landing-2026-12-12";

// Or's Dec 12 landing (authoritative): ten sections in order, flip cards, questionnaire question 4 → contextual
// WhatsApp, the exact nine FAQ items, the ONLINE details page. WhatsApp links are only opened by the visitor.
const EV = process.env.EVIDENCE_DIR;
const shot = async (page: Page, name: string, el?: string) => {
  if (!EV) return;
  mkdirSync(EV, { recursive: true });
  const path = `${EV}/${name}-${test.info().project.name}.png`;
  if (el) await page.locator(el).screenshot({ path }); else await page.screenshot({ path, fullPage: true });
};
const decode = (href: string | null) => {
  const u = new URL(href ?? "");
  return { host: u.host, path: u.pathname, text: u.searchParams.get("text") ?? "" };
};

test.beforeEach(() => {
  test.skip(sql(`select count(*) from landing_state where live_version_id is not null`) === "0", "landing not published in this stack");
});

test.use({ contextOptions: { reducedMotion: "reduce" } });

test("landing: ten sections in Or's order, no testimonials, exact FAQ, canonical WhatsApp", async ({ page }) => {
  await page.goto("/");
  const order = await page.locator("main > section").evaluateAll((els) => els.map((e) => e.className.split(" ")[0]));
  const expected = ["lp-hero", "lp-motiv", "lp-myths", "lp-about2", "lp-svc", "lp-fit", ...(L.testimonials.length ? ["lp-quotes"] : []), "lp-quiz", "lp-faq2", "lp-final"];
  expect(order).toEqual(expected);
  await expect(page.locator(".lp-quotes")).toHaveCount(L.testimonials.length ? 1 : 0);
  await expect(page.getByRole("heading", { level: 2, name: "נעים להכיר, אני אור." })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "הצעד הראשון הוא מילה אחת." })).toBeVisible();
  await expect(page.locator(".lp-myths li")).toHaveCount(3);
  await expect(page.locator(".lp-fit__yes li")).toHaveCount(6);
  await expect(page.locator(".lp-fit__no li")).toHaveCount(3);

  // FAQ: the nine exact questions and answers, as an accessible disclosure list.
  const faq = page.locator(".lp-faq2 details");
  await expect(faq).toHaveCount(9);
  for (const [i, [q, a]] of L.faq.items.entries()) {
    await expect(faq.nth(i).locator("summary")).toHaveText(q);
    await faq.nth(i).locator("summary").click();
    await expect(faq.nth(i).locator("p")).toHaveText(a);
  }

  // Every WhatsApp link: one number, https, new tab, visitor-initiated (no auto-open).
  const links = page.locator("a[href^='https://wa.me/']");
  expect(await links.count()).toBeGreaterThan(8);
  for (const h of await links.evaluateAll((a) => a.map((x) => [x.getAttribute("href"), x.getAttribute("target"), x.getAttribute("rel")]))) {
    expect(decode(h[0]).path).toBe("/" + WHATSAPP.waNumber);
    expect(h[1]).toBe("_blank");
    expect(h[2]).toContain("noopener");
  }
  expect(decode(await page.locator("#contact a[data-wa]").first().getAttribute("href")).text).toBe(WA_MESSAGES.word);
  expect(decode(await page.locator(".lp-hero a[data-wa]").first().getAttribute("href")).text).toBe(WA_MESSAGES.general);
  await expect(page.locator(".lp-foot")).toContainText("050-3501535");
  await shot(page, "landing-full");
});

test("services: ONLINE opens /online; PRIVATE and SHARED turn over by keyboard and touch", async ({ page }) => {
  await page.goto("/#services");
  for (const card of ["private", "shared"] as const) {
    const root = page.locator(`[data-card=${card}]`);
    const front = root.locator(".svc-face--front"), back = root.locator(".svc-face--back");
    await expect(back).toHaveAttribute("aria-hidden", "true");
    await shot(page, `card-${card}-front`, `[data-card=${card}]`);
    const more = front.getByRole("button", { name: "מה תקבלו במסלול?" });
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await more.focus();
    await page.keyboard.press("Enter");
    await expect(root).toHaveClass(/is-flipped/);
    const ret = back.getByRole("button", { name: "חזרה לכרטיס" });
    await expect(ret).toBeFocused();
    await expect(ret).toHaveAttribute("aria-expanded", "true");
    await expect(front).toHaveAttribute("aria-hidden", "true");
    expect(await back.locator("li").count()).toBeGreaterThan(2);
    expect(decode(await back.locator("a[data-wa]").getAttribute("href")).text).toBe(WA_MESSAGES[card]);
    // The back face is fully inside the card (no clipping).
    const [c, b] = await Promise.all([root.boundingBox(), back.boundingBox()]);
    expect(b!.height).toBeLessThanOrEqual(c!.height + 1);
    await shot(page, `card-${card}-back`, `[data-card=${card}]`);
    await page.keyboard.press("Enter");
    await expect(root).not.toHaveClass(/is-flipped/);
    await expect(more).toBeFocused();
    // Pointer / touch on the card surface also turns it.
    await front.locator("h3").click();
    await expect(root).toHaveClass(/is-flipped/);
    await back.locator("h4").click();
    await expect(root).not.toHaveClass(/is-flipped/);
  }
  // SHARED never shows a solo portrait as if it were a group session.
  await expect(page.locator("[data-card=shared] img")).toHaveCount(0);

  await page.locator("[data-card=online] .svc-stretch").click();
  await expect(page).toHaveURL(/\/online$/);
  await expect(page.getByRole("heading", { level: 1, name: "ליווי אונליין" })).toBeVisible();
  await expect(page.locator(".lp-pk__card")).toHaveCount(2);
  await expect(page.locator(".lp-cmp tbody tr")).toHaveCount(L.online.compare.length);
  expect(decode(await page.locator(".lp-pk__card--basic a[data-wa]").getAttribute("href")).text).toBe(WA_MESSAGES.basic);
  expect(decode(await page.locator(".lp-pk__card--premium a[data-wa]").getAttribute("href")).text).toBe(WA_MESSAGES.premium);
  await expect(page.locator("body")).not.toContainText("₪");
  await shot(page, "online-full");
  await page.getByRole("link", { name: "חזרה לכל המסלולים" }).click();
  await expect(page).toHaveURL(/\/#services$/);
});

test("questionnaire: question 4 decides the recommendation and the WhatsApp message", async ({ page }) => {
  await page.goto("/#quiz");
  const quiz = page.locator(".lp-quiz");
  await expect(quiz.getByRole("group", { name: /איפה הכי מתאים להתאמן\?/ })).toBeVisible();
  const send = quiz.locator("a[data-wa]");
  for (const [where, topic, title] of [["online", "online", "ליווי אונליין"], ["frontal", "frontal", "אימונים פרונטליים"], ["undecided", "general", "שיחת התאמה קצרה"]] as const) {
    await quiz.getByRole("radio", { name: "להתחזק" }).check();
    await quiz.getByRole("radio", { name: "קצת ניסיון" }).check();
    await quiz.getByRole("radio", { name: "3", exact: true }).check();
    const opt = L.quiz.questions.find((q) => q.id === "where")!.a.find((a) => a.id === where)!;
    await quiz.getByRole("radio", { name: opt.label }).check();
    await expect(quiz.locator(".lp-quiz__result")).toContainText(title);
    const { text, path } = decode(await send.getAttribute("href"));
    expect(path).toBe("/" + WHATSAPP.waNumber);
    expect(text.startsWith(WA_MESSAGES[topic])).toBe(true);
    expect(text).toContain("להתחזק");
  }
  await expect(quiz.locator(".meta .num")).toHaveText("4/4");
  await shot(page, "quiz-answered", ".lp-quiz");
});
