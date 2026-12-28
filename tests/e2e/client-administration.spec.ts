import { expect, test, type Page } from "./test";
import { randomUUID } from "node:crypto";
import { auditState, reflow } from "../accessibility/check";
import { coachAndTrainee, login, rpc, sql, workoutToday, type Account } from "./fixtures";
import { unfold } from "./coach-ui";

const review = async (page: Page, label: string) => { await auditState(page, label); await reflow(page, label); };
const own = (coach: Account) => sql(`insert into or_private.owner_grants(profile_id) values('${coach.id}') on conflict do nothing`);
const day = (offset: number) => sql(`select or_private.today()+(${offset})`);
const short = (iso: string) => iso.slice(8).replace(/^0/, "") + "." + iso.slice(5, 7).replace(/^0/, "");
const guided = (page: Page, text: string | RegExp) => expect(page.locator("[data-required-guide]")).toContainText(text);

async function invite(page: Page, email: string) {
  await page.getByRole("button", { name: "הזמנת מתאמנת" }).click();
  await page.locator("#inv-email").fill(email);
  await page.getByRole("button", { name: "שליחת הזמנה" }).click();
}

test("invitations: warning for a known address, list, send again and cancel", async ({ page }) => {
  test.setTimeout(120000);
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  const other = await coachAndTrainee();
  await login(page, coach);
  await page.goto("/coach/clients");
  await expect(page.getByRole("link", { name: /הזמנות ממתינות/ })).toContainText("0");

  await invite(page, trainee.email.toUpperCase());
  await expect(page.locator("#inv-err")).toContainText("כבר שייכת ללקוחה פעילה");
  await expect(page.locator("#inv-err a")).toHaveAttribute("href", "/coach/clients/" + relationshipId);
  await page.locator("#inv-email").fill(coach.email);
  await page.getByRole("button", { name: "שליחת הזמנה" }).click();
  await expect(page.locator("#inv-err")).toContainText("הכתובת של החשבון שלך");
  expect(sql(`select count(*) from or_private.invitations where coach_id='${coach.id}' and accepted_by is null`)).toBe("0");

  // Somebody else's client is not revealed. The coach gets the ordinary answer.
  await page.locator("#inv-email").fill(other.trainee.email);
  await page.getByRole("button", { name: "שליחת הזמנה" }).click();
  await expect(page.locator("#inv-link")).toBeVisible();
  const first = await page.locator("#inv-link").inputValue();
  await page.getByRole("button", { name: "סגירה" }).click();
  await page.reload();
  const list = page.locator("#invitations"), row = list.locator("li");
  await page.getByRole("link", { name: "הזמנה אחת ממתינה" }).first().click();
  await expect(page).toHaveURL(/f=invited/);
  await expect(list.locator("li")).toHaveCount(1);
  await expect(list).toContainText("בתוקף עד " + short(day(7)));
  // Nothing was mailed here, so the address is not known and there is nowhere to send to.
  await expect(list.getByRole("button", { name: "שליחה שוב" })).toHaveCount(0);

  // The mail provider reported that the message came back.
  sql(`insert into auth.email_outbox(idempotency_key,kind,recipient_email,subject,body_text,status,delivery_status)
    select 'invitation:'||id,'invite','${other.trainee.email}','s','b','sent','bounced' from or_private.invitations where coach_id='${coach.id}' and accepted_by is null`);
  await page.reload();
  await expect(list).toContainText(other.trainee.email);
  await expect(list).toContainText("המייל לא הגיע");
  await review(page, "pending invitations");
  // Until the list is read again, slowly here, the row still shows the earlier invitation. A question opened on it would close by itself.
  let waiting = 0;
  await page.route(/\/coach\/clients\?.*_rsc=/, async (route) => {
    if (route.request().headers()["next-router-prefetch"]) return route.continue();
    waiting++; await new Promise((r) => setTimeout(r, 2500)); await route.fulfill({ response: await route.fetch() }); waiting--;
  });
  await list.getByRole("button", { name: /שליחה שוב/ }).click();
  await expect(page.locator("#inv-link")).toBeVisible();
  const second = await page.locator("#inv-link").inputValue();
  expect(second).not.toBe(first);
  await page.getByRole("button", { name: "סגירה" }).click();
  await expect(list.locator("li")).toHaveCount(1);
  await expect(list.getByRole("button", { name: /ביטול/ })).toBeDisabled();
  await list.getByRole("button", { name: /ביטול/ }).click();
  await expect(page.getByRole("dialog")).toContainText("יפסיק לעבוד מיד");
  expect(waiting).toBe(0);
  await page.unroute(/\/coach\/clients\?.*_rsc=/);
  await expect(page.getByRole("dialog")).toContainText("יפסיק לעבוד מיד");
  await review(page, "cancel an invitation");
  await page.getByRole("button", { name: "ביטול ההזמנה" }).click();
  await expect(row).toHaveCount(0);
  await expect(list).toContainText("אין הזמנות ממתינות");

  for (const link of [first, second]) {
    const token = new URL(link).searchParams.get("token")!;
    await expect(rpc(other.trainee.client, "accept_invitation_v1", { p_token: token })).rejects.toThrow(/invitation_unavailable/);
  }
});

