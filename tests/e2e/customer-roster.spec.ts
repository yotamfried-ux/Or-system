import {test,expect} from "./test";
import {randomUUID} from "node:crypto";
import {admin,rpc,sql} from "./fixtures";
import {synthetic} from "../../scripts/verify/fixture.mjs";

test("owner filters compose and survive paging, export and reset",async({page,baseURL})=>{
  const id=randomUUID();
  const owner=await synthetic(id+"@e2e.or.test",randomUUID(),true);
  await rpc(admin,"grant_owner_v1",{p_profile_id:owner.id});
  const label="לקוחות "+id.slice(0,8);
  sql(`insert into auth.users(id,email,password_hash,email_confirmed_at)
    select md5('${id}'||k)::uuid,md5('${id}'||k)||'@e2e.or.test','synthetic',now() from generate_series(1,501) k;
    update public.profiles set display_name='${label} '||lpad(k::text,3,'0')
      from generate_series(1,501) k where id=md5('${id}'||k)::uuid;
    insert into coach_trainees(coach_id,trainee_id)
      select '${owner.id}',md5('${id}'||k)::uuid from generate_series(1,501) k;`);
  await page.context().addCookies([{name:"or_session",value:owner.token,url:baseURL!}]);
  await page.goto("/coach/clients?q="+encodeURIComponent(label)+"&page=99999999");
  const rows=page.locator("tbody tr");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(label+" 501");
  await page.getByRole("link",{name:"הקודם",exact:true}).click();
  await expect(rows).toHaveCount(25);
  await page.getByLabel("סינון לפי סטטוס").selectOption("onboarding");
  await page.getByLabel("מיון",{exact:true}).selectOption("last_activity");
  await page.getByText("חיפוש וסינון",{exact:true}).click();
  await expect(page).toHaveURL(/sort=last_activity/);
  await page.locator(".cl-filters").getByText(/דורשות טיפול/).click();
  await expect(rows).toHaveCount(0);
  await expect(page.locator("#q")).toHaveValue(label);
  await expect(page.getByLabel("סינון לפי סטטוס")).toHaveValue("onboarding");
  // One press exports the list as it is filtered on the screen.
  const asked=page.waitForRequest(r=>r.url().endsWith("/api/v1/exports")&&r.method()==="POST");
  await page.getByRole("button",{name:"ייצוא לאקסל"}).click();
  expect((await asked).postDataJSON()).toMatchObject({kind:"customers",filters:{quick:"attention",sort:"last_activity",status:"onboarding",query:label,part:1}});
  await expect(page.getByText("הרשימה ירדה, 0 שורות.")).toBeVisible();
  await page.locator(".cl-filters").getByText(/^הכול|^כול/).first().click();
  await expect(rows).toHaveCount(25);
  const files:string[]=[];
  page.on("download",d=>files.push(d.suggestedFilename()));
  await page.getByRole("button",{name:"ייצוא לאקסל"}).click();
  await expect(page.getByText("ירדו 2 קבצים, 501 שורות.")).toBeVisible({timeout:30000});
  await expect.poll(()=>files.length).toBe(2);
  await page.goBack();
  await page.getByRole("link",{name:"איפוס",exact:true}).click();
  await expect(page.locator("#q")).toHaveValue("");
});

test("a closed client stays listed without a link to an unavailable profile",async({page,baseURL})=>{
  const id=randomUUID();
  const owner=await synthetic(id+"@e2e.or.test",randomUUID(),true);
  await rpc(admin,"grant_owner_v1",{p_profile_id:owner.id});
  const label="סגירה "+id.slice(0,8);
  sql(`insert into auth.users(id,email,password_hash,email_confirmed_at)
    select md5('${id}'||k)::uuid,md5('${id}'||k)||'@e2e.or.test','synthetic',now() from generate_series(1,2) k;
    update public.profiles set display_name='${label} '||k from generate_series(1,2) k where id=md5('${id}'||k)::uuid;
    insert into coach_trainees(coach_id,trainee_id,active,closed_at)
      select '${owner.id}',md5('${id}'||k)::uuid,k=1,case when k=2 then now() end from generate_series(1,2) k;`);
  await page.context().addCookies([{name:"or_session",value:owner.token,url:baseURL!}]);
  await page.goto("/coach/clients?q="+encodeURIComponent(label));
  await expect(page.locator("tbody tr")).toHaveCount(2);
  const closed=page.locator("tbody tr").filter({hasText:label+" 2"});
  await expect(closed).toContainText("הליווי נסגר");
  await expect(closed.getByRole("link")).toHaveCount(0);
  await page.getByRole("link",{name:label+" 1"}).click();
  await expect(page.getByRole("heading",{level:1})).toContainText(label+" 1");
});
