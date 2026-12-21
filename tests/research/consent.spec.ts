import {expect,test} from "@playwright/test";
import {coachAndTrainee,login,sql} from "../e2e/fixtures";

test("grant, notice replacement and withdrawal are independent and persist on reload",async({page,baseURL})=>{
  expect(process.env.ISOLATED_RESEARCH_TEST).toBe("1");
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  expect(sql("select not research_export_enabled from or_private.pi_settings")).toBe("t");
  const {trainee}=await coachAndTrainee();
  const replace=()=>sql(`insert into public.content_versions(kind,tier,version,content,approved_at)
    select 'purpose_notice','product_research',coalesce(max(version),0)+1,
      '{"text":"מחקר סינתטי","controller":"בדיקה","purpose":"בדיקת הסכמה"}',now()
    from public.content_versions where kind='purpose_notice' and tier='product_research'`);
  const count=()=>sql(`select count(*) from public.purpose_consents where profile_id='${trainee.id}'`);
  await login(page,trainee);
  await page.goto("/app/account/privacy");
  const row=page.getByRole("listitem").filter({hasText:"מחקר מוצר"});
  const grant=row.getByRole("button",{name:"אני מסכימ/ה לשימוש זה בלבד"});
  await row.locator("summary").click();
  await expect(grant).toBeVisible();
  expect(count()).toBe("0");
  replace();
  await grant.click();
  await expect(row.getByText(/הנוסח או זמינות/)).toBeVisible();
  expect(count()).toBe("0");
  await row.locator("summary").click();
  await expect(row.getByText("מחקר סינתטי")).toBeVisible();
  await grant.click();
  const revoke=row.getByRole("button",{name:/ביטול ההסכמה/});
  await expect(revoke).toBeVisible();
  await page.reload();
  await expect(revoke).toBeVisible();
  expect(count()).toBe("1");
  replace();
  await page.reload();
  await expect(row.getByText(/נדרשת הסכמה חדשה/)).toBeVisible();
  await revoke.click();
  await expect(revoke).toHaveCount(0);
  await page.reload();
  await expect(row.getByText("ההסכמה בוטלה",{exact:true})).toBeVisible();
  expect(count()).toBe("2");
  expect(sql(`select count(*) from public.purpose_consents where profile_id='${trainee.id}' and purpose<>'product_research'`)).toBe("0");
  expect(sql("select not research_export_enabled from or_private.pi_settings")).toBe("t");
});
