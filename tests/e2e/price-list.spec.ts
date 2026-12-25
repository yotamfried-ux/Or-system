import { randomUUID } from "node:crypto";
import { expect, test } from "./test";
import { reflow } from "../accessibility/check";
import { coachAndTrainee, login, sql } from "./fixtures";
import { unfold } from "./coach-ui";

// A package of its own, so that the prices other tests rely on do not move. It is closed again at the end.
test("the price list is edited in plain fields and a trainee keeps the price she agreed to", async ({ page }) => {
  test.setTimeout(120000);
  const { coach, relationshipId } = await coachAndTrainee();
  sql(`insert into or_private.owner_grants(profile_id) values('${coach.id}') on conflict do nothing`);
  await login(page, coach);
  const title = "מסלול בדיקה " + randomUUID().slice(0, 6), renamed = title + " פלוס";
  const versions = () => sql(`select string_agg(v.state||' '||v.price_minor||' '||coalesce(v.price_basis,'-')||' '||(v.effective_from-or_private.today()),'|' order by v.version) from plan_versions v where v.plan_id=(select plan_id from plan_versions where title='${title}' limit 1)`);
  await page.goto("/coach/settings/prices");
  const catalog = page.locator("#catalog");
  await expect(catalog.getByText(/JSON|גרסה|טיוטה/)).toHaveCount(0);
  await catalog.locator("summary", { hasText: "הוספת מסלול" }).click();
  const add = catalog.locator("details[open]");
  await add.getByLabel("שם המסלול").fill(title);
  await add.getByLabel("סוג הליווי").selectOption("personal");
  await add.getByLabel("מספר מפגשים").fill("8");
  await add.getByLabel("מחיר בשקלים").fill("1,200");
  await add.getByLabel("מה כלול").fill("אימון שבועי\nליווי בצ׳אט");
  await add.getByRole("button", { name: "הוספת המסלול" }).click();
  // What the price covers is a choice, never a guess.
  await expect(add.getByLabel("המחיר הוא")).toBeFocused();
  await add.getByLabel("המחיר הוא").selectOption("term");
  await add.getByRole("button", { name: "הוספת המסלול" }).click();
  await expect(page.locator("[data-required-guide]")).toContainText("בלי פסיקים");
  await expect(add.getByLabel("מה כלול")).toHaveValue("אימון שבועי\nליווי בצ׳אט");
  await add.getByLabel("מחיר בשקלים").fill("1200");
  await add.getByRole("button", { name: "הוספת המסלול" }).click();
  const row = catalog.locator("details").filter({ has: page.locator("summary", { hasText: title }) });
  await expect(row.locator("summary")).toContainText("8 מפגשים");
  expect(versions()).toBe("published 120000 term 0");
  await reflow(page, "price list");

  await page.goto(`/coach/clients/${relationshipId}?tab=membership`);
  await page.getByLabel("מסלול", { exact: true }).selectOption({ label: title });
  await page.getByRole("button", { name: "פתיחת מסגרת" }).click();
  await page.getByRole("button", { name: "אישור ופתיחת המסגרת" }).click();
  await expect(page.getByText("המסגרת נפתחה.")).toBeVisible();

  await page.goto("/coach/settings/prices");
  await row.locator("summary").click();
  await expect(row).toContainText("המחיר שסוכם איתה נשאר גם בחידוש");
  await row.getByLabel("שם המסלול").fill(renamed);
  await row.getByLabel("מחיר בשקלים").fill("1400");
  await row.getByLabel("בתוקף מ־").fill(sql("select or_private.today()+7"));
  await row.getByRole("button", { name: "שמירת השינוי" }).click();
  await expect(row.getByText("שינוי שממתין", { exact: true })).toBeVisible();
  await expect(row.locator("summary")).toContainText("1,200");
  expect(versions()).toBe("published 120000 term 0|published 140000 term 7");
  await row.getByRole("button", { name: "ביטול השינוי" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "ביטול השינוי" }).click();
  await expect(row.getByText("שינוי שממתין", { exact: true })).toHaveCount(0);
  await row.getByLabel("מחיר בשקלים").fill("1300");
  await row.getByLabel("בתוקף מ־").fill(sql("select or_private.today()"));
  await row.getByRole("button", { name: "שמירת השינוי" }).click();
  await expect(row.locator("summary")).toContainText("1,300");
  expect(sql(`select price_minor from memberships where relationship_id='${relationshipId}' and status='active'`)).toBe("120000");

  // Another device saved in between: nothing is lost and nothing is overwritten.
  const other = await page.context().newPage();
  await other.goto("/coach/settings/prices");
  const second = other.locator("#catalog details").filter({ has: other.locator("summary", { hasText: title }) });
  await second.locator("summary").click();
  await row.getByLabel("המסלול מוצע למצטרפות חדשות").uncheck();
  await row.getByRole("button", { name: "שמירת השינוי" }).click();
  await expect(row.locator("summary")).toContainText("לא מוצע");
  await second.getByLabel("מחיר בשקלים").fill("999");
  await second.getByRole("button", { name: "שמירת השינוי" }).click();
  await expect(second.getByRole("alert")).toContainText("המחירון השתנה");
  await expect(second.getByLabel("מחיר בשקלים")).toHaveValue("999");
  await other.close();
  await page.goto(`/coach/clients/${relationshipId}?tab=membership`);
  await expect(page.locator(".cp-dl")).toContainText("1,200");
  if (await page.getByText("מעבר למסלול אחר").count()) {
    await unfold(page, "מעבר למסלול אחר");
    await expect(page.getByLabel("מעבר למסלול חדש").locator("option", { hasText: title })).toHaveCount(0);
  }
});
