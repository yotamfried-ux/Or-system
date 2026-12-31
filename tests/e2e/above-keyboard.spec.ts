import { coachAndTrainee, login, sql } from "./fixtures";
import { member } from "./progress-fixtures";
import { expect, test, type Page } from "./test";

// A desktop browser has no keyboard that covers the page, so the part that stays visible is told to the page by hand.
// Whether the phone itself then shows the field is seen on the simulated iPhone (tests/devices/run.mjs, "writes a message").
async function keyboard(page: Page, height: number) {
  await page.evaluate((h) => { const v = window.visualViewport as unknown as { now: number }; v.now = h; window.visualViewport!.dispatchEvent(new Event("resize")); }, height);
}
async function open(page: Page, path: string) {
  await page.addInitScript(() => {
    const seen = Object.assign(new EventTarget(), { now: 0, scale: 1, offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, get width() { return innerWidth; } });
    Object.defineProperty(seen, "height", { get: () => seen.now || document.documentElement.clientHeight });
    Object.defineProperty(window, "visualViewport", { value: seen });
    const w = window as unknown as { brought: string[] }; w.brought = [];
    const own = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (how) { w.brought.push(this.id); own.call(this, how); };
  });
  await page.goto(path);
}
const brought = (page: Page) => page.evaluate(() => (window as unknown as { brought: string[] }).brought);

test("the field that is written in comes above the keyboard, and only when it is behind it", async ({ page }) => {
  const { trainee, relationshipId: rel } = await coachAndTrainee();
  member(rel, 20);
  sql(`insert into trainee_preferences(relationship_id,welcome_seen,tour_seen) values('${rel}',true,true) on conflict(relationship_id) do update set welcome_seen=true,tour_seen=true`);
  await login(page, trainee);
  await open(page, "/app/messages");
  const field = page.locator("#chat-body");
  const { y, height } = (await field.boundingBox())!;
  await field.focus();
  await page.waitForTimeout(500);
  expect(await brought(page), "no keyboard").toEqual([]);
  if (y + height + 40 < page.viewportSize()!.height - 100) {
    await keyboard(page, y + height + 40);
    await page.waitForTimeout(500);
    expect(await brought(page), "in sight above the keyboard").toEqual([]);
  }
  await keyboard(page, y - 20);
  await expect.poll(() => brought(page), "behind the keyboard").toEqual(["chat-body"]);
});
