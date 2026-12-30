import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { sql } from "./fixtures";
import { WHATSAPP, WA_MESSAGES } from "../../src/content/business";
import * as L from "../../src/content/landing-2026-12-12";
import { FAQ_ITEMS, FAQ_VISIBLE } from "../../src/app/(public)/v5/data";

// Or's V5 landing (supersedes the Dec 12 layout): section order, flip cards, questionnaire → contextual WhatsApp,
// FAQ filter, ONLINE comparison dialog, unverified claims hidden. WhatsApp links are only opened by the visitor.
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

test("landing V5: sections in order, no unapproved testimonials, FAQ, canonical WhatsApp", async ({ page }) => {
  await page.goto("/");
  const lead=page.locator(".v5-lead-slot");
  if(await lead.count()) {
    await expect(lead).toHaveAttribute("id","contact");
    await expect(lead.locator(".lp-hp")).toHaveCSS("clip-path","inset(50%)");
  }
  const order = await page.locator("main > section").evaluateAll((els) => els.map((e) => e.id || e.className.split(" ")[0]));
  expect(order).toEqual(["sec-hero", "sec-myths", "sec-about", "sec-tracks", "v5-lp-motiv", "sec-timeline", "sec-app", "sec-fitcheck", "sec-questionnaire", "sec-faq", "sec-closing"]);
  // Draft testimonials and the unsourced "+100" figure stay hidden until Or approves them.
  await expect(page.locator("#sec-testimonials")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("מתאמנות מרוצות");
  await expect(page.getByRole("heading", { level: 2, name: "נעים להכיר, אני אור." })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "הצעד הראשון הוא מילה אחת." })).toBeVisible();
  await expect(page.locator(".v5-lp-myths__list li")).toHaveCount(3);
  // Or 2026-12-21: the first screen has no paragraph. Owner 2026-12-30: one short line under the headline. Myths open on tap; one voice for women and men.
  await expect(page.locator("#txt-hero-subtitle")).toHaveText("אימונים אישיים · קבוצות קטנות · ליווי אונליין");
  await expect(page.locator("#sec-hero a[href^='https://wa.me/']").first()).toContainText("לבדיקת התאמה");
  const myth = page.locator(".v5-lp-myths__item").nth(1);
  await expect(myth.locator(".v5-lp-myths__a")).toBeHidden();
  await myth.locator("summary").click();
  await expect(myth.locator(".v5-lp-myths__a")).toBeVisible();
  for (const feminineOnly of ["בואי", "מבוגרת", "תקבלי", "לא בטוחה", "מתחילה מאפס"]) await expect(page.locator("main")).not.toContainText(feminineOnly);
  expect(await page.locator(".v5-lp-pill").evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgb(255, 255, 255)");
  // Section heads beside a list (fit / quiz / FAQ) stay put while scrolling — a sticky head read as text being pushed down.
  for (const head of [".v5-lp-fit__head", ".v5-lp-quiz__head", ".v5-lp-faq2__head"]) await expect(page.locator(head)).not.toHaveCSS("position", "sticky");
  await expect(page.locator(".v5-lp-fit__yes li")).toHaveCount(6);
  await expect(page.locator(".v5-lp-fit__no li")).toHaveCount(3);

  const faq = page.locator(".v5-lp-faq2__list details");
  await expect(faq).toHaveCount(FAQ_ITEMS.length);
  await expect(page.locator(".v5-lp-faq-ask__pill")).toHaveCount(0);
  await expect(page.locator(".v5-lp-faq2__list details:visible")).toHaveCount(FAQ_VISIBLE);
  await page.locator(".v5-lp-faq-more").click();
  await expect(page.locator(".v5-lp-faq2__list details:visible")).toHaveCount(FAQ_ITEMS.length);
  for (const [i, f] of FAQ_ITEMS.entries()) {
    await expect(faq.nth(i).locator("summary span").first()).toHaveText(f.q);
    await faq.nth(i).locator("summary").click();
    await expect(faq.nth(i).locator("p")).toHaveText(f.a);
  }
  await page.getByRole("button", { name: "מחיר ותנאים" }).click();
  await expect(page.locator(".v5-lp-faq2__list details:visible")).toHaveCount(3);

  const links = page.locator("a[href^='https://wa.me/']");
  expect(await links.count()).toBeGreaterThan(8);
  for (const h of await links.evaluateAll((a) => a.map((x) => [x.getAttribute("href"), x.getAttribute("target"), x.getAttribute("rel")]))) {
    expect(decode(h[0]).path).toBe("/" + WHATSAPP.waNumber);
    expect(h[1]).toBe("_blank");
    expect(h[2]).toContain("noopener");
  }
  expect(decode(await page.locator("#sec-closing a[href^='https://wa.me/']").getAttribute("href")).text).toBe(WA_MESSAGES.word);
  expect(decode(await page.locator("#sec-hero a[href^='https://wa.me/']").first().getAttribute("href")).text).toBe(WA_MESSAGES.general);
  await expect(page.locator(".v5-lp-foot")).toContainText("050-3501535");
  await shot(page, "landing-full");
});

