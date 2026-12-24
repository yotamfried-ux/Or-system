import { test, expect } from "./test";
import { randomUUID } from "node:crypto";
import { createAccount, login, rpc, sql } from "./fixtures";
import { askPublish, closeLibrary, openLibrary } from "./coach-ui";

test("two independent editors cannot overwrite the same exercise", async ({page, browser}) => {
  const coach = await createAccount("revision", "בדיקת גרסאות", true);
  const id = randomUUID();
  await rpc(coach.client, "save_exercise_v1", {
    p_id:id, p_name:"חתירה", p_category:"גב", p_equipment:["מוט"], p_instructions:"", p_notes:""
  });
  const other = await browser.newPage();
  try {
    for (const p of [page,other]) {
      await login(p,coach);
      await p.goto("/coach/programs/exercises");
      await p.getByText("חתירה",{ exact:true }).click();
      await p.getByRole("button",{ name:"עריכת חתירה" }).click();
    }
    await other.getByLabel("שרירים פעילים").fill("טיוטה ישנה");
    await page.getByLabel("שרירים פעילים").fill("גב");
    await page.getByLabel(/קישור לסרטון/).fill("https://example.invalid/rowing");
    await page.getByRole("button",{name:"שמירה"}).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await other.getByRole("button",{name:"שמירה"}).click();
    await expect(other.getByRole("alert").filter({hasText:"התרגיל השתנה"})).toBeVisible({timeout:5000});
    await expect(other.getByLabel("שרירים פעילים")).toHaveValue("טיוטה ישנה");
    expect(sql(`select e.muscles,e.revision,v.url from exercises e join exercise_videos v on e.id=v.exercise_id
      where e.id='${id}' and v.reviewed_at is not null and v.withdrawn_at is null`))
      .toBe("גב|2|https://example.invalid/rowing");
    await other.getByRole("button",{name:"טעינת הגרסה העדכנית"}).click();
    await expect(other.getByRole("dialog")).toHaveCount(0);
    await other.getByText("חתירה",{exact:true}).click();
    await other.getByRole("button",{name:"עריכת חתירה"}).click();
    await expect(other.getByLabel("שרירים פעילים")).toHaveValue("גב");
  } finally { await other.close(); }
});

