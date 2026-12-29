import {expect,test,type Page} from "./test";
import {auditState,reflow} from "../accessibility/check";
import {coachAndTrainee,createAccount,login,rpc,sql,slowCode,workoutToday,TZ,type Account} from "./fixtures";

const day=(n:number)=>new Intl.DateTimeFormat("en-CA",{timeZone:TZ}).format(new Date(Date.now()+n*86400000));
const skipTour=(rel:string)=>sql(`insert into trainee_preferences(relationship_id,welcome_seen,tour_seen) values('${rel}',true,true) on conflict(relationship_id) do update set welcome_seen=true,tour_seen=true`);
const membership=(rel:string,tier="basic")=>sql(`insert into memberships(id,relationship_id,tier,starts_on,ends_on,initial_months,status) values(gen_random_uuid(),'${rel}','${tier}',or_private.today()-5,or_private.today()+85,3,'active') returning id`).split("\n")[0];
async function checkin(coach:Account,rel:string,cadence:"monthly"|"biweekly"="monthly") {
  await rpc(coach.client,"configure_checkin_v1",{p_relationship_id:rel,p_tier:null,p_cadence:cadence,p_anchor_date:day(-1),p_local_time:"08:00",p_timezone:TZ,p_enabled:true,p_overdue_after_hours:48});
  sql(`update checkin_schedules set effective_at=now()-interval '8 days' where relationship_id='${rel}'; select or_private.run_engagement_jobs(now())`);
  return sql(`select id from checkins where relationship_id='${rel}' limit 1`);
}
async function inWorkout(page:Page) {
  const who=await coachAndTrainee(); const w=await workoutToday(who.coach,who.relationshipId);
  const s=await rpc<{id:string}>(who.trainee.client,"open_workout_v1",{p_calendar_workout_id:w.calendarId});
  await login(page,who.trainee); await page.goto("/app/workout/"+w.calendarId); await page.waitForLoadState("networkidle");
  const set=(n:number)=>page.getByLabel(`משקל בקילוגרם, סט ${n}`).first();
  return {...who,w,session:s.id,set,stored:()=>sql(`select coalesce(string_agg(s.weight_kg::text,',' order by s.ordinal),'') from workout_sets s join workout_items i on i.id=s.item_id where s.session_id='${s.id}' and i.display_name='סקוואט בדיקה'`)};
}

