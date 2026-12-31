import { expect, test } from "./test";
import type { Page } from "./test";
import { admin, coachAndTrainee, extraRoster, login, onboard, rpc, sql, workoutToday, type Account } from "./fixtures";

/** One rule: the sentence and the step are the same in the list and on the card, and who waits is who is counted. */
const row = (page: Page, name: string) => page.locator(".cl-card").filter({ hasText: name });
/** The owner also sees the trainees of other coaches, so each test looks for its own. */
const list = (page: Page, q: string, f = "all") => page.goto(`/coach/clients?f=${f}&q=${encodeURIComponent(q)}`);
const named = (label: string, ids: string[]) => sql(`update profiles p set display_name='${label} '||x.n from unnest(array['${ids.join("','")}']::uuid[]) with ordinality x(id,n) where p.id=x.id;
  update onboarding o set full_name=p.display_name from coach_trainees r join profiles p on p.id=r.trainee_id where r.id=o.relationship_id and p.id=any(array['${ids.join("','")}']::uuid[])`);
async function agree(page: Page, id: string, name: string, text: string | RegExp, step?: string) {
  await list(page, name);
  const said = row(page, name).locator(".now");
  await expect(said.locator(".now__t")).toHaveText(text);
  const words = await said.locator(".now__t").innerText();
  const href = await said.getByRole("link").first().getAttribute("href", { timeout: 1000 }).catch(() => null);
  if (step) expect(href).toBe(step);
  await page.goto(`/coach/clients/${id}`);
  const card = page.locator(".cp-now .now");
  await expect(card.locator(".now__t")).toHaveText(words);
  if (href) await expect(card.getByRole("link")).toHaveAttribute("href", href);
}
const term = (rel: string, from: number, to: number, status = "active") =>
  sql(`insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months,status) values('${rel}','basic',or_private.today()+${from},or_private.today()+${to},3,'${status}') returning id`).split("\n")[0];

test("the list, the card and the home page say the same, from joining to training", async ({ page }) => {
  test.setTimeout(150_000);
  const { coach, trainee, relationshipId: id } = await coachAndTrainee({ onboarded: false });
  await rpc(admin, "grant_owner_v1", { p_profile_id: coach.id });
  trainee.name = `מתאמנת ${id.slice(0, 8)}`;
  sql(`update profiles set display_name='${trainee.name}' where id='${trainee.id}'`);
  await login(page, coach);
  const name = `מתאמנת ${id.slice(0, 8)}`;
  /** The number beside a filter, in the window that holds all of them. */
  const waiting = async (count: string, why?: string) => {
    await page.getByRole("button", { name: /^סינון/ }).click();
    await expect(page.getByRole("dialog").locator(".choice").filter({ hasText: "דורשות טיפול" }), why).toContainText(count);
    await page.keyboard.press("Escape");
  };

  await agree(page, id, name, "הצטרפות חדשה, שאלון ההיכרות עוד לא מולא", `/coach/messages/${id}`);
  await list(page, name);
  await waiting("0", "the trainee has the next step");
  await expect(row(page, name)).toContainText("יופיעו כאן אחרי פתיחת מסגרת");
  await expect(row(page, name)).not.toContainText(/0\/0|לא הוגדר|—/);

  await onboard(trainee as Account, id, "basic");
  await agree(page, id, name, "שאלון ההיכרות מולא, ועוד אין מסגרת", `/coach/clients/${id}?tab=membership#term`);
  await page.goto("/coach");
  await expect(page.locator("#queue").getByRole("link", { name: `אין מסגרת ל${name}` })).toBeVisible();
  await list(page, name);
  await row(page, name).getByRole("link", { name: /^פתיחת מסגרת/ }).click();
  await expect(page.locator("#term"), "the step lands where it is done").toBeInViewport();

  term(id, 0, 90);
  await agree(page, id, name, "יש מסגרת, ועוד אין תוכנית אימון", `/coach/programs/for/${id}`);
  await page.goto("/coach");
  await expect(page.locator("#queue").getByRole("link", { name: `אין תוכנית אימון ל${name}` })).toHaveAttribute("href", `/coach/programs/for/${id}`);
  await list(page, name, "attention");
  await expect(row(page, name)).toHaveCount(1);
  await waiting("1");

  const w = await workoutToday(coach, id);
  await agree(page, id, name, /^האימון הראשון: היום, \d\d:\d\d$/);
  await list(page, name, "attention");
  await expect(row(page, name), "nothing waits for the coach").toHaveCount(0);
  await page.goto("/coach");
  await expect(page.locator(".ct-also")).not.toContainText(name);

  sql(`update calendar_workouts set state='cancelled' where id='${w.calendarId}'`);
  await agree(page, id, name, "לא נקבע אימון הבא", `/coach/programs/for/${id}`);
  await page.locator(".cp-now .now").getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(`תוכנית ל${name}`);

  await rpc(trainee.client, "report_pain_v1", { p_relationship_id: id, p_calendar_workout_id: null, p_notes: "כאב בברך", p_operation_id: crypto.randomUUID() });
  await agree(page, id, name, "דיווח כאב פתוח");
  await list(page, name);
  await row(page, name).getByRole("link", { name: /^לצפייה בדיווח/ }).click();
  await expect(page.locator("[id^='pain-']").filter({ hasText: "כאב בברך" }).first()).toBeInViewport();
});

