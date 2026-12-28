import { expect, test } from "./test";
import { auditState, reflow } from "../accessibility/check";
import { coachAndTrainee, login, sql } from "./fixtures";

const member = (id: string, tier = "basic") => sql(`insert into public.memberships(relationship_id,tier,starts_on,ends_on,initial_months)
  values('${id}','${tier}',or_private.today()-2,or_private.today()+90,3)`);

test("one follow-up schedule covers every trainee, and a personal one replaces it", async ({ page }) => {
  test.setTimeout(120000);
  const { coach, relationshipId: id } = await coachAndTrainee();
  member(id);
  sql(`insert into or_private.owner_grants(profile_id) values ('${coach.id}')`);
  sql(`update onboarding set birth_date=(or_private.today()-interval '24 years')::date,age_years=null where relationship_id='${id}'`);
  const rows = () => sql(`select coalesce(string_agg(tier||':'||cadence||':'||also_monthly||':'||enabled,' ' order by tier),'') from checkin_schedules where coach_id='${coach.id}' and tier is not null`);
  await login(page, coach);
  await page.goto("/coach/settings/tracking");
  const all = page.locator("#followup"), saved = page.locator(".undo-bar");
  const on = all.getByRole("switch", { name: "לשלוח שאלון קבוע לכולם" });
  await expect(on).not.toBeChecked();
  await on.click();
  await expect(saved).toContainText("נשמר");
  expect(rows()).toBe("basic:monthly:false:true group:monthly:false:true personal:monthly:false:true premium:weekly:true:true");
  await all.getByLabel("בשעה").fill("09:30");
  await expect(all).toContainText("בשעה 09:30");
  await all.getByRole("radio", { name: "פעם בשבועיים", exact: true }).click();
  await expect.poll(rows).toContain("basic:fortnightly:false:true");
  // Taking it back returns only the last choice.
  await saved.getByRole("button", { name: "ביטול" }).click();
  await expect(all.getByRole("radio", { name: "פעם בחודש" })).toBeChecked();
  await expect.poll(rows).toContain("basic:monthly:false:true");
  expect(sql(`select distinct to_char(local_time,'HH24:MI') from checkin_schedules where coach_id='${coach.id}'`)).toBe("09:30");
  // A day that has passed is not saved, and the field says why.
  const date = all.getByLabel("השאלון הבא");
  await date.fill("1999-01-01");
  await date.blur();
  await expect(date).toBeFocused();
  await expect(page.locator("[data-gap-note]")).toHaveCount(1);
  await reflow(page, "follow-up default");
  await auditState(page, "follow-up default");

  await page.goto("/coach/clients/" + id + "?tab=membership");
  await expect(page.getByText("גיל 24")).toBeVisible();
  await page.goto("/coach/clients/" + id + "?tab=tracking");
  const personal = page.locator("#followup");
  await expect(personal.getByRole("radio", { name: "כמו לכולם" })).toBeChecked();
  await expect(personal).toContainText("בשעה 09:30");
  await personal.getByRole("radio", { name: "תזמון אישי", exact: true }).click();
  await personal.getByRole("radio", { name: "פעם בשבוע", exact: true }).click();
  await expect(personal).toContainText("שאלון שבועי שייך למסלול PREMIUM");
  await expect.poll(() => sql(`select cadence||' '||any_plan||' '||enabled from checkin_schedules where relationship_id='${id}'`)).toBe("weekly true true");
  await reflow(page, "personal follow-up");
  await auditState(page, "personal follow-up");
  await personal.getByRole("radio", { name: "בלי שאלון קבוע", exact: true }).click();
  await expect(personal).toContainText("לא מגיע שאלון קבוע.");
  await expect.poll(() => sql(`select enabled from checkin_schedules where relationship_id='${id}'`)).toBe("f");
  await personal.getByRole("radio", { name: "כמו לכולם", exact: true }).click();
  await expect.poll(() => sql(`select count(*) from checkin_schedules where relationship_id='${id}'`)).toBe("0");
});

test("a questionnaire is sent by hand, once, and the trainee fills in a weekly one outside PREMIUM", async ({ page, browser }) => {
  test.setTimeout(120000);
  const { coach, trainee, relationshipId: id } = await coachAndTrainee();
  await login(page, coach);
  await page.goto(`/coach/clients/${id}?tab=tracking`);
  await expect(page.getByText("שאלונים נשלחים רק כשיש מסלול פעיל.")).toBeVisible();
  await expect(page.getByRole("button", { name: "לשלוח שאלון עכשיו" })).toHaveCount(0);
  member(id);
  await page.reload();
  const panel = page.locator("#followup");
  await panel.getByRole("radio", { name: "תזמון אישי", exact: true }).click();
  await panel.getByRole("radio", { name: "פעם בשבוע", exact: true }).click();
  await expect.poll(() => sql(`select cadence from checkin_schedules where relationship_id='${id}'`)).toBe("weekly");
  await panel.getByRole("button", { name: "לשלוח שאלון עכשיו" }).click();
  await expect(panel.getByRole("status")).toContainText("השאלון נשלח");
  sql(`update checkins set requested_at=now()-interval '5 minutes' where relationship_id='${id}'`);
  await panel.getByRole("button", { name: "לשלוח שאלון עכשיו" }).click();
  await expect(panel.getByRole("alert")).toContainText("כבר מחכה שאלון שעוד לא מולא");
  const checkin = sql(`select id from checkins where relationship_id='${id}' and scheduled_date-period_start=7`);
  const context = await browser.newContext(), other = await context.newPage();
  await login(other, trainee);
  await other.goto(`/app/checkin/${checkin}`);
  await expect(other.getByRole("heading", { name: "שאלון מעקב" })).toBeVisible();
  await expect(other.getByText("סרטוני טכניקה")).toHaveCount(0);
  await context.close();
});
