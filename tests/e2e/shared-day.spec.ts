import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "./test";
import { admin, coachAndTrainee, login, rpc, sql } from "./fixtures";
import { unfold } from "./coach-ui";

// One day, two people, two devices: what the trainee writes is what the coach reads, and the other way round.
// Every sentence carries live markup and a formula, so a screen that ever renders input as code fails here.
const hostile = (text: string) => `${text} "'><img src=x onerror="window.__ran=1"><script>window.__ran=1</script> =1+1`;
const nothingRan = async (page: Page) => {
  expect(await page.evaluate(() => (window as { __ran?: number }).__ran)).toBeUndefined();
  await expect(page.locator("img[src='x']")).toHaveCount(0);
};

test("trainee and coach share a day: chat both ways, corrected details, and typed markup stays text", async ({ page, browser, baseURL }) => {
  const { coach, trainee, relationshipId: id } = await coachAndTrainee();
  await rpc(admin, "grant_owner_v1", { p_profile_id: coach.id });
  const tag = randomUUID().slice(0, 6);
  const question = hostile(`שאלה ${tag}`), answer = hostile(`תשובה ${tag}`), city = `חיפה <b>${tag}</b>`;
  await login(page, trainee);
  const desk = await browser.newContext({ baseURL, locale: "he-IL" });
  const office = await desk.newPage();
  try {
    await login(office, coach);

    await page.goto("/app/messages");
    await page.locator("#chat-body").fill(question);
    await page.getByRole("button", { name: "שליחה" }).click();
    await expect(page.getByRole("list", { name: /שיחה עם/ }).getByText(question)).toBeVisible();

    await office.goto("/coach/messages");
    await expect(office.getByText(`שאלה ${tag}`).first()).toBeVisible();
    await nothingRan(office);
    await office.goto(`/coach/messages/${id}`);
    await expect(office.getByRole("list", { name: /שיחה עם/ }).getByText(question)).toBeVisible();
    await office.locator("#chat-body").fill(answer);
    await office.getByRole("button", { name: "שליחה" }).click();
    await expect(office.getByRole("list", { name: /שיחה עם/ }).getByText(answer)).toBeVisible();
    await nothingRan(office);

    await page.goto("/app/messages");
    const thread = page.getByRole("list", { name: /שיחה עם/ });
    await expect(thread.getByText(answer)).toBeVisible();
    await nothingRan(page);
    expect(sql(`select string_agg(case when sender_id='${trainee.id}' then 't' else 'c' end, '' order by created_at) from public.chat_messages where relationship_id='${id}' and body like '%${tag}%'`)).toBe("tc");

    await office.goto(`/coach/clients/${id}`);
    await expect(office.locator("#cc-p")).toHaveCSS("direction", "ltr"); // +972… reads from the left
    await unfold(office, "פרטי קשר");
    await office.locator("#cc-c").fill(city);
    await office.getByRole("button", { name: "שמירת פרטי קשר" }).click();
    await expect(office.getByText("פרטי הקשר עודכנו.")).toBeVisible();
    await office.reload();
    await expect(office.locator("#cc-c")).toHaveValue(city);
    expect(sql(`select city from public.onboarding where relationship_id='${id}'`)).toBe(city);
    await nothingRan(office);
  } finally { await desk.close(); }
});

test("coach reports read in Hebrew: status, period and export columns that keep box and label together", async ({ page }) => {
  const { coach, relationshipId: id } = await coachAndTrainee();
  await rpc(admin, "grant_owner_v1", { p_profile_id: coach.id });
  sql(`insert into public.memberships(id,relationship_id,tier,starts_on,ends_on,initial_months,status) values('${randomUUID()}','${id}','basic',current_date-5,current_date+85,3,'active')`);
  await login(page, coach);
  await page.goto("/coach/reports?compare=1");
  const rows = page.locator("section[aria-labelledby=out-t] tbody tr");
  if (await rows.count()) await expect(rows.first().locator("td").nth(2)).toHaveText(/^[א-ת ]+$/);
  await expect(page.getByText(/תקופת השוואה/).first()).toHaveText(/\d{1,2}\.\d{1,2}\.\d{4} עד \d{1,2}\.\d{1,2}\.\d{4}/);
  const boxes = page.locator(".ex-cols .ex-col");
  expect(await boxes.count()).toBeGreaterThan(3);
  for (const box of await boxes.all()) {
    const [input, label] = [await box.locator("input").boundingBox(), await box.locator("span").boundingBox()];
    expect(Math.abs(input!.y + input!.height / 2 - (label!.y + label!.height / 2)), "box and label share a line").toBeLessThan(6);
    expect(label!.x + label!.width, "label starts beside its box").toBeLessThanOrEqual(input!.x);
  }
});