test("later, ending, ended and closed each say so, and only the first two filters hold them", async ({ page }) => {
  const { coach } = await coachAndTrainee();
  await rpc(admin, "grant_owner_v1", { p_profile_id: coach.id });
  const [later, ending, ended, frozen, closed] = extraRoster(coach, 5), label = `מצב ${later.rel.slice(0, 8)}`;
  sql(`set session_replication_role=replica; insert into onboarding(relationship_id,full_name,tier,completed_at) select r.id,p.display_name,'basic',now() from coach_trainees r join profiles p on p.id=r.trainee_id where r.coach_id='${coach.id}' on conflict do nothing`);
  named(label, [later, ending, ended, frozen, closed].map((p) => p.id));
  [later, ending, ended, frozen, closed].forEach((p, i) => { p.name = `${label} ${i + 1}`; });
  term(later.rel, 4, 94); term(ending.rel, -80, 5); term(ended.rel, -100, -3, "expired"); term(closed.rel, -20, 70);
  const m = term(frozen.rel, -5, 85);
  sql(`insert into membership_freezes(id,membership_id,starts_on,ends_on) values(gen_random_uuid(),'${m}',or_private.today()-1,or_private.today()+6)`);
  sql(`update coach_trainees set active=false,closed_at=now() where id='${closed.rel}'`);
  await login(page, coach);
  await list(page, label);
  await expect(row(page, later.name)).toContainText("המסגרת מתחילה ב־");
  await expect(row(page, later.name).locator(".cl-card__h")).toContainText("בהצטרפות");
  await expect(row(page, ended.name)).toContainText("המסגרת הסתיימה לפני 3 ימים ולא נפתחה חדשה");
  await expect(row(page, ending.name)).toContainText("עוד 5 ימים");
  await expect(row(page, closed.name)).toContainText("הליווי נסגר");
  await expect(row(page, closed.name).getByRole("link")).toHaveCount(0);
  await list(page, label, "ending");
  await expect(page.locator(".cl-card")).toHaveCount(1);
  await expect(row(page, ending.name)).toHaveCount(1);
  await list(page, label, "attention");
  await expect(row(page, closed.name)).toHaveCount(0);
  const held = await page.locator(".cl-card").count();
  await page.getByRole("button", { name: /^סינון/ }).click();
  await expect(page.getByRole("dialog").locator(".choice:has(input[value=attention]) .num")).toHaveText(String(held));
});
