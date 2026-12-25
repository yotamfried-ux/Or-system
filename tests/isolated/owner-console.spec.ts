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
    await expect(page.getByText("321")).toContainText("לחודש");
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

test("owner profile and quiet hours persist, competing editors cannot replace the new version",async({page,baseURL})=>{
  expect(process.env.ISOLATED_CATALOG_TEST).toBe("1");
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  const name="עסק בדיקה "+randomUUID().slice(0,8);
  const owner=await synthetic(randomUUID()+"@e2e.or.test",randomUUID(),true,true);
  await rpc(admin,"grant_owner_v1",{p_profile_id:owner.id});
  await page.context().addCookies([{name:"or_session",value:owner.token,url:baseURL!}]);
  const second=await page.context().newPage();
  await Promise.all([page.goto("/coach/settings/business"),second.goto("/coach/settings/business")]);
  await second.locator("#bp-name").fill("טיוטה ישנה");
  await page.locator("#bp-name").fill(name);
  await page.locator("#bp-phone").fill("");
  await page.locator("#bp-email").fill("");
  await page.getByRole("button",{name:"שמירה ופרסום פרופיל"}).click();
  await expect(page.getByText("פרופיל העסק פורסם ונשמר.")).toBeVisible();
  await second.getByRole("button",{name:"שמירה ופרסום פרופיל"}).click();
  await expect(second.getByText(/הנתונים השתנו בינתיים/)).toBeVisible();
  await second.close();
  await page.reload();
  await expect(page.locator("#bp-name")).toHaveValue(name);
  await page.goto("/coach/settings/alerts");
  await page.locator("#nt-s").fill("23:15");
  await page.locator("#nt-e").fill("09:15");
  await page.getByRole("button",{name:"שמירת העדפות התראה"}).click();
  await expect(page.getByText("העדפות ההתראות נשמרו.")).toBeVisible();
  await page.reload();
  await expect(page.locator("#nt-s")).toHaveValue("23:15");
  await expect(page.locator("#nt-e")).toHaveValue("09:15");
  expect(sql("select (or_private.effective_setting('profile',now())).settings->>'business_name'")).toBe(name);
  expect(sql("select or_private.measurement_quiet((or_private.today()+1+time '09:14') at time zone 'Asia/Jerusalem')")).toBe("t");
  expect(sql("select or_private.measurement_quiet((or_private.today()+1+time '09:15') at time zone 'Asia/Jerusalem')")).toBe("f");
});

test("booking review preserves windows, rejects stale publication and restores an immutable version as draft",async({page,baseURL})=>{
  test.setTimeout(210000);
  expect(process.env.ISOLATED_CATALOG_TEST).toBe("1");
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  const owner=await synthetic("booking"+randomUUID()+"@e2e.or.test",randomUUID(),true,true);
  await rpc(admin,"grant_owner_v1",{p_profile_id:owner.id});
  await page.context().addCookies([{name:"or_session",value:owner.token,url:baseURL!}]);
  const draft=randomUUID();
  const settings={modes:{group:{availability:{"0":[["09:00","12:00"]]},min_interval_minutes:30}},
    exception_dates:["2031-01-03"],approval_required:true,no_show:{auto_restrict_after:3}};
  await rpc(owner.client,"save_business_setting_draft_v1",{p_category:"booking",p_version_id:draft,p_expected_revision:null,p_settings:settings});
  await page.goto("/coach/settings/booking");
  const panel=page.locator('[aria-labelledby="bk-t"]');
  await panel.getByText("עריכת טיוטת מדיניות הזמנות",{exact:false}).click();
  await expect(panel.locator('[name="group.day0"]')).toHaveValue("09:00-12:00");
  await panel.locator('[name="group.capacity"]').fill("12");
  await panel.getByText("שמירת טיוטה לבדיקה",{exact:true}).click();
  await expect(panel.getByRole("status")).toContainText("הטיוטה נשמרה");
  const stored=()=>JSON.parse(sql(`select settings from business_setting_versions where id='${draft}'`));
  expect(stored()).toMatchObject({...settings,modes:{group:{...settings.modes.group,capacity:12}}});
  const publish=async()=>{
    await panel.locator('[name="reason"]').fill("אישור סינתטי לבדיקה");
    await panel.locator('[name="date"]').fill(sql("select (now() at time zone 'Asia/Jerusalem')::date"));
    await panel.locator('[name="confirm"]').check();
    await panel.getByRole("button",{name:"פרסום מדיניות ההזמנות"}).click();
  };
  await rpc(owner.client,"save_business_setting_draft_v1",{p_category:"booking",p_version_id:draft,p_expected_revision:1,p_settings:settings});
  await publish();
  await expect(panel.getByRole("alert")).toBeVisible();
  expect(sql(`select state from business_setting_versions where id='${draft}'`)).toBe("draft");
  // The refusal keeps the form open with the typed reason, shows the newer draft and asks to confirm it again.
  await expect(panel.locator('[name="confirm"]')).not.toBeChecked();
  await expect(panel.locator('[name="reason"]')).toHaveValue("אישור סינתטי לבדיקה");
  await publish();
  await expect(panel.getByRole("status")).toContainText("הגרסה פורסמה");
  await panel.getByText("היסטוריית מדיניות ההזמנות",{exact:true}).click();
  await panel.locator("summary").filter({hasText:"בתוקף מ־"}).first().click();
  await panel.getByRole("button",{name:"שחזור כטיוטה חדשה"}).click();
  await expect(panel.getByRole("status")).toContainText("הטיוטה נשמרה");
  expect(sql(`select count(*) from business_setting_versions a join business_setting_versions b
    on a.settings=b.settings and a.id<>b.id where a.id='${draft}' and a.state='published' and b.state='draft' and b.category='booking'`)).toBe("1");
  expect(stored()).toEqual(settings);
});