test("an account that is not connected, and an invitation that does not work, both lead to Or",async({page})=>{
  const alone=await createAccount("trainee","בלי חיבור");
  await login(page,alone);
  await expect(page.getByRole("link",{name:"לכתוב לאור בוואטסאפ"})).toHaveAttribute("href",/^https:\/\/wa\.me\/\d+\?text=/);
  await auditState(page,"/app without a relationship"); await reflow(page,"/app without a relationship");
  await page.goto("/join?state=invalid");
  await expect(page.locator("main [role=alert]")).toContainText("לבקש ממנה הזמנה חדשה");
  await expect(page.getByRole("link",{name:"בקשת הזמנה חדשה בוואטסאפ"})).toHaveAttribute("href",/^https:\/\/wa\.me\//);
  await auditState(page,"/join with an invitation that does not work"); await reflow(page,"/join with an invitation that does not work");
});

test("an unusual weight is asked about beside its set; an ordinary one is not",async({page})=>{
  const {set,stored}=await inWorkout(page);
  const ask=page.locator(".wk-ask"), yes=page.getByRole("button",{name:"נכון, לשמור"});
  await set(1).fill("40"); await set(1).blur();
  await expect.poll(stored).toBe("40"); await expect(ask).toHaveCount(0);
  await set(2).fill("400"); await set(2).blur();
  await expect(ask).toContainText("400"); await expect(set(2)).toHaveValue("400");
  expect(stored()).toBe("40");
  await auditState(page,"/app/workout with an unusual weight"); await reflow(page,"/app/workout with an unusual weight");
  // Finishing leads back to the question, because this number is not saved yet.
  await page.getByRole("button",{name:"סיום אימון"}).click();
  await expect(page.getByRole("dialog")).toHaveCount(0); await expect(yes).toBeFocused();
  await page.getByRole("button",{name:"לתקן",exact:true}).click(); await expect(set(2)).toBeFocused();
  await set(2).fill("42.5"); await set(2).blur();
  await expect(ask).toHaveCount(0); await expect.poll(stored).toBe("40,42.5");
  // It never blocks: a yes saves, together with the tick that was pressed meanwhile.
  await set(2).fill("200"); await set(2).blur(); await expect(ask).toHaveCount(1);
  const done=page.locator("button.wk-done").nth(1);
  await done.click(); await yes.click();
  await expect(ask).toHaveCount(0); await expect.poll(stored).toBe("40,200");
  await expect(done).toHaveAttribute("aria-pressed","true");
});

test("a mistake in a finished workout reaches Or as a message, and the record stays",async({page,context})=>{
  const {set,stored,relationshipId:rel}=await inWorkout(page);
  await set(1).fill("40"); await set(1).blur(); await expect.poll(stored).toBe("40");
  await page.getByRole("button",{name:"סיום אימון"}).click();
  await page.getByRole("dialog").getByRole("button",{name:/סיום|לסיים/}).first().click();
  await page.getByRole("button",{name:"משהו לא נרשם נכון?"}).click();
  const dialog=page.getByRole("dialog"), send=dialog.getByRole("button",{name:"שליחה לאור"});
  await send.click(); await expect(dialog.locator("#fix-note")).toBeFocused();
  await dialog.locator("#fix-note").fill("בסט 1 הרמתי 45");
  await auditState(page,"/app/workout correction"); await reflow(page,"/app/workout correction");
  await context.setOffline(true); await send.click();
  await expect(dialog.getByRole("alert")).toBeVisible(); await expect(dialog.locator("#fix-note")).toHaveValue("בסט 1 הרמתי 45");
  await context.setOffline(false); await send.click();
  await expect(dialog.getByText("התיקון נשלח לאור")).toBeVisible();
  expect(sql(`select count(*)||':'||min(body) from chat_messages where relationship_id='${rel}'`)).toMatch(/^1:תיקון לאימון ״אימון בדיקה A״ מ-.*: בסט 1 הרמתי 45$/);
  expect(stored()).toBe("40");
});

test("a check-in keeps a draft for its account until it is sent, and its answers can be read afterwards",async({page})=>{
  const {coach,trainee,relationshipId:rel}=await coachAndTrainee(); membership(rel); skipTour(rel); const id=await checkin(coach,rel);
  const drafts=()=>page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith("or.checkin.")).length);
  await login(page,trainee); await page.goto("/app/checkin/"+id); await page.waitForLoadState("networkidle");
  await page.fill("#ck-w","61.5"); await page.fill("#ck-wk","הגעתי לאימונים");
  await page.getByRole("radiogroup").first().getByRole("radio",{name:"4",exact:true}).check();
  await page.reload();
  await expect(page.locator("#ck-wk")).toHaveValue("הגעתי לאימונים"); await expect(page.locator("#ck-w")).toHaveValue("61.5");
  await expect(page.getByRole("radiogroup").first().getByRole("radio",{name:"4",exact:true})).toBeChecked();
  await expect(page.getByText("המשכנו מהטיוטה")).toBeVisible();
  // Sign-out takes it off the device.
  expect(await drafts()).toBe(1);
  await page.goto("/app/account"); await page.getByRole("button",{name:"יציאה מהחשבון"}).click(); await page.waitForURL("**/login**");
  expect(await drafts()).toBe(0);
  await login(page,trainee); await page.goto("/app/checkin/"+id); await page.waitForLoadState("networkidle");
  await expect(page.locator("#ck-wk")).toHaveValue("");
  await page.fill("#ck-w","61.5"); await page.fill("#ck-wk","הגעתי לאימונים"); await page.fill("#ck-ch","שינה");
  for(const g of await page.getByRole("radiogroup").all()) await g.getByRole("radio",{name:"3",exact:true}).check();
  await page.getByRole("button",{name:"שליחת השאלון"}).click();
  const answers=page.locator("section[aria-labelledby=ck-sent]");
  for(const text of ["61.5","הגעתי לאימונים","שינה","מתוך 5"]) await expect(answers).toContainText(text);
  expect(await drafts()).toBe(0);
  await auditState(page,"/app/checkin answers"); await reflow(page,"/app/checkin answers");
  await page.goto("/app"); await page.getByRole("link",{name:"לתשובות"}).click(); await expect(answers).toBeVisible();
});

