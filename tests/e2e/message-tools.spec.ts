import { expect, test, type Page } from "./test";
import { randomUUID } from "node:crypto";
import { auditState, reflow } from "../accessibility/check";
import { coachAndTrainee, extraRoster, login, rpc, sql, workoutToday } from "./fixtures";

const review = async (page: Page, label: string) => { await auditState(page, label); await reflow(page, label); };

test("links in a message open safely and nothing in a message becomes markup", async ({ page }) => {
  const { coach, trainee, relationshipId: id } = await coachAndTrainee();
  const body = `הסרטון https://example.com/a?b=1&c=2. <img src=x onerror="window.hacked=1"> javascript:alert(1) https://bank.example@evil.example/`;
  await rpc(trainee.client, "send_chat_message_v1", { p_relationship_id: id, p_client_message_id: randomUUID(), p_body: body, p_mentions: [] });
  await login(page, coach);
  await page.goto("/coach/messages/" + id);
  const bubble = page.locator(".chat__msg");
  await expect(bubble.locator("a")).toHaveCount(1);
  const link = bubble.locator("a");
  await expect(link).toHaveAttribute("href", "https://example.com/a?b=1&c=2");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(bubble.locator("img")).toHaveCount(0);
  await expect(bubble).toContainText('<img src=x onerror="window.hacked=1">');
  await review(page, "a message with a link");
});

test("a workout and an exercise are chosen in the conversation and open for both sides", async ({ page, browser }) => {
  test.setTimeout(150000);
  const { coach, trainee, relationshipId: id } = await coachAndTrainee();
  const work = await workoutToday(coach, id);
  const foreign = randomUUID();
  await rpc(coach.client, "save_exercise_v1", { p_id: foreign, p_name: "תרגיל שלא בתוכנית", p_category: "גב", p_equipment: [], p_instructions: "", p_notes: "הערה פנימית" });
  await login(page, coach);
  await page.goto("/coach/messages/" + id);
  await page.getByRole("button", { name: "צירוף אימון, תרגיל או הערה" }).click();
  const dialog = page.getByRole("dialog");
  const choice = (name: string | RegExp) => dialog.locator(".chat__opt").filter({ hasText: name });
  await expect(choice(/./)).toHaveCount(1);
  await dialog.getByRole("button", { name: "תרגילים" }).click();
  await expect(choice(/./)).toHaveCount(2);
  await expect(dialog).not.toContainText("תרגיל שלא בתוכנית");
  // Layout only: the contrast check also measures the dimmed page behind the window.
  await reflow(page, "choose a workout or an exercise");
  await dialog.getByRole("searchbox").fill("סקוואט");
  // One press attaches and goes back to the message.
  await choice("סקוואט בדיקה").click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("#chat-body")).toBeFocused();
  await page.getByRole("button", { name: "צירוף אימון, תרגיל או הערה" }).click();
  await dialog.getByRole("button", { name: "אימונים" }).click();
  await choice(/אימון בדיקה A/).click();
  const attached = page.getByRole("list", { name: "מצורף להודעה" });
  await expect(attached.getByRole("listitem")).toHaveCount(2);

  // Without an answer the text and the choice stay, and a second press does not duplicate.
  await page.locator("#chat-body").fill("שימי לב לזה היום");
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "שליחה", exact: true }).click();
  await expect(page.locator(".chat__err")).toBeVisible();
  await expect(attached.getByRole("listitem")).toHaveCount(2);
  await page.context().setOffline(false);
  await page.getByRole("button", { name: "שליחה", exact: true }).click();
  const sent = page.locator(".chat__msg.is-mine");
  await expect(sent).toHaveCount(1);
  await expect(attached).toHaveCount(0);
  await expect(sent.getByRole("link", { name: /אימון בדיקה A/ })).toHaveAttribute("href", `/coach/clients/${id}?tab=training&workout=${work.calendarId}#record`);
  await review(page, "a message with a workout");

  const ctx = await browser.newContext({ ...test.info().project.use });
  const client = await ctx.newPage();
  await login(client, trainee);
  await client.goto("/app/messages");
  const got = client.locator(".chat__msg");
  await got.getByRole("button", { name: "סקוואט בדיקה" }).click();
  await expect(client.getByRole("dialog")).toContainText("סקוואט בדיקה");
  await review(client, "an exercise from a message");
  await client.getByRole("button", { name: "סגירה" }).click();
  await got.getByRole("link", { name: /אימון בדיקה A/ }).click();
  await client.waitForURL("**/app/workout/" + work.calendarId);

  // A target that is gone disappears from the message; the text stays.
  sql(`delete from calendar_workouts where id='${work.calendarId}'`);
  await client.goto("/app/messages");
  await expect(got).toContainText("שימי לב לזה היום");
  await expect(got.getByRole("link")).toHaveCount(0);
  await client.getByRole("button", { name: "צירוף אימון, תרגיל או הערה" }).click();
  await expect(client.getByRole("dialog").locator(".chat__opt")).toHaveCount(2);
  await expect(client.getByRole("dialog")).not.toContainText("הערה פנימית");
  await ctx.close();
});