test("catalog and assignment search reach late records without losing the draft",async ({page})=>{
  const coach=await createAccount("pages","בדיקת דפדוף",true);
  sql(`insert into public.exercises(id,coach_id,name,category)
    select gen_random_uuid(),'${coach.id}','Exercise '||lpad(n::text,4,'0'),'משקל גוף' from generate_series(1,1001) n;
    insert into auth.users(id,email,email_confirmed_at)
    select gen_random_uuid(),'pages-'||n||'-${coach.id}@example.invalid',now() from generate_series(1,501) n;
    update public.profiles p set display_name='Client '||lpad(split_part(u.email,'-',2),4,'0')
    from auth.users u where p.id=u.id and u.email like 'pages-%-${coach.id}@example.invalid';
    insert into public.coach_trainees(id,coach_id,trainee_id,active)
    select gen_random_uuid(),'${coach.id}',id,true from auth.users where email like 'pages-%-${coach.id}@example.invalid';
    insert into public.onboarding(relationship_id,full_name)
      select r.id,'שם בטופס' from public.coach_trainees r join public.profiles p on p.id=r.trainee_id
      where r.coach_id='${coach.id}' and p.display_name='Client 0501';
    -- The form's name becomes the account's. Put another one back, so that a search by either is still covered.
    update public.profiles p set display_name='Client 0501' from auth.users u where p.id=u.id and u.email='pages-501-${coach.id}@example.invalid'`);
  await login(page,coach);
  await page.goto("/coach/programs/exercises?page=9999");
  await expect(page.locator(".ex-item")).toHaveCount(11);
  await expect(page.getByText("Exercise 1001",{exact:true})).toBeVisible();
  await expect(page.locator(".ex-coverage")).toContainText("חסר ציוד: 0");
  await page.goto("/coach/programs/new");
  await page.getByLabel("שם התוכנית").fill("טיוטת בדיקה");
  await openLibrary(page);
  await expect(page.locator(".pb-libl li")).toHaveCount(30);
  await page.getByRole("button",{name:"עמוד הבא של תרגילים"}).click();
  await expect(page.locator(".pb-libl li").first()).toContainText("0031");
  await page.locator("#libq").fill("1001");
  await page.locator(".pb-libl button").filter({hasText:"1001"}).click();
  await closeLibrary(page);
  await expect(page.getByLabel("שם התוכנית")).toHaveValue("טיוטת בדיקה");
  await askPublish(page);
  await page.locator("#clientq").fill("בטופס");
  await expect(page.locator("#assign option")).toHaveCount(2);
  await expect(page.locator("#assign option").last()).toHaveText("לשייך לשם בטופס");
  await page.locator("#clientq").fill("0501");
  await page.locator("#assign").selectOption({label:"לשייך לשם בטופס"});
  await page.locator("#clientq").fill("0001");
  await expect(page.locator("#assign option")).toHaveCount(3);
  await expect(page.locator("#assign option:checked")).toHaveText("לשייך לשם בטופס");
  await page.getByRole("button",{name:"פרסום גרסה 1"}).click();
  await expect.poll(()=>sql(`select p.display_name from program_assignments a join coach_trainees r on r.id=a.relationship_id
    join profiles p on p.id=r.trainee_id join program_versions v on v.program_id=a.program_id
    where r.coach_id='${coach.id}' and v.workouts::text like '%Exercise 1001%'`)).toBe("Client 0501");
});

test("large area lists remain navigable and preserve filters across archive and reset",async ({page})=>{
  const coach=await createAccount("areas","בדיקת קטגוריות",true);
  sql(`insert into public.exercises(id,coach_id,name,category,alternatives_na)
      select gen_random_uuid(),'${coach.id}','Exercise '||n,'Area '||lpad(n::text,2,'0'),n=35
      from generate_series(1,35) n;
    insert into public.exercises(id,coach_id,name,category,archived_at) values
      (gen_random_uuid(),'${coach.id}','Exercise strength','BodyWeight',null),
      (gen_random_uuid(),'${coach.id}','Exercise archived','Area 35',now())`);
  await login(page,coach);
  await page.goto("/coach/programs/exercises?missing=1&q=Exercise&page=2");
  const nav=page.getByRole("navigation",{name:"סינון לפי אזור בגוף"});
  await expect(page.locator(".ex-coverage")).toContainText("חסר ציוד: 35");
  await expect(page.locator(".ex-coverage")).toContainText("ללא חלופות: 35");
  await expect(nav.getByText("אזורים · עמוד 1 מתוך 3")).toBeVisible();
  await expect(page.locator(".ex-item")).toHaveCount(6);
  for(const next of [2,3]) {
    const link=nav.getByRole("link",{name:"אזורים נוספים"});
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(nav.getByText("אזורים · עמוד "+next+" מתוך 3")).toBeVisible();
    await expect(page.locator(".ex-item")).toHaveCount(6);
  }
  await nav.getByRole("link",{name:/Area 35/}).click();
  await expect(page.locator(".ex-item")).toHaveCount(1);
  await expect(page.locator(".ex-item")).toContainText("Exercise 35");
  await page.getByRole("link",{name:"לארכיון",exact:true}).click();
  await expect(page.locator(".ex-item")).toContainText("Exercise archived");
  const params=new URL(page.url()).searchParams;
  expect(Object.fromEntries(params)).toEqual({q:"Exercise",area:"Area 35",missing:"1",archived:"1"});
  await page.getByRole("link",{name:"איפוס סינון"}).click();
  await expect(page).toHaveURL(/exercises\?archived=1$/);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
