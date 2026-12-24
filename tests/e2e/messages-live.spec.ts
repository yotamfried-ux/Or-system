import { auditState, reflow } from "../accessibility/check";
import { coachAndTrainee, login, sql } from "./fixtures";
import { expect, test } from "./test";

test("a message reaches the coach, and the answer reaches the trainee, without reloading", async ({ page, browser, baseURL }, info) => {
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  const other = await (await browser.newContext({ ...info.project.use, baseURL })).newPage();
  try {
    await login(page, trainee);
    await login(other, coach);
    await other.goto("/coach/messages");
    await expect(other.locator(".inbox__new")).toHaveCount(0);
    await page.goto("/app/messages");
    await page.locator("#chat-body").fill("היי");
    await page.locator("#chat-body").press("Control+Enter");
    if (await page.locator("#chat-body").inputValue()) await page.locator("form:has(#chat-body) button[type=submit]").click();
    await expect(page.locator(".chat__msg p")).toHaveText(["היי"]);

    // The coach's open list and its tab show it, and opening the conversation clears the mark.
    const row = other.locator(".inbox__row");
    await expect(row.locator(".inbox__new")).toBeVisible();
    await expect(row).toContainText("היי");
    await expect(other.locator(".nav-new:visible").first()).toContainText("1");
    await auditState(other, "/coach/messages");
    await row.click();
    await expect(other.locator(".chat__msg p")).toHaveText(["היי"]);
    await expect(other.locator(".nav-new:visible")).toHaveCount(0);
    expect(sql(`select count(*) from notifications where relationship_id='${relationshipId}' and recipient_id='${coach.id}' and kind='chat_message' and read_at is null`)).toBe("0");

    // The trainee is on another screen: the tab says so. In the conversation the answer simply appears.
    await other.locator("#chat-body").fill("היי, קיבלתי");
    await other.locator("form:has(#chat-body) button[type=submit]").click();
    await expect(page.locator(".chat__msg p")).toHaveText(["היי", "היי, קיבלתי"]);
    await expect(page.locator(".nav-new:visible")).toHaveCount(0);
    await page.goto("/app/progress");
    await other.locator("#chat-body").fill("ועוד משהו");
    await other.locator("form:has(#chat-body) button[type=submit]").click();
    await expect(other.locator(".chat__msg p")).toHaveCount(3);
    await page.reload();
    await expect(page.locator(".nav-new:visible").first()).toBeVisible();
    await auditState(page, "/app/progress with a new message");
    await reflow(page, "/app/progress with a new message");
  } finally { await other.context().close(); }
});

test("only the two sides of a conversation can mark it read", async ({ page, baseURL }) => {
  const mine = await coachAndTrainee(), theirs = await coachAndTrainee();
  const post = (id: string, origin = baseURL!) => page.request.post("/api/v1/messages", { headers: { origin }, data: { relationshipId: id } });
  expect((await page.request.get("/api/v1/messages")).status()).toBe(401);
  await login(page, mine.trainee);
  expect((await post(theirs.relationshipId)).status()).toBe(403);
  expect((await post(mine.relationshipId, "https://evil.example")).status()).toBe(403);
  expect((await post("x")).status()).toBe(400);
  expect((await post(mine.relationshipId)).status()).toBe(200);
});