test("a draft does not appear in another account on the same device",async({page})=>{
  const {coach,trainee,relationshipId:rel}=await coachAndTrainee(); membership(rel); const id=await checkin(coach,rel);
  await login(page,trainee); await page.goto("/app/checkin/"+id); await page.waitForLoadState("networkidle"); await page.fill("#ck-wk","פרטי");
  const other=await coachAndTrainee();
  await page.context().clearCookies(); await login(page,other.trainee);
  await expect.poll(()=>page.evaluate(()=>JSON.stringify(localStorage))).not.toContain("פרטי");
});

test("protein: a day is written, corrected and removed, and its average reaches the check-in",async({page})=>{
  const {coach,trainee,relationshipId:rel}=await coachAndTrainee({tier:"premium"}); membership(rel,"premium"); skipTour(rel); const id=await checkin(coach,rel);
  sql(`insert into nutrition_preferences(relationship_id,daily_protein_target_grams) values('${rel}',120) on conflict(relationship_id) do update set daily_protein_target_grams=120`);
  await login(page,trainee); await page.waitForLoadState("networkidle");
  const panel=page.locator("#protein"), grams=page.locator("#pr-g"), save=panel.getByRole("button",{name:/^(שמירה|עדכון)$/});
  const rows=()=>sql(`select coalesce(string_agg(grams::float8::text,',' order by consumed_on desc),'') from protein_entries where relationship_id='${rel}'`);
  await expect(panel).toContainText("120");
  await save.click(); await expect(grams).toBeFocused();
  await grams.fill("הרבה"); await save.click(); await expect(grams).toHaveAttribute("aria-invalid","true");
  await grams.fill("95,5"); await save.click(); await expect(panel.getByRole("status")).toContainText("95.5"); expect(rows()).toBe("95.5");
  await page.locator("#pr-d").selectOption({label:"אתמול"}); await expect(grams).toHaveValue("");
  await grams.fill("80"); await save.click(); await expect(panel.getByRole("status")).toContainText("אתמול"); expect(rows()).toBe("95.5,80");
  await grams.fill("100"); await save.click(); await expect.poll(rows).toBe("95.5,100");
  await panel.locator("summary").click(); await expect(panel.locator("details li")).toHaveCount(7); await expect(panel.locator("details")).toContainText("לא נרשם");
  await auditState(page,"/app with the protein diary"); await reflow(page,"/app with the protein diary");
  await page.locator("#pr-d").selectOption(day(0)); await panel.getByRole("button",{name:"מחיקת הרישום של היום"}).click();
  await expect.poll(rows).toBe("100");
  await page.locator("#pr-d").selectOption({index:2}); await grams.fill("110"); await save.click(); await expect.poll(rows).toBe("100,110");
  await page.goto("/app/checkin/"+id); await expect(page.locator(".ck-form")).toContainText(/ביומן החלבון נרשמו/);
});

