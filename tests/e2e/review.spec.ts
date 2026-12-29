import {test,expect} from "./test";
import {randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {coachAndTrainee,login,workoutToday,sql} from "./fixtures";
import { saved, send, startFor, unfold } from "./coach-ui";

test("B. BASIC welcome opens once and walkthrough reopens from the account",async({page})=>{
  const {trainee,relationshipId}=await coachAndTrainee();
  await login(page,trainee);
  const welcome=page.getByRole("button",{name:"הבנתי, נתחיל"});
  await welcome.click();
  await page.getByRole("button",{name:"דילוג",exact:true}).click();
  await expect(page.getByRole("button",{name:"דילוג",exact:true})).toHaveCount(0);
  await page.reload();
  await expect(welcome).toHaveCount(0);
  expect(sql(`select welcome_seen and tour_seen from trainee_preferences where relationship_id='${relationshipId}'`)).toBe("t");
  await page.goto("/app/account");
  await page.getByRole("button",{name:"סיור באפליקציה"}).click();
  await expect(page.getByText("1 מתוך 4")).toBeVisible();
});

test("H. a light week reaches the trainee only when the coach sends it, and keeps the prior version",async({page})=>{
  const {coach,relationshipId}=await coachAndTrainee();
  const {programId}=await workoutToday(coach,relationshipId);
  const latest=()=>Number(sql(`select latest_version from programs where id='${programId}'`));
  const before=latest();
  await login(page,coach);
  await startFor(page,relationshipId,/מהתוכנית הנוכחית/);
  await page.getByRole("button",{name:"עוד אפשרויות לתוכנית"}).click();
  await page.getByRole("button",{name:/^שבוע הקלה/}).click();
  await saved(page);
  expect(latest()).toEqual(before);
  expect(sql(`select count(*) from deload_approvals where program_id='${programId}'`)).toEqual("0");
  await send(page);
  expect(latest()).toEqual(before+1); // the program is only hers, so it goes on as another version
  expect(sql(`select count(*) from deload_approvals where program_id='${programId}' and version=${before+1}`)).toEqual("1");
  expect(sql(`select count(*) from program_versions where program_id='${programId}' and version=${before}`)).toEqual("1");
});

const mediaTarget=process.env.TEST_STORE?"isolated storage double":"real GCS";
test("E/F. PREMIUM weekly questionnaire and private photos use "+mediaTarget,async({page})=>{
  const {coach,trainee,relationshipId:id}=await coachAndTrainee({tier:"premium"});
  sql(`insert into public.memberships(relationship_id,tier,starts_on,ends_on,initial_months)
    values('${id}','premium',or_private.today()-2,or_private.today()+90,3);
    insert into public.checkin_schedules(coach_id,relationship_id,cadence,anchor_date,local_time,timezone,effective_at,also_monthly)
    values('${coach.id}','${id}','weekly',(now() at time zone 'Asia/Jerusalem')::date-1,'08:00','Asia/Jerusalem',now()-interval '2 days',true);
    select or_private.run_engagement_jobs(now())`);
  await login(page,trainee);
  for(const weekly of [true,false]) {
    const key=sql(`select id from checkins where relationship_id='${id}' and (scheduled_date-period_start=7)=${weekly}`);
    expect(key).toMatch(/^[a-f0-9-]{36}$/);
    await page.goto("/app/checkin/"+key);
    const upload=page.locator('form:has(input[type="file"])').first();
    if(weekly) {
      const bytes=await page.evaluate(async()=>{
        const c=document.createElement("canvas");
        c.width=c.height=100;
        const recorder=new MediaRecorder(c.captureStream(12),{mimeType:"video/webm"});
        const blob=new Promise<Blob>(resolve=>recorder.ondataavailable=e=>resolve(e.data));
        recorder.start();
        c.getContext("2d")!.fillRect(0,0,50,50);
        await new Promise(r=>setTimeout(r,350)); recorder.stop();
        return [...new Uint8Array(await (await blob).arrayBuffer())];
      });
      await upload.locator('input[type=file]').setInputFiles({name:"fixture.webm",mimeType:"video/webm",buffer:Buffer.from(bytes)});
      await upload.getByRole("button",{name:"העלאה",exact:true}).click();
      await expect(upload.getByRole("status")).toHaveText("הקובץ נשמר.");
    } else {
      for(const angle of ["front","side","back"]) {
        await upload.locator("select").selectOption(angle);
        await upload.locator("input[type=file]").setInputFiles("public/or/logo.png");
        const response=page.waitForResponse(r=>r.url().endsWith("/api/v1/media"));
        await upload.getByRole("button",{name:"העלאה",exact:true}).click();
        expect((await response).status()).toBe(201);
        await expect(upload.getByRole("status")).toHaveText("הקובץ נשמר.");
      }
      await page.getByLabel("מותן בס״מ",{exact:true}).fill("70");
    }
    await page.locator("#ck-w").fill("61.2");
    await page.locator("#ck-p").fill("91");
    for(const group of await page.getByRole("radiogroup").all()) await group.getByRole("radio",{name:"3",exact:true}).check();
    await page.locator("#ck-wk").fill("הגעתי לאימונים");
    await page.locator("#ck-ch").fill("שינה");
    await page.getByLabel("מבט קדימה").fill("התמדה");
    if(weekly) {
      await page.getByLabel("הכנה למעקב").fill("הכנתי שאלות");
      await page.getByLabel(/האם עמדת ביעד/).fill("כן");
    }
    await page.getByRole("button",{name:"שליחת השאלון"}).click();
    await expect.poll(()=>sql(`select status from checkins where id='${key}'`)).toBe("submitted");
  }
  expect(sql(`select count(*) from private_media where relationship_id='${id}' and state='ready' and not share_with_coach`)).toBe("4");
  expect(sql(`select count(*) from progress_metrics where relationship_id='${id}' and (circumferences_cm->>'waist')::numeric=70`)).toBe("1");
});

test("A/G. published offer, consultation, package request and coach approval",async({page})=>{
  const {coach,trainee,relationshipId}=await coachAndTrainee({tier:"premium"});
  sql(`insert into or_private.owner_grants(profile_id) values ('${coach.id}')`);
  const code="plan-"+randomUUID().slice(0,8);
  const plan=randomUUID(),version=randomUUID();
  const {rpc}=await import("./fixtures");
  await rpc(coach.client,"create_plan_v1",{p_plan_id:plan,p_code:code,p_tier:"basic",p_title:"ONLINE BASIC"});
  const saved=await rpc<{revision:number}>(coach.client,"save_plan_draft_v1",{p_plan_id:plan,p_version_id:version,p_expected_revision:null,p_draft:{
    price_minor:0,currency:"ILS",contract_months:3,renewal:"none",freeze_allowed:true,effective_from:sql("select or_private.today()")
  }});
  await rpc(coach.client,"publish_plan_version_v1",{p_version_id:version,p_expected_revision:saved.revision,p_reason:"נתוני בדיקה בלבד"});
  const revision=Number(sql("select revision from landing_drafts where id=1"));
  const draft=await rpc<{revision:number}>(coach.client,"save_landing_draft_v1",{p_expected_revision:revision,p_content:{
    hero:{title:"אימון בדיקה"},plans:[{code,show_price:false}],sections:["plans","contact"]
  }});
  await rpc(coach.client,"publish_landing_v1",{p_request_id:randomUUID(),p_expected_revision:draft.revision});
  await page.goto("/");
  await page.locator("#lead-name").fill("בדיקת מערכת");
  await page.locator("#lead-contact").fill("0500000000");
  await page.locator("#lead-plan").selectOption(code);
  await page.locator(".lp-form button[type=submit]").click();
  await expect(page.getByText("הפנייה התקבלה")).toBeVisible();
  expect(sql(`select count(*) from landing_leads where plan_code='${code}'`)).toBe("1");

  sql(`insert into public.memberships(relationship_id,tier,starts_on,ends_on,initial_months)
    values('${relationshipId}','premium',or_private.today()-2,or_private.today()+90,3)`);
  await login(page,trainee);
  await page.goto("/app/account");
  await page.getByRole("button",{name:/בקשת מעבר לONLINE BASIC/}).click();
  await expect(page.getByText(/הבקשה נשלחה לאור/)).toBeVisible();
  const active=()=>sql(`select tier from memberships where relationship_id='${relationshipId}' and status='active'`);
  expect(active()).toBe("premium");
  await page.context().clearCookies();
  await login(page,coach);
  await page.goto("/coach/clients/"+relationshipId+"?tab=membership");
  await unfold(page,"מעבר למסלול אחר");
  await page.getByLabel("מעבר למסלול חדש").selectOption(version);
  await page.getByRole("checkbox",{name:/מאשרת את החלפת המסגרת/}).check();
  await page.getByRole("button",{name:"אישור מעבר"}).click();
  await expect.poll(active).toBe("basic");
  expect(sql(`select count(*) from memberships where relationship_id='${relationshipId}' and status='changed'`)).toBe("1");
});

// A/G publishes a synthetic landing. Put the approved content back (operator path,
// idempotent) so later specs see the real page whatever the order.
test.afterAll(()=>{
  const approved=readFileSync("src/content/landing-cms-2026-12-12.json","utf8").replaceAll("'","''");
  sql(`select or_private.release_landing('${approved}'::jsonb, gen_random_uuid())`);
});
