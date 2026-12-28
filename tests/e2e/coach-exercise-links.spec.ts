import { randomUUID } from "node:crypto";
import { test, expect } from "./test";
import { coachAndTrainee, login, rpc, sql, workoutToday } from "./fixtures";

test("coach links an alternative and bonus, stale changes fail, trainee keeps logged items after withdrawal",async ({page,browser})=>{
  const {coach,trainee,relationshipId}=await coachAndTrainee();
  const w=await workoutToday(coach,relationshipId);
  const extra=randomUUID();
  await rpc(coach.client,"save_exercise_v1",{p_id:extra,p_name:"תוספת בדיקה",p_category:"גב",p_instructions:"הנחיה לבדיקה",p_equipment:[],p_notes:""});
  const other=await browser.newPage();
  try {
    await login(page,coach);
    await page.goto("/coach/programs/exercises");
    await page.getByText("סקוואט בדיקה",{exact:true}).click();
    await page.getByRole("button",{name:"ניהול חלופות"}).click();
    const panel=page.getByRole("dialog");
    const select=panel.getByLabel("תרגיל להוספה");
    await select.selectOption(extra);
    const revision=Number(sql(`select revision from exercises where id='${w.exercises[0]}'`));
    await rpc(coach.client,"set_exercise_alternative_v2",{
      p_exercise_id:w.exercises[0],p_alternative_id:w.exercises[1],p_enabled:true,p_expected_revision:revision
    });
    await panel.getByRole("button",{name:"הוספת חלופה"}).click();
    await expect(panel.getByRole("alert")).toContainText("הרשימה השתנתה");
    await panel.getByRole("button",{name:"רענון הרשימה"}).click();
    await expect(select).toHaveValue(extra);
    await panel.getByRole("button",{name:"הוספת חלופה"}).click();
    await expect(panel.getByRole("button",{name:"הסרת תוספת בדיקה"})).toBeVisible();
    await panel.getByRole("button",{name:"סגירה"}).click();
    await page.goto("/coach/clients/"+relationshipId+"?tab=training");
    await page.getByRole("button",{name:"תרגילי בונוס"}).click();
    await panel.getByLabel("חיפוש במאגר התרגילים").fill("תוספת");
    await select.selectOption(extra);
    await panel.getByLabel("סטים",{exact:true}).fill("2");
    await panel.getByLabel("חזרות בכל סט").fill("12");
    await panel.getByLabel("מנוחה בשניות").fill("35");
    await panel.getByRole("button",{name:"הוספת בונוס"}).click();
    await expect(panel).toContainText("תוספת בדיקה · 2 סטים");
    await login(other,trainee);
    await other.getByRole("button",{name:/התחלת אימון/}).click();
    await other.getByRole("button",{name:"תרגיל חלופי"}).click();
    await other.getByRole("dialog").getByRole("button",{name:"תוספת בדיקה"}).click();
    await expect(other.getByRole("heading",{name:"תוספת בדיקה",exact:true})).toBeVisible();
    await other.getByRole("button",{name:"תוספת בדיקה",exact:true}).click();
    const bonus=other.locator(".wk-ex").nth(2);
    await expect(bonus.locator(".wk-done")).toHaveCount(2);
    await bonus.locator(".wk-done").first().click();
    await expect(other.getByRole("timer")).toHaveText("00:35");
    await expect(other.getByText("נשמר בשרת")).toBeVisible();
    await panel.getByRole("button",{name:"הסרת תוספת בדיקה"}).click();
    await panel.getByRole("button",{name:"אישור הסרה"}).click();
    await expect(panel).toContainText("אין תרגילים ברשימה זו");
    await other.reload();
    await expect(bonus.locator(".wk-done").first()).toHaveAttribute("aria-pressed","true");
    await expect(other.getByRole("button",{name:"תוספת בדיקה",exact:true})).toHaveCount(0);
    expect(sql(`select s.reps,s.rest_seconds from workout_sets s join workout_items i on i.session_id=s.session_id and i.id=s.item_id
      join workout_sessions w on w.id=s.session_id where w.calendar_workout_id='${w.calendarId}' and i.kind='bonus' and s.completed`)).toBe("12|35");
  } finally { await other.close(); }
});