test("ending the coaching says what happens, closes both sides, keeps history, and an invitation opens it again", async ({ page, browser }) => {
  test.setTimeout(150000);
  const { coach, trainee, relationshipId: id } = await coachAndTrainee();
  own(coach);
  await workoutToday(coach, id);
  sql(`insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months) values('${id}','basic',or_private.today()-2,or_private.today()+90,3)`);
  await rpc(trainee.client, "send_chat_message_v1", { p_relationship_id: id, p_client_message_id: randomUUID(), p_body: "הודעה מלפני הסיום", p_mentions: [] });
  await login(page, coach);
  await page.goto(`/coach/clients/${id}?tab=membership`);
  await page.getByRole("button", { name: "סיום הליווי…" }).click();
  const dialog = page.getByRole("dialog");
  for (const text of ["נסגרת מיד", "שום דבר לא נמחק", "אימונים שנקבעו ביומן", "לא מחזיר כסף", short(day(90))]) await expect(dialog).toContainText(text);
  await review(page, "end coaching");
  // Nothing happens before the sentence is ticked, or after stepping back.
  await dialog.getByRole("button", { name: "סיום הליווי", exact: true }).click();
  await guided(page, "צריך לסמן");
  await dialog.getByRole("button", { name: "חזרה" }).click();
  expect(sql(`select active from coach_trainees where id='${id}'`)).toBe("t");
  await page.getByRole("button", { name: "סיום הליווי…" }).click();
  await expect(dialog.getByRole("checkbox")).not.toBeChecked();
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "סיום הליווי", exact: true }).click();
  await page.waitForURL(/ended=1/);
  await expect(page.getByRole("status").filter({ hasText: "הליווי הסתיים" })).toBeVisible();
  await review(page, "coaching ended");
  expect(sql(`select r.active||' '||m.status||' '||(select count(*) from chat_messages c where c.relationship_id=r.id)||' '||(select count(*) from calendar_workouts c where c.relationship_id=r.id)
    from coach_trainees r join memberships m on m.relationship_id=r.id where r.id='${id}'`)).toBe("false active 1 1");
  await page.getByRole("link", { name: "לא פעילות" }).first().click();
  await expect(page.getByText("הליווי נסגר").first()).toBeVisible();
  expect((await page.goto("/coach/messages/" + id))!.status()).toBe(404);

  const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const client = await ctx.newPage();
  await login(client, trainee);
  await client.goto("/app");
  await expect(client.getByText("החשבון עוד לא מחובר לאור")).toBeVisible();
  await client.goto("/app/messages");
  await expect(client.getByText("הודעה מלפני הסיום")).toHaveCount(0);

  const again = await rpc<{ token: string }>(coach.client, "create_invitation_v1", { p_email: trainee.email });
  await rpc(trainee.client, "accept_invitation_v1", { p_token: again.token });
  await page.goto("/coach/messages/" + id);
  await expect(page.getByText("הודעה מלפני הסיום")).toBeVisible();
  await ctx.close();
});