test("a check-in that needs protein leads to its field, and a plan without protein has no diary",async({page})=>{
  const {coach,trainee,relationshipId:rel}=await coachAndTrainee({tier:"premium"}); membership(rel,"premium"); const id=await checkin(coach,rel);
  await login(page,trainee); await page.goto("/app/checkin/"+id); await page.waitForLoadState("networkidle");
  await page.fill("#ck-w","61.5"); await page.fill("#ck-wk","א"); await page.fill("#ck-ch","ב");
  for(const g of await page.getByRole("radiogroup").all()) await g.getByRole("radio",{name:"3",exact:true}).check();
  await page.getByRole("button",{name:"שליחת השאלון"}).click();
  await expect(page.locator("#ck-p")).toBeFocused(); await expect(page.locator("#ck-p")).toHaveAttribute("aria-invalid","true");
  const plain=await coachAndTrainee(); membership(plain.relationshipId); skipTour(plain.relationshipId);
  await page.context().clearCookies(); await login(page,plain.trainee);
  await expect(page.getByRole("heading",{name:"השבוע שלך"})).toBeVisible(); await expect(page.locator("#protein")).toHaveCount(0);
});

test("a privacy request can be withdrawn while it is open",async({page})=>{
  const {trainee}=await coachAndTrainee(); await login(page,trainee); await page.goto("/app/account/privacy"); await page.waitForLoadState("networkidle");
  const state=()=>sql(`select string_agg(state,',' order by created_at) from privacy_requests where requester_id='${trainee.id}'`);
  const ask=async()=>{await page.getByRole("button",{name:"שליחת בקשה"}).click(); await page.getByRole("button",{name:"אישור ושליחה"}).click();};
  await ask();
  const withdraw=page.getByRole("button",{name:/^ביטול הבקשה/});
  await expect(withdraw).toBeVisible(); await withdraw.click();
  await expect(page.getByRole("button",{name:"כן, לבטל"})).toBeFocused();
  await auditState(page,"/app/account/privacy withdrawing"); await reflow(page,"/app/account/privacy withdrawing");
  await page.getByRole("button",{name:"להשאיר"}).click(); expect(state()).toBe("submitted");
  await withdraw.click(); await page.getByRole("button",{name:"כן, לבטל"}).click();
  await expect.poll(state).toBe("withdrawn"); await expect(withdraw).toHaveCount(0);
});

test("a frozen membership says so, and until when",async({page})=>{
  const {trainee,relationshipId:rel}=await coachAndTrainee(); skipTour(rel); const m=membership(rel);
  sql(`insert into membership_freezes(id,membership_id,starts_on,ends_on) values(gen_random_uuid(),'${m}',or_private.today()-1,or_private.today()+6)`);
  await login(page,trainee);
  const until=new Intl.DateTimeFormat("he-IL",{timeZone:TZ,day:"numeric",month:"numeric",year:"numeric"}).format(new Date(sql("select (or_private.today()+6)::text")+"T12:00:00Z"));
  for(const path of ["/app","/app/account"]) {
    await page.goto(path);
    const note=page.locator(".banner").filter({hasText:"המסגרת מוקפאת"});
    await expect(note).toContainText(until);
    await auditState(page,path+" frozen"); await reflow(page,path+" frozen");
  }
  sql(`update membership_freezes set starts_on=or_private.today()+2 where membership_id='${m}'`);
  await page.goto("/app"); await expect(page.getByText("נקבעה הקפאה של המסגרת")).toBeVisible();
  sql(`update membership_freezes set cancelled_at=now() where membership_id='${m}'`);
  await page.goto("/app"); await expect(page.getByText(/המסגרת מוקפאת|נקבעה הקפאה/)).toHaveCount(0);
});

