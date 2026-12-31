import { randomUUID } from "node:crypto";
import { expect, test } from "./test";
import { admin, coachAndTrainee, extraRoster, login, rpc, sql, workoutToday } from "./fixtures";

const read = (id: string) => sql(`select read_at is not null from notifications where id='${id}'`);

test("handled can be undone at once and later, and what can wait comes back tomorrow", async ({ page }) => {
  const { coach, relationshipId } = await coachAndTrainee();
  const [other] = extraRoster(coach, 1);
  const [a, b] = [randomUUID(), randomUUID()];
  sql(`insert into notifications(id,recipient_id,relationship_id,kind,dedupe_key,urgency) values
    ('${a}','${coach.id}','${relationshipId}','inactivity','i:${a}','attention'),('${b}','${coach.id}','${other.rel}','inactivity','i:${b}','attention')`);
  await login(page, coach);
  await page.goto("/coach");
  const mine = page.locator(".queue > li:visible").filter({ hasText: "ללא פעילות" });
  await expect(mine).toHaveCount(2);
  const row = mine.filter({ hasText: other.name });
  await row.getByRole("button", { name: /^טופל/ }).click();
  await expect(mine).toHaveCount(1);
  await expect.poll(() => read(b)).toBe("t");
  await page.locator(".undo-bar").getByRole("button", { name: "ביטול" }).click();
  await expect(mine).toHaveCount(2);
  expect(read(b)).toBe("f");

  await row.getByRole("button", { name: /^מחר/ }).click();
  await expect(mine).toHaveCount(1);
  await expect.poll(() => sql(`select snoozed_until>now() and read_at is null from notifications where id='${b}'`)).toBe("t");
  await page.reload();
  await expect(mine).toHaveCount(1);
  await page.locator(".ct-done > summary").click();
  await page.getByRole("button", { name: /החזרה לרשימה/ }).click();
  await expect(mine).toHaveCount(2);
  sql(`update notifications set snoozed_until=now()-interval '1 minute' where id='${b}'`);
  await page.reload();
  await expect(mine, "the next morning it is back by itself").toHaveCount(2);
});

test("a handled ending membership stays handled", async ({ page }) => {
  const { coach } = await coachAndTrainee();
  const [ending] = extraRoster(coach, 1);
  const member = randomUUID();
  sql(`insert into memberships(id,relationship_id,tier,starts_on,ends_on,initial_months,status) values('${member}','${ending.rel}','basic',or_private.today()-85,or_private.today()+5,3,'active');
    insert into notifications(recipient_id,relationship_id,kind,dedupe_key,urgency) values('${coach.id}','${ending.rel}','membership_renewal_due','membership-due:${member}:'||(or_private.today()+5),'normal')`);
  await login(page, coach);
  await page.goto("/coach?show=ending");
  const row = page.locator(".queue > li:visible").filter({ hasText: ending.name });
  await row.getByRole("button", { name: /^טופל/ }).click();
  await expect(row).toHaveCount(0);
  await expect.poll(() => sql(`select count(*) from notifications where relationship_id='${ending.rel}' and read_at is not null`)).toBe("1");
  await page.goto("/coach?show=ending");
  await expect(page.locator("#ending")).toBeVisible();
  await expect(row).toHaveCount(0);
});

