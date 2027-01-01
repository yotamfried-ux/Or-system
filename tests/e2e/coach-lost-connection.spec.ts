import { expect, test } from "./test";
import { randomUUID } from "node:crypto";
import { coachAndTrainee, login, rpc, sql, workoutToday } from "./fixtures";
import { unfold } from "./coach-ui";

const lost = "לא התקבל אישור";

test("without a connection the coach's forms stay open with what was typed", async ({ page, context }) => {
  test.setTimeout(150000);
  const { coach, trainee, relationshipId: id } = await coachAndTrainee();
  sql(`insert into or_private.owner_grants(profile_id) values('${coach.id}') on conflict do nothing`);
  const w = await workoutToday(coach, id);
  await rpc(trainee.client, "report_pain_v1", { p_relationship_id: id, p_calendar_workout_id: w.calendarId, p_notes: "כאב בכתף", p_operation_id: randomUUID() });
  await login(page, coach);
  const offline = async (act: () => Promise<void>) => { await context.setOffline(true); await act(); await context.setOffline(false); };
  const main = page.locator("main");

  await page.goto("/coach/clients");
  await page.getByRole("button", { name: "הזמנת מתאמנת" }).click();
  await page.locator("#inv-email").fill("new.person@example.test");
  await offline(async () => {
    await page.getByRole("button", { name: "שליחת הזמנה" }).click();
    await expect(page.locator("#inv-err")).toBeVisible();
    await expect(page.locator("#inv-email")).toHaveValue("new.person@example.test");
  });

  await page.goto("/coach/clients/" + id + "?tab=membership");
  await unfold(page, "פרטי קשר");
  await page.locator("#cc-c").fill("רמת השרון");
  await offline(async () => {
    await page.getByRole("button", { name: "שמירת פרטי קשר" }).click();
    await expect(main).toContainText(lost);
    await expect(page.locator("#cc-c")).toHaveValue("רמת השרון");
    await page.locator(".cp-pain").getByText("מענה לדיווח").click();
    await page.locator(".cp-pain textarea").fill("נדבר היום");
    await page.getByRole("button", { name: "שליחה וסימון כטופל" }).click();
    await expect(page.locator(".cp-pain").getByRole("alert")).toBeVisible();
    await expect(page.locator(".cp-pain textarea")).toHaveValue("נדבר היום");
    await expect(page.locator(".cp-pain")).toContainText("כאב בכתף");
  });

  await page.goto(`/coach/clients/${id}?tab=membership`);
  await page.getByRole("button", { name: "סיום הליווי…" }).click();
  await page.getByRole("dialog").getByRole("checkbox").check();
  await offline(async () => {
    await page.getByRole("dialog").getByRole("button", { name: "סיום הליווי", exact: true }).click();
    await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
    await expect(page.getByRole("dialog").getByRole("checkbox")).toBeChecked();
  });
  await page.keyboard.press("Escape");
  const start = sql("select or_private.today()+3");
  await page.locator("#sm-from").fill(start);
  await page.locator("section[aria-labelledby=ms-t]").getByRole("button", { name: "פתיחת מסגרת" }).click();
  await offline(async () => {
    await page.getByRole("button", { name: "אישור ופתיחת המסגרת" }).click();
    await expect(page.locator("section[aria-labelledby=ms-t]").getByRole("alert")).toBeVisible();
    await expect(page.locator("#sm-from")).toHaveValue(start);
  });

  await page.goto("/coach/account");
  const name = page.getByLabel(/שם/).first();
  await name.fill("אור בדיקה");
  await offline(async () => {
    await name.press("Enter");
    await expect(main.getByRole("alert").first()).toBeVisible();
    await expect(name).toHaveValue("אור בדיקה");
  });
  expect(sql(`select r.active||' '||(select count(*) from memberships m where m.relationship_id=r.id) from coach_trainees r where r.id='${id}'`)).toBe("true 0");
});

test("a lost answer in a conversation: the same text is not repeated, a corrected text is sent", async ({ page }) => {
  test.setTimeout(90000);
  const { coach, relationshipId: id } = await coachAndTrainee();
  await login(page, coach);
  await page.goto("/coach/messages/" + id);
  const box = page.locator("#chat-body"), send = page.getByRole("button", { name: "שליחה", exact: true });
  const url = "**/coach/messages/" + id;
  const loseOne = () => page.route(url, async (route) => {
    if (route.request().method() !== "POST" || !(route.request().postData() ?? "").includes("אימון")) return route.fallback();
    await route.fetch(); await route.abort(); await page.unroute(url);
  });
  const stored = () => sql(`select string_agg(body,'|' order by created_at) from chat_messages where relationship_id='${id}'`);
  await loseOne();
  await box.fill("אימון ראשון");
  await send.click();
  await expect(page.locator(".chat__err")).toBeVisible();
  await send.click();
  await expect(box).toHaveValue("");
  expect(stored()).toBe("אימון ראשון");
  await loseOne();
  await box.fill("אימון שני");
  await send.click();
  await expect(page.locator(".chat__err")).toBeVisible();
  await box.fill("אימון שני, מתוקן");
  await send.click();
  await expect(box).toHaveValue("");
  expect(stored()).toBe("אימון ראשון|אימון שני|אימון שני, מתוקן");
  await box.fill("א".repeat(5000));
  await expect(page.locator(".chat__limit")).toContainText("4,000");
});

test("a client is found by any way of writing her phone, and a broken address is a missing page", async ({ page }) => {
  const { coach, relationshipId: id } = await coachAndTrainee();
  sql(`update onboarding set phone='+972501234567' where relationship_id='${id}'`);
  await login(page, coach);
  for (const q of ["+972501234567", "0501234567", "050-1234567", "972501234567"]) {
    await page.goto("/coach/clients?q=" + encodeURIComponent(q));
    await expect(page.locator(".cl-card"), q).toHaveCount(1);
  }
  for (const path of ["clients", "messages", "programs"]) expect((await page.goto(`/coach/${path}/${"-".repeat(36)}`))!.status(), path).toBe(404);
});
