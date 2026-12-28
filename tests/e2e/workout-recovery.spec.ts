import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "./test";
import { coachAndTrainee, login, rpc, sql, workoutToday } from "./fixtures";

// These tests hold back and drop requests of the page, which the browser does not offer them while a service worker is in between.
test.use({serviceWorkers:"block"});

async function openWorkout(page: Page, extras = false) {
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  const w = await workoutToday(coach, relationshipId);
  if (extras) {
    const extra = randomUUID();
    await rpc(coach.client, "save_exercise_v1", {p_id:extra,p_name:"תרגיל נוסף",p_category:"רגליים",p_equipment:[],p_instructions:"הנחיות לתרגיל הנוסף",p_notes:""});
    sql(`insert into exercise_videos(id,exercise_id,url,origin,reviewed_by,reviewed_at) values
      (gen_random_uuid(),'${w.exercises[0]}','https://demo.example.test/original','coach','${coach.id}',now()),
      (gen_random_uuid(),'${extra}','https://demo.example.test/alternative','coach','${coach.id}',now())`);
    await rpc(coach.client, "set_exercise_alternative_v2", {p_expected_revision:Number(sql(`select revision from exercises where id='${w.exercises[0]}'`)),p_exercise_id:w.exercises[0],p_alternative_id:extra,p_enabled:true});
    await rpc(coach.client, "set_trainee_bonus_v1", {p_relationship_id:relationshipId,p_exercise_id:extra,p_prescription:[{reps:6,rest_seconds:30}]});
  }
  const s = await rpc<{id:string;revision:number}>(trainee.client,"open_workout_v1",{p_calendar_workout_id:w.calendarId});
  const item = sql(`select id from workout_items where session_id='${s.id}' order by group_order,exercise_order limit 1`);
  await login(page, trainee);
  await page.goto("/app/workout/" + w.calendarId);
  await expect(page.getByRole("heading",{name:"סקוואט בדיקה"})).toBeVisible();
  const weight = page.getByLabel("משקל בקילוגרם, סט 1").first();
  const setWeight = async (value:string) => { await weight.fill(value); await weight.blur(); };
  const saved = page.getByRole("status").filter({hasText:"נשמר בשרת"});
  const dbWeight = () => sql(`select coalesce(weight_kg::text,'empty') from workout_sets where session_id='${s.id}' and item_id='${item}' and ordinal=1`);
  const remote = (value:number,rev=Number(s.revision)) => rpc(trainee.client,"sync_workout_v1",{
    p_session_id:s.id,p_operation_id:randomUUID(),p_base_revision:rev,p_command:{type:"set",item_id:item,ordinal:1,weight_kg:value}
  });
  return {weight, setWeight, saved, dbWeight, remote, session:s.id};
}

test("a second edit cannot report success while the first server response is delayed",async ({page}) => {
  const {setWeight,saved,dbWeight} = await openWorkout(page);
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release=resolve; });
  await page.route("**/app/workout/*", async route => {
    if (route.request().method() === "POST") await waiting;
    await route.continue();
  });
  try {
    await setWeight("20");
    await expect(saved).toHaveCount(0);
    await setWeight("30");
    await expect(page.getByText(/נשלח לשרת/)).toBeVisible({timeout:3000});
    expect(dbWeight()).toBe("empty");
  } finally { release(); }
  await expect(saved).toBeVisible();
  expect(dbWeight()).toBe("30");
});

test("an offline edit survives reload, then the trainee can explicitly keep the server value",async ({page,context}) => {
  const {setWeight,remote,dbWeight} = await openWorkout(page);
  await context.setOffline(true);
  await setWeight("37.5");
  await expect(page.getByText(/נשמר במכשיר בלבד/)).toBeVisible();
  await remote(29);
  // Revisit the document with the server reachable but sync still offline.
  const url = page.url();
  await page.close();
  const resume=await context.newPage();
  await resume.addInitScript(() => Object.defineProperty(navigator,"onLine",{configurable:true,value:false}));
  await context.setOffline(false);
  await resume.goto(url);
  await expect(resume.getByText(/נשמר במכשיר בלבד/)).toBeVisible();
  const restored = resume.getByLabel("משקל בקילוגרם, סט 1").first();
  await expect(restored).toHaveValue("37.5",{timeout:3000});
  await resume.evaluate(() => { Reflect.deleteProperty(navigator,"onLine"); window.dispatchEvent(new Event("online")); });
  await expect(resume.getByText(/האימון עודכן בינתיים/)).toBeVisible();
  expect(dbWeight()).toBe("29");
  await resume.getByRole("button",{name:"להציג את הגרסה השמורה"}).click();
  await expect(restored).toHaveValue("29");
  await expect(resume.getByText("נשמר בשרת")).toBeVisible();
  await resume.close();
});

