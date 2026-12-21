import { test, expect } from "@playwright/test";
import { coachAndTrainee, extraRoster, login, sql } from "./fixtures";

test("a busy thread cannot hide quiet conversations or lose timestamp ties", async ({page,context}) => {
  test.setTimeout(150000);
  const {coach,trainee,relationshipId} = await coachAndTrainee();
  const [quiet] = extraRoster(coach,27);
  sql(`insert into chat_messages(relationship_id,sender_id,client_message_id,body,created_at)
    values ('${quiet.rel}','${quiet.id}',gen_random_uuid(),'earlier preview',now()-interval '1 day');
    insert into chat_messages(relationship_id,sender_id,client_message_id,body,created_at)
    select '${relationshipId}','${trainee.id}',gen_random_uuid(),'message-'||n,now()
    from generate_series(1,501) n;`);
  const ordered = sql(`select body from chat_messages where relationship_id='${relationshipId}'
    order by created_at,id`).split("\n");
  await login(page,coach);
  await page.goto("/coach/messages");
  const list=page.locator(".inbox__row");
  await expect(list).toHaveCount(25);
  await expect(list.nth(1)).toContainText("earlier preview");
  await page.getByRole("navigation",{name:"עמודי שיחות"}).getByText("הבא").click();
  await expect(list).toHaveCount(3);
  await page.locator("#chat-search").fill(quiet.name);
  await page.getByRole("search").getByRole("button").click();
  await expect(list).toHaveCount(1);
  await expect(list).toContainText("earlier preview");
  await page.goto("/coach/messages/"+relationshipId);
  const bubbles=page.locator(".chat__msg p");
  async function checkInitialPosition() {
    const list=page.locator(".chat__list");
    await expect.poll(()=>list.evaluate(el=>el.scrollHeight>el.clientHeight &&
      Math.abs(el.scrollHeight-el.clientHeight-el.scrollTop)<2)).toBe(true);
    await page.keyboard.press("Tab");
    await expect(page.locator('a.skip[href="#main"]')).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("main#main")).toBeFocused();
  }
  await checkInitialPosition();
  for (let end=501;end>0;end-=80) {
    await expect(bubbles).toHaveText(ordered.slice(Math.max(0,end-80),end));
    if(end>80) await page.getByText("הודעות קודמות",{exact:true}).click();
  }
  await expect(page.getByText("הודעות קודמות",{exact:true})).toHaveCount(0);
  await page.getByText("הודעות חדשות יותר").click();
  await expect(bubbles).toHaveText(ordered.slice(21,101));
  await page.locator("#chat-body").fill("reply from history");
  await page.getByRole("button",{name:"שליחה",exact:true}).click();
  await expect(bubbles.last()).toHaveText("reply from history");
  await context.clearCookies();
  await login(page,trainee);
  await page.goto("/app/messages");
  await checkInitialPosition();
  await expect(bubbles.last()).toHaveText("reply from history");
  await page.getByText("הודעות קודמות",{exact:true}).click();
  await expect(bubbles).toHaveText(ordered.slice(342,422));
});