test("Or sees on her page that a trainee moved a workout, and then that it was cancelled",async({page,browser,baseURL},info)=>{
  const {coach,trainee,relationshipId:rel}=await coachAndTrainee(); skipTour(rel); const w=await workoutToday(coach,rel);
  await login(page,trainee); await page.goto("/app/program"); await page.waitForLoadState("networkidle");
  const change=page.getByRole("button",{name:"הזזה או ביטול"}).first();
  await change.click(); await page.locator(`#mv-d-${w.calendarId}`).fill(day(3)); await page.locator(`#mv-t-${w.calendarId}`).fill("10:15");
  await page.getByRole("button",{name:"הזזה למועד החדש"}).click(); await expect(page.getByRole("dialog")).toHaveCount(0);
  const other=await (await browser.newContext({...info.project.use,baseURL})).newPage();
  try {
    await login(other,coach); await other.goto("/coach");
    const alert=other.getByRole("listitem").filter({hasText:trainee.name});
    await expect(alert.filter({hasText:"הזמן של אימון השתנה"})).toContainText("10:15");
    await auditState(other,"/coach with a moved workout"); await reflow(other,"/coach with a moved workout");
    await page.reload(); await page.waitForLoadState("networkidle"); await change.click(); await page.getByRole("button",{name:"ביטול האימון"}).click(); await expect(page.getByRole("dialog")).toHaveCount(0);
    await other.goto("/coach");
    await expect(alert.filter({hasText:"אימון בוטל"})).toHaveCount(1); await expect(alert.filter({hasText:"הזמן של אימון השתנה"})).toHaveCount(0);
    await alert.filter({hasText:"אימון בוטל"}).getByRole("link",{name:"ללוח השנה"}).click(); await other.waitForURL("**/coach/calendar?w=*");
  } finally { await other.context().close(); }
});

test("a certificate is attached from the account, and only its trainee and her coach open it",async({page})=>{
  const {coach,trainee,relationshipId:rel}=await coachAndTrainee();
  const answers=sql(`select answers::text from health_declarations where relationship_id='${rel}' limit 1`);
  sql(`set session_replication_role=replica; update health_declarations set clearance_required=true,answers='${answers.replace("false","true")}' where relationship_id='${rel}'`);
  await login(page,trainee); await page.goto("/app/account#health"); await page.waitForLoadState("networkidle");
  await page.locator("#ce-issued").fill(day(-3));
  await page.locator("#certificate input[type=file]").setInputFiles("public/or/logo.png");
  await page.locator("#certificate form button[type=submit], #certificate form button:not([type=button])").last().click();
  await expect(page.getByText("האישור צורף")).toBeVisible();
  const url=await page.getByRole("link",{name:"צפייה במסמך"}).getAttribute("href");
  const status=()=>page.evaluate(async u=>(await fetch(u!)).status,url);
  expect(await status()).toBe(200);
  await page.context().clearCookies(); await login(page,(await coachAndTrainee()).trainee); expect(await status()).toBe(404);
  await page.context().clearCookies(); await login(page,(await coachAndTrainee()).coach); expect(await status()).toBe(404);
  await page.context().clearCookies(); await login(page,coach); expect(await status()).toBe(200);
});

test("a very slow connection: a workout still takes a set once, and the screen says what is happening",async({page,context})=>{
  const {coach,trainee,relationshipId:rel}=await coachAndTrainee(); const w=await workoutToday(coach,rel);
  const s=await rpc<{id:string}>(trainee.client,"open_workout_v1",{p_calendar_workout_id:w.calendarId});
  await login(page,trainee);
  const cdp=await context.newCDPSession(page);
  await cdp.send("Network.enable"); await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:2000,downloadThroughput:50_000,uploadThroughput:20_000});
  const release=await slowCode(page);
  await page.goto("/app/workout/"+w.calendarId,{waitUntil:"commit"});
  const weight=page.getByLabel("משקל בקילוגרם, סט 1").first();
  await expect(weight).toBeVisible({timeout:30_000});
  release();
  await expect(weight).toBeEditable({timeout:40_000}); await weight.fill("30"); await weight.blur();
  await expect(page.getByText(/נשלח לשרת/)).toBeVisible();
  await expect(page.getByRole("status").filter({hasText:"נשמר בשרת"})).toBeVisible({timeout:20_000});
  expect(sql(`select count(*) from or_private.workout_receipts r where r.session_id='${s.id}'`)).toBe("1");
});
