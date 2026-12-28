import { expect, test } from "./test";
import { coachAndTrainee, login, sql } from "./fixtures";
import { audit } from "../devices/checks.mjs";

// The writing line is held at the bottom of the screen, and so is the menu on a phone. A test that clicks scrolls first and
// never sees one under the other, so this one looks at what is really at that place.
test("the writing line is never under the floating menu", async ({ page, browser }) => {
  const { coach, trainee, relationshipId: rel } = await coachAndTrainee();
  sql(`insert into chat_messages(relationship_id,sender_id,client_message_id,body,created_at) select '${rel}','${trainee.id}',gen_random_uuid(),'הודעה '||n,now()-n*interval '1 minute' from generate_series(1,30) n`);
  const other = await (await browser.newContext({ viewport: page.viewportSize() })).newPage();
  for (const [p, who, path] of [[page, coach, `/coach/messages/${rel}`], [other, trainee, "/app/messages"]] as const) {
    await login(p, who);
    await p.goto(path);
    const field = p.locator("#chat-body");
    for (const height of [p.viewportSize()!.height, 600]) {
      await p.setViewportSize({ width: p.viewportSize()!.width, height });
      for (const y of [0, 120, 5000]) {
        await p.evaluate((to) => window.scrollTo(0, to), y);
        await expect(field).toBeInViewport({ ratio: 1 });
        expect(await p.evaluate(audit), `${path} at ${y} of ${height}`).toEqual([]);
        expect(await field.evaluate((e) => { const b = e.getBoundingClientRect(); return document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) === e; }), `${path} at ${y} of ${height}`).toBe(true);
      }
    }
  }
  await other.context().close();
});
