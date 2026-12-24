import {test,expect} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {coachAndTrainee,ensureApprovedContent,login,rpc,sql,workoutToday} from "../e2e/fixtures";

test("signed personal late cancellation charges once across two tabs and competing freeze writes serialize",async({page,context,baseURL})=>{
  expect(process.env.ISOLATED_TERMS_TEST).toBe("1");
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  ensureApprovedContent();
  const agreement=randomUUID(),policy=randomUUID(),member=randomUUID();
  sql(`insert into content_versions(id,kind,tier,version,content,approved_at)
    select '${agreement}','terms','personal',max(version)+1,
      '{"title":"test","service_policy":"v2","text":"fixture","disclaimer":"fixture"}',now() from content_versions where kind='terms' and tier='personal';
    insert into membership_policies(id,terms_id,freeze_max_days,freeze_notice_days,approved_at)
      values('${policy}','${agreement}',14,0,now())`);
  const {coach,trainee,relationshipId:rel}=await coachAndTrainee({tier:"personal"});
  await rpc(coach.client,"start_membership_v1",{p_membership_id:member,p_relationship_id:rel,p_tier:"personal",
    p_starts_on:sql("select or_private.today()"),p_initial_months:6,p_sessions:6});
  const {calendarId}=await workoutToday(coach,rel);
  const balance=()=>sql(`select remaining_sessions from memberships where id='${member}'`);
  await login(page,trainee);
  const second=await context.newPage();
  const tabs=[page,second];
  for(const tab of tabs) {
    await tab.goto("/app/calendar");
    await tab.getByRole("button",{name:"הזזה או ביטול"}).click();
    await tab.getByRole("button",{name:"ביטול האימון",exact:true}).click();
    await expect(tab.getByRole("alert").filter({hasText:"48 שעות או פחות"})).toBeVisible();
  }
  await page.getByRole("button",{name:"חזרה ללא שינוי"}).click();
  expect(balance()).toBe("6");
  await page.getByRole("button",{name:"ביטול האימון",exact:true}).click();
  await Promise.all(tabs.map(tab=>tab.getByRole("button",{name:"אישור ביטול וניכוי מפגש"}).click()));
  for(const tab of tabs) await expect(tab.getByRole("dialog")).toHaveCount(0);
  expect(balance()).toBe("5");
  expect(sql(`select count(*) from or_private.late_changes where workout='${calendarId}'`)).toBe("1");
  expect(sql(`select count(*) from membership_events where membership_id='${member}' and kind='session_used'`)).toBe("1");
  await page.reload();
  await expect(page.getByRole("button",{name:"הזזה או ביטול"})).toHaveCount(0);
  const freeze=(day:number)=>coach.client.rpc("change_membership_v1",{
    p_membership_id:member,p_request_id:randomUUID(),p_expected_revision:1,p_action:"freeze",
    p_payload:{starts_on:sql("select or_private.today()+"+day),ends_on:sql("select or_private.today()+"+(day+14))}
  });
  const results=await Promise.all([freeze(3),freeze(30)]);
  expect(results.filter(r=>r.error===null)).toHaveLength(1);
  expect(results.find(r=>r.error)?.error?.code).toBe("40001");
  expect(sql(`select sum(ends_on-starts_on) from membership_freezes where membership_id='${member}'`)).toBe("14");

  sql(`insert into membership_business_days(day,is_business_day)
    select d::date,extract(isodow from d) not in (5,6)
    from generate_series(or_private.today(),or_private.today()+210,interval '1 day') d on conflict do nothing`);
  const date=sql(`select or_private.business_deadline(ends_on,14) from memberships where id='${member}'`).split("-").reverse().map(Number).join(".");
  await page.goto("/app/account");
  const service=page.locator("#service");
  await expect(service).toContainText("14 ימי עסקים");
  await expect(service).toContainText(date);
  await page.getByRole("button",{name:"בקשה לסיום המסגרת",exact:true}).click();
  await expect(page.getByRole("dialog")).toContainText(date);
  await page.getByRole("button",{name:"שליחת הבקשה",exact:true}).click();
  await expect(service.getByRole("status")).toContainText(date);
  await page.reload();
  await expect(service.getByRole("status")).toContainText(date);
  await page.getByRole("button",{name:"ביטול בקשת הסיום",exact:true}).click();
  await page.getByRole("button",{name:"כן, להמשיך במסגרת",exact:true}).click();
  // An open dialog hides the page behind it from role queries. Wait until the saved answer closes it.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(service.getByRole("status")).toHaveCount(0);
  expect(sql(`select count(*) from membership_events where membership_id='${member}'
    and kind in ('cancellation_requested','cancellation_withdrawn')`)).toBe("2");
});