test("tracks: PRIVATE and SHARED turn over by keyboard; ONLINE opens the Basic/Premium comparison", async ({ page }) => {
  await page.goto("/#sec-tracks");
  for (const card of ["private", "shared"] as const) {
    const root = page.locator(`[data-card=${card}]`);
    const front = root.locator(".v5-svc-face--front"), back = root.locator(".v5-svc-face--back");
    await expect(back).toHaveAttribute("aria-hidden", "true");
    const more = front.locator(".v5-svc-more");
    await more.focus();
    await page.keyboard.press("Enter");
    await expect(root).toHaveClass(/v5-is-flipped/);
    await expect(front).toHaveAttribute("aria-hidden", "true");
    // The front face is hidden at the half-turn, so a browser that ignores backface-visibility cannot show it mirrored.
    await expect(front).toHaveCSS("visibility", "hidden");
    await expect(back).toHaveCSS("visibility", "visible");
    const returnControl = back.locator(".v5-svc-back");
    await expect(returnControl).toBeFocused().catch(async error => {
      const state = await returnControl.evaluate(el => {
        const active = document.activeElement;
        const control = active?.classList.contains("v5-svc-more") ? "more" :
          active?.classList.contains("v5-svc-back") ? "back" : active?.tagName ?? "none";
        return [control, document.hasFocus(), active === el, el.matches(":focus"),
          !!el.closest("[inert]"), getComputedStyle(el).visibility, el.tabIndex].join("-");
      });
      throw new Error("focusstate-" + card + "-" + state, { cause: error });
    });
    expect(await back.locator("li").count()).toBeGreaterThan(2);
    expect(decode(await back.locator("a[href^='https://wa.me/']").getAttribute("href")).text).toBe(WA_MESSAGES[card]);
    await back.locator(".v5-svc-back").click();
    await expect(root).not.toHaveClass(/v5-is-flipped/);
    await expect(more).toBeFocused();
  }
  await expect(page.locator("#sec-tracks a[href='/online']")).toBeVisible();
  const trigger=page.locator("button.v5-svc-compare-link");
  await trigger.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("tbody tr")).toHaveCount(L.online.compare.length);
  await expect(dialog.getByRole("button",{name:"סגירה"})).toBeFocused();
  const video=dialog.getByRole("row",{name:/בדיקת טכניקה/});
  await expect(video.locator("td").first()).toContainText("לא כלול");
  await expect(video.locator("td").last()).toHaveText("עד 3 סרטונים בשבוע");
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("link")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page.locator("body")).not.toContainText("₪");
});

test("a slow phone still gets keyboard focus on the side it turned to", async ({ page }) => {
  await page.goto("/#sec-tracks");
  const root = page.locator("[data-card=private]");
  await root.locator(".v5-svc-more").focus();
  // The page freezes for two seconds right after the turn starts, as on an overloaded device.
  await page.evaluate(() => new Promise<void>(resolve => {
    document.activeElement?.addEventListener("click", () => requestAnimationFrame(() => {
      const end = performance.now() + 2000;
      while (performance.now() < end) { /* busy */ }
      resolve();
    }), { once: true });
    (document.activeElement as HTMLElement).click();
  }));
  await expect(root).toHaveClass(/v5-is-flipped/);
  await expect(root.locator(".v5-svc-back")).toBeFocused();
});

