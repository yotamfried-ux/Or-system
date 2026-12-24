import { readFileSync } from "node:fs";
import { expect, test } from "./test";
import { randomUUID } from "node:crypto";
import { coachAndTrainee, login, sql } from "./fixtures";

// Journey A: a visitor leaves a lead on the public landing page; the owner sees it and manages it. Requires LEADS_ENABLED=on and the seeded synthetic owner.
test("a lead from the landing page reaches the owner, who marks it contacted and closes it", async ({ page }) => {
  const creds = JSON.parse(readFileSync(".review-credentials.local.json", "utf8")).accounts as Record<string, { email: string; password: string }>;
  const owner = creds.owner ?? Object.values(creds).find((a) => a.email.startsWith("or@"))!;
  sql("delete from public.landing_leads where contact = '0501234567'"); // synthetic DB: clear only this spec's leads without affecting parallel specs
  const name = `Lead ${randomUUID().slice(0, 6)}`;
  await page.goto("/#contact");
  await page.getByLabel("שם", { exact: true }).fill(name);
  await page.getByLabel("מספר טלפון").fill("0501234567");
  await page.getByRole("button", { name: "שליחת פנייה" }).click();
  await expect.poll(() => sql(`select count(*) from public.landing_leads where name='${name}'`)).toBe("1");

  await page.goto("/login");
  await page.getByLabel("אימייל").fill(owner.email);
  await page.getByLabel("סיסמה").fill(owner.password);
  await page.getByRole("button", { name: "כניסה" }).click();
  await page.waitForURL(/\/coach/);
  await page.goto("/coach/settings/leads");
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toBeVisible();
  await expect(row).toContainText("חדשה");
  await expect(row.getByRole("link",{name:"מענה בוואטסאפ"})).toHaveAttribute("href","https://wa.me/972501234567");
  // Keep the old row mounted until the server acknowledges the transition.
  // A reason entered in that window would be discarded by the revision key.
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/coach/settings/leads", async route => {
    if (route.request().method() === "POST") await hold;
    await route.continue();
  });
  try {
    await row.getByRole("button", { name: "סימון שחזרתי" }).click();
    await expect(row.getByLabel("סיבת סגירה")).toBeDisabled({ timeout: 5000 });
  } finally {
    release();
  }
  await expect(row).toContainText("חזרתי אליה");
  await expect.poll(() => sql(`select status from public.landing_leads where name='${name}'`)).toBe("contacted");
  await row.getByRole("button", { name: "סגירה" }).click(); // without a reason nothing is sent: the press leads to the reason
  await expect(row.getByLabel("סיבת סגירה")).toBeFocused();
  expect(sql(`select status from public.landing_leads where name='${name}'`)).toBe("contacted");
  await row.getByLabel("סיבת סגירה").selectOption("no_response");
  await row.getByRole("button", { name: "סגירה" }).click();
  await expect.poll(() => sql(`select status from public.landing_leads where name='${name}'`)).toBe("closed");
  await expect(row).toContainText("אין מענה");
});