test("reconciliation preserves a deliberate clear after a nonzero edit, including a concurrent change to zero",async ({page,context}) => {
  const {setWeight,remote,dbWeight,saved} = await openWorkout(page);
  await context.setOffline(true);
  await setWeight("25");
  await setWeight("");
  await remote(0);
  await context.setOffline(false);
  await expect(page.getByText(/האימון עודכן בינתיים/)).toBeVisible();
  await page.getByRole("button",{name:"לשמור את השינויים שלי"}).click();
  await expect(saved).toBeVisible();
  expect(dbWeight()).toBe("empty");
});

test("a failed local edit stays visibly unsaved until retry actually writes it",async ({page}) => {
  const {setWeight,dbWeight,saved} = await openWorkout(page);
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key,value) {
      if (key.startsWith("or.workout.queue.")) {
        Storage.prototype.setItem=write;
        throw new DOMException("quota","QuotaExceededError");
      }
      return write.call(this,key,value);
    };
  });
  await setWeight("47.5");
  await expect(page.getByText(/השינוי לא נשמר במכשיר/)).toBeVisible();
  expect(dbWeight()).toBe("empty");
  await page.getByRole("button",{name:"לנסות שוב"}).click();
  await expect(saved).toBeVisible();
  expect(dbWeight()).toBe("47.5");
});

test("swap is available only before logging, and optional bonus sets do not force partial completion", async ({page}) => {
  const {saved,session} = await openWorkout(page,true);
  const demo = page.getByRole("link",{name:"סרטון הדגמה"}).first();
  await expect(demo).toHaveAttribute("href","https://demo.example.test/original");
  await page.getByRole("button",{name:"תרגיל חלופי"}).click();
  await page.getByRole("dialog").getByRole("button",{name:"תרגיל נוסף"}).click();
  await expect(page.getByRole("heading",{name:"תרגיל נוסף",exact:true})).toBeVisible();
  await expect(demo).toHaveAttribute("href","https://demo.example.test/alternative");
  await expect(page.locator(".wk-ex").first()).toContainText("הנחיות לתרגיל הנוסף");
  await page.getByRole("button",{name:"תרגיל נוסף",exact:true}).click();
  await expect(page.locator(".wk-ex")).toHaveCount(3);
  for (const article of (await page.locator(".wk-ex").all()).slice(0,2)) {
    for (const done of await article.locator(".wk-done").all()) await done.click();
  }
  await expect(saved).toBeVisible();
  await expect(page.getByRole("button",{name:"תרגיל חלופי"})).toHaveCount(0);
  await page.getByRole("button",{name:"סיום אימון"}).click();
  await page.getByRole("button",{name:"סיום ושמירה"}).click();
  await expect(page.getByText("האימון נשמר כמושלם")).toBeVisible();
  expect(sql(`select state from workout_sessions where id='${session}'`)).toBe("completed");
});

test("manual rest timer persists running and paused time, expires once, resets and follows the next exercise",async ({page}) => {
  await page.clock.install();
  const {saved,session}=await openWorkout(page);
  const timer=page.getByRole("region",{name:"טיימר מנוחה"});
  const time=timer.getByRole("timer");
  await expect(time).toHaveText("01:30");
  await timer.getByRole("button",{name:"הפעלה"}).click();
  await page.clock.fastForward(35_000);
  await page.reload();
  await expect(timer.getByRole("button",{name:"עצירה"})).toBeVisible();
  await timer.getByRole("button",{name:"עצירה"}).click();
  const paused=await time.innerText();
  expect(paused).toMatch(/^00:[0-5]\d$/);
  await page.clock.fastForward(45_000);
  await page.reload();
  await expect(time).toHaveText(paused);
  await timer.getByRole("button",{name:"הפעלה"}).click();
  await page.clock.fastForward(65_000);
  await expect(timer).toContainText("המנוחה הסתיימה");
  await timer.getByRole("button",{name:"איפוס טיימר"}).click();
  await expect(time).toHaveText("01:30");
  await page.locator(".wk-ex").nth(1).locator(".wk-done").first().click();
  await expect(time).toHaveText("01:00");
  await expect(timer.getByRole("button",{name:"הפעלה"})).toHaveAttribute("aria-pressed","false");
  await expect(saved).toBeVisible();
  await page.getByRole("button",{name:"סיום אימון"}).click();
  await page.getByRole("button",{name:"סיום חלקי ושמירה"}).click();
  await expect(page.getByText("האימון נשמר כחלקי")).toBeVisible();
  await expect.poll(()=>page.evaluate(id=>sessionStorage.getItem("or.rest."+id),session)).toBeNull();
});