test("one message to several clients is confirmed first and arrives privately, once", async ({ page }) => {
  test.setTimeout(120000);
  const { coach } = await coachAndTrainee();
  await login(page, coach);
  await page.goto("/coach/messages");
  await expect(page.getByRole("button", { name: "הודעה לכמה לקוחות" })).toHaveCount(0);
  extraRoster(coach, 3);
  await page.reload();
  await page.getByRole("button", { name: "הודעה לכמה לקוחות" }).click();
  const dialog = page.getByRole("dialog"), guide = page.locator("[data-required-guide]");
  await dialog.getByRole("button", { name: "המשך לאישור" }).click();
  await expect(guide).toContainText("ההודעה");
  await dialog.getByLabel("ההודעה", { exact: true }).fill("מחר האימון מתחיל ב־9:00");
  await dialog.getByRole("button", { name: "המשך לאישור" }).click();
  await expect(guide).toContainText("צריך לבחור לפחות אפשרות אחת");
  const boxes = dialog.getByRole("checkbox");
  await expect(boxes).toHaveCount(4);
  const names = await dialog.locator(".chat__picks label").allInnerTexts();
  await boxes.nth(0).check(); await boxes.nth(1).check();
  await dialog.getByRole("searchbox").fill("אין שם כזה");
  await expect(dialog).toContainText("לא נמצאה לקוחה בשם הזה");
  await expect(dialog).toContainText("נבחרו 2");
  await review(page, "choose recipients");
  await dialog.getByRole("button", { name: "המשך לאישור" }).click();
  await expect(dialog.getByRole("list", { name: "מי תקבל" }).getByRole("listitem")).toHaveText(names.slice(0, 2));
  await expect(dialog).toContainText("לא תראה מי עוד קיבלה");
  await review(page, "confirm recipients");
  const count = () => sql(`select count(*)||' '||count(distinct relationship_id) from chat_messages where sender_id='${coach.id}'`);
  expect(count()).toBe("0 0");
  // The answer is lost after the server saved: the same press again must not send a second time.
  await page.route("**/coach/messages", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fetch(); await route.abort(); await page.unroute("**/coach/messages");
  });
  await dialog.getByRole("button", { name: "שליחה" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  expect(count()).toBe("2 2");
  await dialog.getByRole("button", { name: "שליחה" }).click();
  await expect(page.getByRole("status").filter({ hasText: "ההודעה נשלחה" })).toContainText("2");
  await review(page, "sent to several");
  expect(count()).toBe("2 2");
  expect(sql(`select count(*) from notifications n join coach_trainees r on r.trainee_id=n.recipient_id where r.coach_id='${coach.id}' and n.kind='chat_message'`)).toBe("2");
});