test("owner sees counts over the entire lead list and a stale editor cannot close a changed lead",async({page,context})=>{
  test.setTimeout(180000);
  const creds=JSON.parse(readFileSync(".review-credentials.local.json","utf8")).accounts;
  const owner=creds.owner??Object.values(creds).find(a=>(a as {email:string}).email.startsWith("or@"));
  const marker="Inbox"+randomUUID().slice(0,8);
  sql(`insert into landing_leads(id,name,contact_kind,contact,notice_version,source_hash,created_at)
    select gen_random_uuid(),'${marker}-'||n,'email','case@example.invalid',1,repeat('f',64),
           now()-n*interval '1 millisecond' from generate_series(1,55) n`);
  const total=Number(sql("select count(*) from landing_leads where status='new'"));
  await page.goto("/login");
  await page.getByLabel("אימייל").fill(owner.email);
  await page.getByLabel("סיסמה").fill(owner.password);
  await page.getByRole("button",{name:"כניסה"}).click();
  await page.waitForURL(/\/coach/);
  await page.goto("/coach/settings/leads");
  const panel=page.locator('[aria-labelledby="ld-t"]');
  await expect(panel).toContainText(total+" חדשות");
  await panel.getByRole("link",{name:"חדשה ("+total+")",exact:true}).click();
  const pages=page.getByRole("navigation",{name:"עמודי פניות"});
  await expect(pages).toContainText(total+" פניות");
  await pages.getByText("הבא").click();
  await expect(pages).toContainText("עמוד 2");
  await pages.getByText("הבא").click();
  await expect(pages).toContainText("עמוד 3");
  const name=marker+"-55";
  const other=await context.newPage();
  await other.goto(page.url());
  const stale=other.getByRole("row").filter({hasText:name});
  // A choice made before the page is interactive is lost, so repeat it until the close button answers to it.
  await expect(async()=>{
    await stale.getByLabel("סיבת סגירה").selectOption("");
    await stale.getByLabel("סיבת סגירה").selectOption("duplicate");
    await expect(stale.getByRole("button",{name:"סגירה",exact:true})).toBeEnabled({timeout:1000});
  }).toPass({timeout:30000});
  await page.getByRole("row").filter({hasText:name}).getByText("סימון שחזרתי").click();
  await expect.poll(()=>sql(`select status from landing_leads where name='${name}'`)).toBe("contacted");
  await stale.getByRole("button",{name:"סגירה",exact:true}).click();
  await expect(stale).toContainText("הנתונים השתנו");
  expect(sql(`select status from landing_leads where name='${name}'`)).toBe("contacted");
  await other.close();
});

test("a lost inquiry receipt retries identical details once without a second lead",async({page,baseURL})=>{
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  const marker="Lost-"+randomUUID().slice(0,8);
  const sent:string[]=[];
  await page.route("**/api/v1/leads",async route=>{
    sent.push(route.request().postData()!);
    const response=await route.fetch();
    if(sent.length===1) {
      expect(response.status()).toBe(201);
      return route.abort("failed");
    }
    await route.fulfill({response});
  });
  await page.goto("/#contact");
  const name=page.getByLabel("שם",{exact:true});
  await name.fill(marker);
  await page.getByLabel("מספר טלפון").fill("0501234567");
  await page.getByRole("button",{name:"שליחת פנייה"}).click();
  await expect(page.getByText(/ייתכן שהפנייה נשמרה/)).toBeVisible();
  await expect(name).toBeDisabled();
  const count=()=>sql(`select count(*) from landing_leads where name='${marker}'`);
  expect(count()).toBe("1");
  await page.getByRole("button",{name:"ניסיון חוזר עם אותם הפרטים"}).click();
  await expect(page.getByText("הפנייה התקבלה")).toBeVisible();
  expect(sent.length).toBe(2);
  expect(sent[0]===sent[1]).toBe(true);
  expect(count()).toBe("1");
});

test("a lead who left an email is invited without typing the address again", async ({ page }) => {
  const { coach } = await coachAndTrainee();
  sql(`insert into or_private.owner_grants(profile_id) values ('${coach.id}')`);
  const id = randomUUID(), email = `lead.${id.slice(0, 8)}@e2e.or.test`;
  sql(`insert into public.landing_leads(id,name,contact_kind,contact,notice_version,source_hash)
    values ('${id}','Lead ${id.slice(0, 6)}','email','${email}',1,'${"0".repeat(64)}')`);
  await login(page, coach);
  await page.goto("/coach/settings/leads");
  await page.getByRole("row").filter({ hasText: email }).getByRole("link", { name: /שליחת הזמנה/ }).click();
  await expect(page.getByLabel("אימייל של המתאמנת")).toHaveValue(email);
  expect(page.url()).not.toContain("?email");
  sql(`delete from public.landing_leads where id='${id}'`);
});
