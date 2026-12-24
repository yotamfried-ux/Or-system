import {expect,test} from "@playwright/test";
import {createAccount,login,sql} from "../e2e/fixtures";

test("owner sees the exact previously sent aggregate and receipt, regular coach does not",async({page,baseURL})=>{
  expect(process.env.ISOLATED_RESEARCH_TEST).toBe("1");
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  expect(sql("select not research_export_enabled from or_private.pi_settings")).toBe("t");
  const body=JSON.parse(sql("select body from or_private.pi_reports where state='sent' and receiver_code='accepted' order by window_start desc limit 1"));
  expect(body.rows).toEqual([{metric_id:"paid_conversion",eligible_distinct:60,numerator:25,denominator:60}]);
  const account=await createAccount("pi","בדיקת דוחות",true);
  await login(page,account);
  await page.goto("/coach/settings/privacy");
  const panel=page.locator('section[aria-labelledby="pi-t"]');
  await expect(page.getByRole("heading",{name:"פרטיות ומשפטי",exact:true})).toBeVisible();
  await expect(panel).toHaveCount(0);
  sql(`insert into or_private.owner_grants(profile_id) values('${account.id}')`);
  try {
    await page.reload();
    await expect(panel.getByText(/25 מתוך 60/)).toBeVisible();
    await panel.getByText("שדות הדוח המלאים").click();
    expect(JSON.parse(await panel.locator("pre").innerText())).toEqual(body);
    await panel.getByText(/היסטוריית מסירה/).click();
    await expect(panel.getByRole("listitem").filter({hasText:"accepted"})).toContainText("נשלח");
    await expect(panel.getByRole("button",{name:"הפקת דוח חודשי"})).toBeDisabled();
    await expect(panel.getByRole("checkbox",{name:/ייצוא דוחות/})).not.toBeChecked();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  } finally {
    sql(`update or_private.owner_grants set revoked_at=clock_timestamp() where profile_id='${account.id}'`);
  }
  await page.reload();
  await expect(panel).toHaveCount(0);
});
