import {test,expect} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {admin,rpc,sql} from "../e2e/fixtures";
import {synthetic} from "../../scripts/verify/fixture.mjs";

test("a price reaches the public page on its day without publishing",async({page,baseURL})=>{
  expect(process.env.ISOLATED_CATALOG_TEST).toBe("1");
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  const plan=randomUUID(), name="מסלול "+plan.slice(0,8);
  const owner=await synthetic("price"+plan.slice(0,8)+"@e2e.or.test",randomUUID(),true,true);
  await rpc(admin,"grant_owner_v1",{p_profile_id:owner.id});
  await page.context().addCookies([{name:"or_session",value:owner.token,url:baseURL!}]);
  await page.goto("/coach/settings/prices");
  const catalog=page.locator("#catalog");
  await catalog.locator("summary",{hasText:"הוספת מסלול"}).click();
  const add=catalog.locator("details[open]");
  await add.getByLabel("שם המסלול").fill(name);
  await add.getByLabel("מחיר בשקלים").fill("321");
  await add.getByLabel("המחיר הוא").selectOption("month");
  await add.getByRole("button",{name:"הוספת המסלול"}).click();
  const row=catalog.locator("details").filter({has:page.locator("summary",{hasText:name})});
  await expect(row.locator("summary")).toContainText("321");
  const live=sql("select live_version_id from landing_state");
  const code=sql(`select p.code from plans p join plan_versions v on v.plan_id=p.id where v.title='${name}'`);
  const version=randomUUID();
  sql(`insert into landing_versions(id,version,content,content_sha256,draft_revision,published_by) select '${version}',coalesce(max(version),0)+1,
    coalesce((select content from landing_versions where id=${live?`'${live}'`:"null"}),'{}')||'{"sections":["services","plans","contact"],"plans":[{"code":"${code}","show_price":true}]}',repeat('0',64),0,'${owner.id}' from landing_versions`);
  sql(`insert into landing_state(id,live_version_id) values(1,'${version}') on conflict(id) do update set live_version_id='${version}'`);
  try {
    await page.goto("/");
    await expect(page.getByText("321").locator("xpath=..")).toContainText("לחודש");
    await page.goto("/coach/settings/prices");
    await row.locator("summary").click();
    await row.getByLabel("מחיר בשקלים").fill("654");
    await row.getByRole("button",{name:"שמירת השינוי"}).click();
    await expect(row.locator("summary")).toContainText("654");
    await page.goto("/");
    await expect(page.getByText("654")).toBeVisible();
    expect(sql("select live_version_id from landing_state")).toBe(version);
  } finally {sql(`update landing_state set live_version_id=${live?`'${live}'`:"null"} where id=1`);}
});

test("quiet hours still hold measurement reminders at night, and competing editors cannot replace a new version",async()=>{
  expect(process.env.ISOLATED_CATALOG_TEST).toBe("1");
  const owner=await synthetic(randomUUID()+"@e2e.or.test",randomUUID(),true,true);
  await rpc(admin,"grant_owner_v1",{p_profile_id:owner.id});
  const id=randomUUID(), quiet=(end:string)=>({quiet_hours:{start:"23:15",end}});
  const save=(revision:number|null,end:string)=>rpc<{revision:number}>(owner.client,"save_business_setting_draft_v1",
    {p_category:"notifications",p_version_id:id,p_expected_revision:revision,p_settings:quiet(end)});
  const first=await save(null,"08:15"), second=await save(first.revision,"09:15");
  await expect(save(first.revision,"10:15")).rejects.toThrow();
  await rpc(owner.client,"publish_business_setting_v1",{p_version_id:id,p_expected_revision:second.revision,p_effective_from:new Date().toISOString(),p_reason:"בדיקה בסביבה מבודדת"});
  expect(sql("select or_private.measurement_quiet((or_private.today()+1+time '09:14') at time zone 'Asia/Jerusalem')")).toBe("t");
  expect(sql("select or_private.measurement_quiet((or_private.today()+1+time '09:15') at time zone 'Asia/Jerusalem')")).toBe("f");
});