test("renewal shows the new end date first; freezes are checked, saved and undone", async ({ page }) => {
  test.setTimeout(150000);
  const { coach, relationshipId: id } = await coachAndTrainee();
  own(coach);
  // The policy goes with the group terms that are already current, so nothing changes for a membership without a policy.
  sql(`insert into membership_policies(terms_id,response_window,operating_hours,freeze_max_days,freeze_notice_days,freeze_extends_term,approved_at)
      values(or_private.active_content('terms','group'),'Synthetic','{}',10,2,true,now()) on conflict do nothing;
    insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months,initial_sessions,remaining_sessions,policy_id)
      select '${id}','group',or_private.today()-2,or_private.today()+80,3,24,5,p.id from membership_policies p where p.terms_id=or_private.active_content('terms','group')`);
  const ends = () => sql(`select ends_on||' '||coalesce(remaining_sessions,0) from memberships where relationship_id='${id}'`);
  await login(page, coach);
  await page.goto(`/coach/clients/${id}?tab=membership`);
  await unfold(page, "הקפאה");
  const panel = page.locator("section[aria-labelledby=ms-t]"), save = panel.getByRole("button", { name: "הקפאת מסגרת" });
  await expect(panel).toContainText("עד 10 ימים");
  await expect(panel).toContainText("2 ימים מראש");
  const before = ends();

  const refused = async (from: number, to: number, field: string, text: string) => {
    await page.locator("#fr-s").fill(day(from)); await page.locator("#fr-e").fill(day(to)); await save.click();
    await guided(page, text);
    await expect(page.locator(field)).toBeFocused();
    await expect(page.locator("#fr-e")).toHaveValue(day(to));
    expect(ends()).toBe(before);
  };
  await refused(10, 8, "#fr-e", "אחרי תחילת ההקפאה");
  await refused(10, 10, "#fr-e", "אחרי תחילת ההקפאה");
  await refused(10, 21, "#fr-e", "עד 10 ימים");
  await refused(-1, 3, "#fr-s", "מהיום והלאה");
  // The notice is checked by the database.
  await page.locator("#fr-s").fill(day(1)); await page.locator("#fr-e").fill(day(3)); await save.click();
  await expect(panel.getByText("יש לבדוק את תאריכי ההקפאה", { exact: false })).toBeVisible();
  expect(ends()).toBe(before);
  await page.locator("#fr-s").fill(day(10)); await page.locator("#fr-e").fill(day(20)); await save.click();
  await expect(panel.getByText("ההקפאה נשמרה.")).toBeVisible();
  expect(ends()).toBe(day(90) + " 5");
  await expect(panel.getByRole("listitem")).toContainText(short(day(20)));
  await review(page, "membership with a freeze");
  await panel.getByRole("button", { name: "ביטול ההקפאה" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("יחזור ל־" + short(day(80)));
  await review(page, "undo a freeze");
  await dialog.getByRole("button", { name: "ביטול ההקפאה" }).click();
  await expect(panel.getByText("ההקפאה בוטלה.")).toBeVisible();
  await expect(panel.getByRole("listitem")).toHaveCount(0);
  expect(ends()).toBe(before);

  const next = sql(`select (or_private.today()+80+interval '3 months')::date`);
  await panel.getByRole("button", { name: "חידוש מסגרת" }).click();
  await expect(dialog).toContainText(short(next));
  await expect(dialog).toContainText("תתחיל מחדש");
  await review(page, "renewal");
  await dialog.getByRole("button", { name: "חזרה" }).click();
  expect(ends()).toBe(before);
  await panel.getByRole("button", { name: "חידוש מסגרת" }).click();
  await dialog.getByRole("button", { name: "חידוש", exact: true }).dblclick();
  await expect(panel.getByText("המסגרת חודשה.")).toBeVisible();
  expect(ends()).toBe(next + " 24");
});

test("contact details lead to the field that was refused and keep what was typed", async ({ page }) => {
  const { coach, relationshipId: id } = await coachAndTrainee();
  own(coach);
  await login(page, coach);
  await page.goto("/coach/clients/" + id + "?tab=membership");
  await unfold(page, "פרטי קשר");
  const save = page.getByRole("button", { name: "שמירת פרטי קשר" });
  await page.locator("#cc-c").fill("רמת השרון");
  for (const [field, value, text] of [["#cc-p", "abc", "מספר עם ספרות"], ["#cc-e", "a@b", "כתובת האימייל"], ["#cc-p", "", "לא להשאיר אותו ריק"], ["#cc-n", "", "שדה חובה"]]) {
    const before = await page.locator(field).inputValue();
    await page.locator(field).fill(value);
    await save.click();
    await guided(page, text);
    await expect(page.locator(field)).toBeFocused();
    await expect(page.locator(field)).toHaveValue(value);
    await expect(page.locator("#cc-c")).toHaveValue("רמת השרון");
    await page.locator(field).fill(before);
  }
  await page.locator("#cc-p").fill("050-7654321");
  await save.click();
  await expect(page.getByText("פרטי הקשר עודכנו.")).toBeVisible();
  expect(sql(`select phone||' '||city from onboarding where relationship_id='${id}'`)).toBe("050-7654321 רמת השרון");
});

test("a second coach's invitation neither replaces the first coach nor reveals one", async ({ page }) => {
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  const second = await coachAndTrainee();
  const { token } = await rpc<{ token: string }>(second.coach.client, "create_invitation_v1", { p_email: trainee.email });
  await login(page, trainee);
  await page.goto("/join?token=" + token);
  await page.getByRole("button", { name: "אישור הזמנה" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("כבר יש לך ליווי פעיל");
  await review(page, "a second invitation");
  await page.getByRole("link", { name: "חזרה לליווי שלי" }).click();
  await expect(page).toHaveURL(/\/app/);
  expect(sql(`select id from coach_trainees where trainee_id='${trainee.id}' and active`)).toBe(relationshipId);
  // The second coach sees an ordinary invitation that nobody used yet.
  expect(sql(`select count(*) from or_private.invitations where coach_id='${second.coach.id}' and accepted_by is null`)).toBe("1");
  expect(sql(`select count(*) from coach_trainees where coach_id='${coach.id}' and trainee_id='${trainee.id}' and active`)).toBe("1");
});

test("a pressed control keeps its place and size", async ({ page }) => {
  const { coach } = await coachAndTrainee();
  await login(page, coach);
  for (const path of ["/coach", "/coach/clients", "/coach/calendar"]) {
    await page.goto(path);
    const controls = page.locator("main .btn:visible");
    for (let i = 0; i < Math.min(await controls.count(), 4); i++) {
      const control = controls.nth(i);
      await control.scrollIntoViewIfNeeded();
      const before = (await control.boundingBox())!;
      await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(120);
      const pressed = await control.boundingBox();
      await page.mouse.move(0, 0);
      await page.mouse.up();
      expect(pressed, `${path} control ${i}`).toEqual(before);
    }
  }
});
