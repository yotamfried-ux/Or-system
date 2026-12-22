import { expect, test } from "@playwright/test";
import { slowCode, sql } from "./fixtures";

// The page is visible before its code arrives. Nothing a visitor does in that gap may be lost or leak.
const published = () => sql("select count(*) from landing_state where live_version_id is not null") !== "0";

test("a tap before the code arrives still turns the card", async ({ page }) => {
  test.skip(!published(), "landing not published in this stack");
  const arrive = await slowCode(page);
  await page.goto("/", { waitUntil: "commit" });
  const card = page.locator("[data-card=private]");
  await card.locator(".v5-svc-more").click();
  await expect(card).not.toHaveClass(/v5-is-flipped/);
  arrive();
  await expect(card).toHaveClass(/v5-is-flipped/);
});

test("a lead sent before the code arrives is saved once and never reaches the address", async ({ page }) => {
  test.skip(!published() || process.env.LEADS_ENABLED !== "on", "lead form not open in this stack");
  const name = `Early ${Date.now()}`, contact = `05${String(Date.now()).slice(-8)}`;
  sql("delete from public.landing_leads where name like 'Early %'"); // disposable DB: this spec's own leads, which count towards the hourly limit
  const visited: string[] = [];
  page.on("request", r => { if (r.isNavigationRequest()) visited.push(r.url()); });
  const arrive = await slowCode(page);
  await page.goto("/", { waitUntil: "commit" });
  await page.fill("#lead-name", name);
  await page.fill("#lead-contact", contact);
  await page.locator(".lp-form button[type=submit]").click();
  await page.locator(".lp-form button[type=submit]").click();
  arrive();
  await expect(page.locator(".lp-form--done")).toBeVisible();
  expect(sql(`select count(*) from public.landing_leads where name='${name}'`)).toBe("1");
  expect(visited).toHaveLength(1);
  expect(new URL(page.url()).search).toBe("");
});

test("an answer picked before the code arrives counts in the questionnaire", async ({ page }) => {
  test.skip(!published(), "landing not published in this stack");
  const arrive = await slowCode(page);
  await page.goto("/", { waitUntil: "commit" });
  const quiz = page.locator("#sec-questionnaire");
  await quiz.locator(".v5-lp-chip").first().click();
  await expect(quiz.locator("progress")).toHaveJSProperty("value", 0);
  arrive();
  await expect(quiz.locator("progress")).toHaveJSProperty("value", 1);
});
