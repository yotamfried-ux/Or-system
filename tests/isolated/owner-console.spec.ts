import {test,expect} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {admin,rpc,sql} from "../e2e/fixtures";
import {synthetic} from "../../scripts/verify/fixture.mjs";

test("isolated owner reviews a plan, sets reminders, publishes and retires the version",async({page,baseURL})=>{
  expect(process.env.ISOLATED_CATALOG_TEST).toBe("1");
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  const code="p"+randomUUID().slice(0,8);
  const title="מסלול בדיקה "+code;
  const owner=await synthetic(code+"@e2e.or.test",randomUUID(),true,true);
  await rpc(admin,"grant_owner_v1",{p_profile_id:owner.id});
  await page.context().addCookies([{name:"or_session",value:owner.token,url:baseURL!}]);
  await page.goto("/coach/settings/prices");
  const catalog=page.locator("#catalog");
  await catalog.getByText("יצירת מסלול",{exact:true}).click();
  const form=catalog.locator("form").filter({has:page.locator("input[name=code]")});
  await form.locator("[name=code]").fill(code);
  await form.locator("[name=title]").fill(title);
  await form.locator("[name=price]").fill("123.45");
  await form.getByRole("button").click();
  const draft=catalog.getByText(title+" · גרסה 1 · טיוטה",{exact:true});
  await expect(draft).toBeVisible();
  await catalog.getByText("תדירות מדידות · "+title).click();
  const cadence=catalog.locator("details").filter({has:page.getByText("תדירות מדידות · "+title,{exact:true})}).locator("form");
  await cadence.locator("[name=weight]").fill("8");
  await cadence.locator("[name=circ]").fill("35");
  await cadence.getByRole("button").click();
  await expect.poll(()=>sql(`select weight_days||'/'||circumference_days from or_private.measurement_cadence c join public.plans p on p.id=c.plan_id where p.code='${code}'`)).toBe("8/35");
  await page.reload();
  await draft.click();
  const publish=catalog.locator("details").filter({has:page.getByText(title+" · גרסה 1 · טיוטה",{exact:true})}).locator("form").filter({has:page.locator("input[value=publish]")});
  await publish.locator("textarea").fill("בדיקה בסביבה מבודדת");
  await publish.getByRole("button").click();
  await expect(publish.locator("[name=confirmed]:invalid")).toHaveCount(1);
  const version=()=>sql(`select state||'/'||price_minor from public.plan_versions v join public.plans p on p.id=v.plan_id where p.code='${code}'`);
  expect(version()).toBe("draft/12345");
  await publish.locator("[name=confirmed]").check();
  await publish.getByRole("button").click();
  await expect.poll(version).toBe("published/12345");
  await page.reload();
  const published=catalog.getByText(title+" · גרסה 1 · פורסם",{exact:true});
  await published.click();
  const retire=catalog.locator("details").filter({has:page.getByText(title+" · גרסה 1 · פורסם",{exact:true})}).locator("form").filter({has:page.locator("input[value=retire]")});
  await retire.locator("[name=end]").fill(sql("select (now() at time zone 'Asia/Jerusalem')::date + 2"));
  await retire.locator("[name=confirmed]").check();
  await retire.getByRole("button").click();
  await expect.poll(version).toBe("retired/12345");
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
  await page.goto("/coach/settings/moves");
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