test("pain waits first, and a message waits in the list of messages", async ({ page }) => {
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  const w = await workoutToday(coach, relationshipId);
  await rpc(trainee.client, "report_pain_v1", { p_relationship_id: relationshipId, p_calendar_workout_id: w.calendarId, p_notes: "כאב בברך", p_operation_id: randomUUID() });
  await rpc(trainee.client, "send_chat_message_v1", { p_relationship_id: relationshipId, p_client_message_id: randomUUID(), p_body: "אפשר להחליף תרגיל?", p_mentions: [] });
  await login(page, coach);
  await page.goto("/coach");
  const rows = page.locator(".queue > li:visible");
  await expect(rows.first()).toContainText("כאב בברך");
  await expect(rows).toHaveCount(1);

  // Answer and close in one press, from the list.
  await rows.first().getByRole("button", { name: /מענה לדיווח/ }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "שליחה וסימון כטופל" }).click();
  await expect(sheet.getByText("כתבי תשובה")).toBeVisible();
  await sheet.getByRole("textbox").fill("עצרי את התרגיל, נדבר הערב");
  await sheet.getByRole("button", { name: "שליחה וסימון כטופל" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(rows.filter({ hasText: "כאב בברך" })).toHaveCount(0);
  expect(sql(`select count(*) from chat_messages where relationship_id='${relationshipId}' and sender_id='${coach.id}' and body like 'עצרי%'`)).toBe("1");
  expect(sql(`select count(*) from notifications where relationship_id='${relationshipId}' and kind='pain_reported' and read_at is null`)).toBe("0");

  await page.getByRole("navigation", { name: "תמונת מצב" }).getByRole("link", { name: /הודעות חדשות/ }).click();
  await rows.filter({ hasText: "אפשר להחליף" }).getByRole("link", { name: "לתשובה" }).click();
  await expect(page).toHaveURL(new RegExp(`/coach/messages/${relationshipId}`));
});

test("the first steps lead a new coach on, and leave after the first planned workout", async ({ page }) => {
  const { coach, relationshipId } = await coachAndTrainee();
  await rpc(admin, "grant_owner_v1", { p_profile_id: coach.id });
  await login(page, coach);
  await page.goto("/coach");
  const first = page.getByRole("region", { name: "צעדים ראשונים" });
  await expect(first.getByRole("link")).toHaveCount(3);
  await expect(first.getByRole("link", { name: /הזמנת מתאמנת/ })).toContainText("בוצע");
  await expect(first.getByRole("link", { name: /תוכנית ראשונה/ })).toContainText("לביצוע");
  await workoutToday(coach, relationshipId);
  await page.reload();
  await expect(page.getByRole("navigation", { name: "תמונת מצב" })).toBeVisible();
  await expect(first).toHaveCount(0);
});

test("the settings are one short list, and an old address still arrives", async ({ page }) => {
  const { coach } = await coachAndTrainee();
  await login(page, coach);
  const rows = page.getByRole("navigation", { name: "נושאי ההגדרות" }).getByRole("link");
  await page.goto("/coach/settings");
  await expect(rows, "reminders, tracking, workout defaults and the account for a coach who does not own the business").toHaveCount(4);
  for (const key of ["prices", "privacy", "leads"]) expect((await page.goto(`/coach/settings/${key}`))!.status(), key).toBe(404);
  await rpc(admin, "grant_owner_v1", { p_profile_id: coach.id });
  await page.goto("/coach/settings");
  await expect(rows.filter({ hasText: /מחירון|הזזה וביטול/ })).toHaveCount(2);
  await expect(rows.filter({ hasText: /אתר|עסק|פרטיות|שקט|פניות/ }), "nothing about the site, the business details, legal texts or quiet hours").toHaveCount(0);
  await page.goto("/coach/settings#bk-t");
  await page.waitForURL("**/coach/settings/moves#bk-t");
  for (const gone of ["business", "alerts", "website"]) {
    await page.goto(`/coach/settings/${gone}`);
    await expect(page).toHaveURL(/\/coach\/settings$/);
  }
  await page.goto("/coach/settings?stage=new");
  await page.waitForURL("**/coach/settings/leads?stage=new");
});

test("a privacy request waits on the home page, and its page is reached from there", async ({ page }) => {
  const { coach, trainee } = await coachAndTrainee();
  await rpc(admin, "grant_owner_v1", { p_profile_id: coach.id });
  sql(`insert into privacy_requests(id,requester_id,kind,details) values(gen_random_uuid(),'${trainee.id}','export','בדיקה')`);
  await login(page, coach);
  await page.goto("/coach");
  await page.locator("#queue").getByRole("link", { name: /פרטיות/ }).click();
  await expect(page).toHaveURL(/\/coach\/settings\/privacy$/);
  await expect(page.getByRole("heading", { level: 1, name: "בקשות פרטיות" })).toBeVisible();
});
