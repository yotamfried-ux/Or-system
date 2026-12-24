import type {BrowserContext} from "@playwright/test";
import {expect,test,type Page} from "./test";
import {auditState,reflow} from "../accessibility/check";
import {coachAndTrainee,createAccount,login,rpc,sql,workoutToday} from "./fixtures";

// Opening a running workout again without a connection (public/workout-sw.js, src/app/offline, src/lib/device.ts).
async function running(page:Page) {
  const {coach,trainee,relationshipId:rel}=await coachAndTrainee(); const w=await workoutToday(coach,rel);
  const s=await rpc<{id:string}>(trainee.client,"open_workout_v1",{p_calendar_workout_id:w.calendarId});
  sql(`insert into trainee_preferences(relationship_id,welcome_seen,tour_seen) values('${rel}',true,true) on conflict(relationship_id) do update set welcome_seen=true,tour_seen=true`);
  await login(page,trainee); await page.goto("/app/workout/"+w.calendarId);
  await expect.poll(()=>kept(page),{timeout:20_000}).toBe(true);
  return {trainee,url:"/app/workout/"+w.calendarId,session:s.id};
}
const kept=(page:Page)=>page.evaluate(async()=>!!navigator.serviceWorker.controller&&!!await caches.match("/offline")&&!!localStorage.getItem("or.workout.open"));
const weight=(page:Page)=>page.getByLabel("משקל בקילוגרם, סט 1").first();
const stored=(session:string)=>sql(`select string_agg(s.weight_kg::text,',' order by s.ordinal) from workout_sets s join workout_items i on i.id=s.item_id where s.session_id='${session}' and i.display_name='סקוואט בדיקה'`);
const everything=(page:Page)=>page.evaluate(async()=>{
  const bodies=[JSON.stringify(localStorage)];
  for(const name of await caches.keys()) for(const r of await (await caches.open(name)).keys()) if(!r.url.includes("/_next/static/")) bodies.push(await (await caches.match(r))!.text());
  return bodies.join("\n");
});
const offline=async(context:BrowserContext,off:boolean)=>context.setOffline(off);

test("a running workout opens again without a connection, takes sets, and sends them when it returns",async({page,context})=>{
  const {url,session}=await running(page);
  await weight(page).fill("22.5"); await weight(page).blur();
  await expect(page.getByRole("status").filter({hasText:"נשמר בשרת"})).toBeVisible();
  await offline(context,true);
  await page.reload();
  await expect(page.getByText("אין חיבור, והאימון נפתח מהמכשיר")).toBeVisible();
  await expect(weight(page)).toHaveValue("22.5");
  // Nothing covers the notice, and the screen is as accessible as the page it stands for.
  expect(await page.evaluate(()=>document.querySelector(".wk .banner")!.getBoundingClientRect().top>=document.querySelector(".wk-top")!.getBoundingClientRect().bottom)).toBe(true);
  await auditState(page,"/offline workout"); await reflow(page,"/offline workout");
  const second=page.getByLabel("משקל בקילוגרם, סט 2").first();
  await second.fill("25"); await second.blur();
  await page.reload();
  await expect(second).toHaveValue("25");
  // Another page says plainly what happened and leads back.
  await page.goto("/app/calendar");
  await expect(page.getByRole("heading",{name:"אין חיבור לאינטרנט"})).toBeVisible();
  await expect(page.getByText("עם כל הסטים שסומנו")).toBeVisible();
  await auditState(page,"/offline"); await reflow(page,"/offline");
  await page.getByRole("link",{name:"חזרה לאימון"}).click();
  await expect(second).toHaveValue("25");
  expect(page.url()).toContain(url);
  await page.getByRole("button",{name:"לנסות להתחבר"}).click();
  await expect(page.getByText("עדיין אין חיבור.")).toBeVisible();
  expect(stored(session)).toBe("22.5");
  await offline(context,false);
  await expect(page.getByText("האימון נפתח מהמכשיר")).toHaveCount(0,{timeout:20_000});
  await expect(second).toHaveValue("25");
  await expect.poll(()=>stored(session)).toBe("22.5,25");
});

test("the kept screen holds nothing personal, and sign-out leaves no workout on the device",async({page,context})=>{
  const {trainee,url}=await running(page);
  const shell=await page.evaluate(async()=>(await caches.match("/offline"))!.text());
  for(const personal of [trainee.name,trainee.email,trainee.id,"סקוואט"]) expect(shell).not.toContain(personal);
  await page.goto("/app/account"); await page.getByRole("button",{name:"יציאה מהחשבון"}).click();
  await page.waitForURL("**/login**");
  expect(await everything(page)).not.toContain("סקוואט");
  await offline(context,true);
  await page.goto(url).catch(()=>{});
  await expect(page.getByRole("heading",{name:"אין חיבור לאינטרנט"})).toBeVisible();
  await expect(page.getByText("סקוואט בדיקה")).toHaveCount(0);
});

test("a workout is not kept past its sign-in, nor for another account",async({page,context})=>{
  const {url}=await running(page);
  await page.goto("/app");
  await page.evaluate(()=>{const k=JSON.parse(localStorage.getItem("or.workout.open")!);k.until=Date.now()-1;localStorage.setItem("or.workout.open",JSON.stringify(k));});
  await offline(context,true); await page.goto(url);
  await expect(page.getByRole("heading",{name:"אין חיבור לאינטרנט"})).toBeVisible();
  expect(await everything(page)).not.toContain("סקוואט");
  // The page comes back by itself.
  await offline(context,false);
  await expect(page.getByRole("heading",{name:"אין חיבור לאינטרנט"})).toHaveCount(0,{timeout:20_000});
  await expect.poll(()=>kept(page)).toBe(true);
  // The session disappears without a sign-out, and someone else signs in on this device.
  const other=await createAccount("trainee","מתאמנת אחרת");
  await context.clearCookies(); await login(page,other);
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem("or.workout.open"))).toBeNull();
});

test("a new version replaces the kept screen",async({page})=>{
  const {url}=await running(page);
  await page.evaluate(async()=>{const old=await caches.open("or-offline-earlier");await old.put("/offline",new Response("גרסה ישנה"));});
  await page.goto(url);
  await expect.poll(()=>page.evaluate(()=>caches.keys())).toHaveLength(1);
  expect(await page.evaluate(async()=>(await caches.match("/offline"))!.text())).not.toContain("גרסה ישנה");
});

test("a finished workout is taken off the device",async({page})=>{
  await running(page);
  await page.getByRole("button",{name:"סיום אימון"}).click();
  await page.getByRole("dialog").getByRole("button",{name:/סיום|לסיים/}).first().click();
  await expect(page.getByRole("button",{name:"משהו לא נרשם נכון?"})).toBeVisible();
  expect(await page.evaluate(()=>localStorage.getItem("or.workout.open"))).toBeNull();
});