test("questionnaire: question 4 decides the recommendation and the WhatsApp message", async ({ page }) => {
  await page.goto("/#sec-questionnaire");
  const quiz = page.locator("#sec-questionnaire");
  const send = quiz.locator(".v5-lp-quiz__card a[href^='https://wa.me/']");
  const choices = [["בבית או במכון", "ליווי אונליין"], ["פרונטלי", "אימונים פרונטליים"], ["שילוב", "כדאי לבדוק ליווי משולב בשיחה עם אור"]] as const;
  for (const [round, [where, title]] of choices.entries()) {
    // Accordion: one question's answers at a time — open the question (if it is not already open), then answer.
    const answer = async (i: number, name: string | RegExp) => {
      const toggle = quiz.locator(".v5-lp-quiz__toggle").nth(i);
      // The first pass advances automatically. A second click during
      // that transition can immediately close the newly opened question.
      if (round > 0 && (await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await quiz.locator(".v5-lp-quiz__panel").nth(i).getByRole("radio", { name, exact: typeof name === "string" }).check();
    };
    await answer(0, "להתחזק");
    await answer(1, "קצת ניסיון");
    await answer(2, "3");
    await answer(3, new RegExp(where));
    await expect(quiz.locator(".v5-lp-quiz__result")).toContainText(title);
    const { text, path } = decode(await send.getAttribute("href"));
    expect(path).toBe("/" + WHATSAPP.waNumber);
    expect(text).toContain("להתחזק");
  }
  await expect(quiz.locator(".v5-num").last()).toHaveText("4/4");
  // Only one question shows its answers at a time.
  await expect(quiz.locator(".v5-lp-quiz__toggle[aria-expanded='true']")).toHaveCount(1);
  await shot(page, "quiz-answered", "#sec-questionnaire");
});

test("online page is still reachable and keeps its two packages", async ({ page }) => {
  await page.goto("/online");
  await expect(page.getByRole("heading", { level: 1, name: "ליווי אונליין" })).toBeVisible();
  await expect(page.locator(".lp-pk__card")).toHaveCount(2);
  await expect(page.locator(".lp-cmp tbody tr")).toHaveCount(L.online.compare.length);
});

test("both online plans and each comparison cell fit without horizontal scrolling on narrow screens", async ({ page }) => {
  await page.goto("/online");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 360, 390, 430, 480, 768]) {
    await page.setViewportSize({ width, height: 844 });
    const table = page.locator(".lp-cmp__wrap");
    await expect(table.getByRole("columnheader", { name: "PREMIUM" })).toBeVisible();
    const clearance = await table.evaluate(el => {
      el.focus();
      el.scrollIntoView({ block: "start", behavior: "instant" });
      return el.getBoundingClientRect().top - document.querySelector(".lp-pill")!.getBoundingClientRect().bottom;
    });
    expect(clearance, `focused comparison under sticky navigation at ${width}px`).toBeGreaterThanOrEqual(0);
    const dimensions = await table.evaluate(el => ({
      hiddenWidth: el.scrollWidth - el.clientWidth,
      clippedCells: [...el.querySelectorAll("td,th")].filter(cell => cell.scrollWidth > cell.clientWidth + 1).length,
      wrappedPlanNames: [...el.querySelectorAll("thead bdi")].filter(name => name.getClientRects().length !== 1).length,
    }));
    expect(dimensions, `plan comparison at ${width}px`).toEqual({ hiddenWidth: 0, clippedCells: 0, wrappedPlanNames: 0 });
  }
});

test("a tap coinciding with automatic quiz advance keeps the next panel open and later taps can close it", async ({page}) => {
  await page.goto("/#sec-questionnaire");
  const quiz = page.locator("#sec-questionnaire");
  const next = quiz.locator(".v5-lp-quiz__toggle").nth(1);
  const now = new Date("2026-12-21T10:00:00Z");
  // Freeze Date.now only. The application's real advance timer still runs.
  await page.clock.setFixedTime(now);
  await quiz.getByRole("radio", {name: "להתחזק", exact: true}).check();
  await expect(next).toHaveAttribute("aria-expanded", "true");
  await next.click();
  await expect(next).toHaveAttribute("aria-expanded", "true");
  await page.clock.setFixedTime(new Date(now.getTime()+1000));
  await next.click();
  await expect(next).toHaveAttribute("aria-expanded", "false");
  await next.click();
  await expect(quiz.getByRole("radio", {name:"קצת ניסיון",exact:true})).toBeVisible();
});

test("the questionnaire offers one workout a week and answers it", async ({ page }) => {
  await page.goto("/");
  const quiz = page.locator("#sec-questionnaire");
  await quiz.scrollIntoViewIfNeeded();
  // Each answer opens the next question by itself.
  for (const [i, name] of ["להתחזק", "קצת ניסיון", "1", "בבית או במכון, לבד"].entries()) {
    const question = quiz.locator(".v5-lp-quiz__q").nth(i), answer = question.getByRole("radio", { name, exact: true });
    await expect(question.locator(".v5-lp-quiz__toggle"), `question ${i + 1} opens`).toHaveAttribute("aria-expanded", "true");
    await question.locator(".v5-lp-chip", { has: page.getByRole("radio", { name, exact: true }) }).click();
    await expect(answer, `question ${i + 1} takes the answer`).toBeChecked();
  }
  await expect(quiz.locator(".v5-lp-quiz__result")).toContainText("נתכנן סביב יום אימון אחד בשבוע.");
  await expect(quiz.getByRole("link", { name: /וואטסאפ/ })).toHaveAttribute("href", /text=/);
});