test("each booking rule is saved in one press, can be taken back, and leaves everything else as it was",async({page,context,baseURL})=>{
  test.setTimeout(210000);
  expect(process.env.ISOLATED_CATALOG_TEST).toBe("1");
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  const owner=await synthetic("booking"+randomUUID()+"@e2e.or.test",randomUUID(),true,true);
  await rpc(admin,"grant_owner_v1",{p_profile_id:owner.id});
  await page.context().addCookies([{name:"or_session",value:owner.token,url:baseURL!}]);
  // What the previous screen left: a published version, with parts that no screen shows any more, and an open draft.
  const kept={modes:{group:{availability:{"0":[["09:00","12:00"]]},min_interval_minutes:30},personal:{min_interval_minutes:90}},no_show:{auto_restrict_after:3}};
  const first=randomUUID();
  await rpc(owner.client,"save_business_setting_draft_v1",{p_category:"booking",p_version_id:first,p_expected_revision:null,p_settings:kept});
  await rpc(owner.client,"publish_business_setting_v1",{p_version_id:first,p_expected_revision:0,p_effective_from:new Date().toISOString(),p_reason:"בדיקה בסביבה מבודדת"});
  await rpc(owner.client,"save_business_setting_draft_v1",{p_category:"booking",p_version_id:randomUUID(),p_expected_revision:null,p_settings:{approval_required:true}});
  const now=()=>JSON.parse(sql("select settings from or_private.effective_setting('booking',now())"));
  const undo=page.locator(".undo-bar"), see=page.locator(".bs-see");

  await page.goto("/coach/settings/moves");
  expect(now()).toEqual(kept);
  await expect(page.getByRole("radio",{name:"המתאמנת, ואני מאשרת"})).toBeChecked();
  await page.getByRole("radio",{name:"לפחות 24 שעות"}).check();
  await expect(see).toContainText("לפחות בעוד 24 שעות");
  expect(now()).toEqual({...kept,modes:{...kept.modes,personal:{min_interval_minutes:90,min_lead_minutes:1440}}});
  await page.getByRole("radio",{name:"שבועיים"}).check();
  await expect(see).toContainText("עד שבועיים קדימה");
  await page.getByRole("button",{name:/^הסרה/}).click();
  await expect(page.getByText("כללים קודמים שעדיין חלים")).toHaveCount(0);
  expect(now().modes.personal).toEqual({min_lead_minutes:1440,horizon_days:14});
  await page.getByRole("radio",{name:"רק אני"}).check();
  await expect(see).toContainText("כותבים לאור, והיא קובעת מועד חדש");
  expect(now().approval_required).toBe(true);
  await undo.getByRole("button",{name:"ביטול",exact:true}).click();
  await expect(page.getByRole("radio",{name:"המתאמנת, ואני מאשרת"})).toBeChecked();
  expect(now().approval_required??false).toBe(false);

  await page.goto("/coach/settings/hours");
  await expect(page.getByText("עוד לא נקבעו שעות")).toBeVisible();
  const add=async(from:string,to:string)=>{ const form=page.getByRole("form",{name:"שעות ביום ראשון"}); await form.getByLabel("משעה").selectOption(from); await form.getByLabel("עד שעה").selectOption(to); await form.getByRole("button",{name:"הוספה"}).click(); };
  await expect(page.getByRole("button",{name:/^שבת/})).toContainText("כל שעה");
  await page.getByRole("button",{name:/^ראשון/}).click();
  await add("07:00","12:00"); await expect(see).toContainText("ראשון: מ־07:00 עד 12:00");
  await expect(page.getByRole("button",{name:/^שבת/})).toContainText("סגור");
  await add("16:00","21:00"); await expect(see).toContainText("ומ־16:00 עד 21:00");
  await add("11:00","13:00"); await expect(page.locator(".bs-edit").getByRole("alert")).toContainText("חופפות");
  await page.getByRole("button",{name:"אותן שעות מראשון עד חמישי"}).click();
  await expect(see).toContainText("ראשון עד חמישי: מ־07:00 עד 12:00 ומ־16:00 עד 21:00");
  await expect(see).toContainText("שישי ושבת: סגור");
  expect(Object.keys(now().modes.personal.availability)).toEqual(["0","1","2","3","4"]);
  // The lengths are the coach's own list, and one of them is the usual one.
  const length=page.getByRole("form",{name:"אורך נוסף"});
  await length.getByLabel("אורך נוסף, בדקות").fill("50"); await length.getByRole("button",{name:"הוספה"}).click();
  await expect.poll(()=>now().session_lengths).toEqual([30,45,50,60,75,90,120]);
  await page.getByRole("button",{name:/^לקבוע כרגיל.*45 דקות/}).click();
  await expect.poll(()=>now().session_minutes).toBe(45);

  // Two windows: the later one is told, sees what holds now, and nothing is overwritten.
  const other=await context.newPage();
  await other.goto("/coach/settings/closed");
  await page.getByRole("button",{name:/^לקבוע כרגיל.*שעה וחצי/}).click();
  await expect.poll(()=>now().session_minutes).toBe(90);
  const day=sql("select or_private.today()+20"),end=sql("select or_private.today()+22");
  const close=async()=>{ await other.getByLabel("מתאריך").fill(day); await other.getByLabel("עד תאריך, כולל").fill(end); await other.getByRole("button",{name:"סגירת הימים"}).click(); };
  await close(); await expect(other.getByRole("form").getByRole("alert")).toContainText("השתנו בינתיים");
  expect(now().exception_dates).toBeUndefined();
  await other.reload(); await close();
  await expect(other.getByRole("button",{name:/^פתיחה/})).not.toHaveCount(0);
  expect(now().exception_dates).toHaveLength(3); expect(now().session_minutes).toBe(90);
  const holiday=other.getByRole("listitem").filter({hasText:"יום כיפור"});
  await expect(holiday).not.toContainText("סגור");
  await holiday.getByRole("button",{name:/^סגירה/}).click(); await expect(holiday.getByRole("button",{name:/^פתיחה/})).toBeVisible();
  await expect.poll(()=>now().exception_dates.length).toBe(4);
  expect(now().modes.group).toEqual(kept.modes.group); expect(now().no_show).toEqual(kept.no_show);
  await other.goto("/coach/settings");
  await expect(other.getByRole("link",{name:/שעות עבודה/})).toContainText("ימים ראשון עד חמישי");
  await expect(other.getByRole("link",{name:/הזזה וביטול/})).toContainText("עד שבועיים קדימה");
  await expect(other.getByRole("link",{name:/ימים סגורים/})).toContainText("הסגירה הבאה");
});
