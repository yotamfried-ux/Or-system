import {test,expect,type Page} from "@playwright/test";
import {readFileSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {sql} from "../e2e/fixtures";

const review="/coach/settings/website";

async function confirm(page:Page,name:string) {
  const button=page.getByRole("button",{name,exact:true});
  const form=page.locator("form").filter({has:button});
  await form.locator("[name=confirmed]").check();
  await button.click();
}

test("owner-only preview, photo visibility, stale confirmation, rollback preserving draft and withdrawal",async({page,browser,baseURL})=>{
  test.setTimeout(180000);
  expect(process.env.ISOLATED_CATALOG_TEST).toBe("1");
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  expect(process.env.GCS_SITE_BUCKET).toBe("synthetic-site");
  const accounts=JSON.parse(readFileSync(".review-credentials.local.json","utf8")).accounts;
  const owner=accounts.owner??Object.values(accounts).find(a=>(a as {email:string}).email.startsWith("or@"));
  const original=sql("select content->'hero'->>'title' from landing_versions where version=1");
  expect(original).toBeTruthy();
  const title="בדיקת גרסה "+randomUUID().slice(0,8), next=title+" המשך";
  const visitor=await browser.newPage({baseURL});
  await page.goto("/login");
  await page.getByLabel("אימייל").fill(owner.email);
  await page.getByLabel("סיסמה").fill(owner.password);
  await page.getByRole("button",{name:"כניסה"}).click();
  await page.waitForURL(/\/coach/);
  const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBOgAAAAASUVORK5CYII=","base64");
  await page.goto("/coach/settings/business");
  await page.getByText("נכסים לאתר ולמאגר המקצועי",{exact:true}).click();
  const input=page.locator("#landing-media-file");
  await input.setInputFiles({name:"test.png",mimeType:"image/png",buffer:png});
  const response=page.waitForResponse(res=>res.url().endsWith("/api/v1/media")&&res.request().method()==="POST");
  await page.locator("form").filter({has:input}).getByRole("button",{name:"העלאה"}).click();
  const upload=await response;
  expect(upload.status()).toBe(201);
  const {object}=await upload.json();
  const media="/api/v1/landing/media/"+object.slice(8);
  async function save(text:string,asset:string) {
    await page.goto("/coach/settings/business");
    await page.getByText("עריכת דף הנחיתה",{exact:true}).click();
    await page.locator('[name="hero.title"]').fill(text);
    await page.locator('[name="contact.area"]').fill("אזור לבדיקה");
    await page.locator('[name="object0"]').fill(asset);
    await page.locator('[name="alt0"]').fill("תמונה לבדיקה");
    await page.getByRole("button",{name:"שמירת טיוטה"}).click();
    await expect(page.getByText(/הטיוטה נשמרה/)).toBeVisible();
    await page.getByRole("link",{name:/סקירה, פרסום/}).click();
    await expect(page.getByRole("heading",{name:text,exact:true})).toBeVisible();
  }
  await save(title,"landing/"+randomUUID()+".png");
  await confirm(page,"פרסום הטיוטה");
  await expect(page.getByText(/טעינת תמונה נכשלה/)).toBeVisible();
  await save(title,object);
  await page.getByRole("link",{name:/תצוגה מקדימה/}).click();
  await expect(page.locator("#txt-hero-title")).toHaveText(title);
  await expect(page.locator('.v5-lp-hero img')).toHaveAttribute("alt","תמונה לבדיקה");
  await expect.poll(()=>page.locator('.v5-lp-hero img').evaluate((el:HTMLImageElement)=>el.naturalWidth)).toBe(1);
  const preview=page.url();
  await visitor.goto(preview);
  await expect(visitor).toHaveURL(/\/login/);
  expect((await visitor.request.get(media+"?preview=draft")).status()).toBe(404);
  expect((await visitor.request.get(media)).status()).toBe(404);
  await visitor.goto("/");
  const publishedTitle=await visitor.locator("#txt-hero-title").innerText();
  expect(publishedTitle).toContain("כוח שנשאר.");
  await expect(visitor.locator("#txt-hero-title")).not.toHaveText(title);
  await page.getByRole("link",{name:"חזרה לסקירה"}).click();
  const stale=await page.context().newPage();
  await stale.goto(review);
  await page.getByRole("button",{name:"פרסום הטיוטה"}).click();
  await expect(page.locator("input[name=confirmed]:invalid")).toHaveCount(2);
  await confirm(page,"פרסום הטיוטה");
  await expect(page.getByText("הטיוטה פורסמה.")).toBeVisible();
  await confirm(stale,"ביטול פרסום");
  await expect(stale.getByText(/המסלולים השתנו/)).toBeVisible();
  await stale.close();
  await visitor.reload();
  await expect(visitor.locator("#txt-hero-title")).toHaveText(title);
  await expect(visitor.getByText("אזור לבדיקה")).toBeVisible();
  const photo=await visitor.request.get(media);
  expect(photo.headers()["cache-control"]).toContain("no-store");
  expect(await photo.body()).toEqual(png);
  await save(next,object);
  async function restore() {
    await page.goto(review+"?version=1");
    await expect(page.getByRole("heading",{name:original,exact:true})).toBeVisible();
    await confirm(page,"שחזור ופרסום כגרסה חדשה");
    await expect(page.getByText("התוכן שוחזר ופורסם כגרסה חדשה.")).toBeVisible();
  }
  await restore();
  await expect(page.getByRole("heading",{name:next,exact:true})).toBeVisible();
  await visitor.reload();
  await expect(visitor.locator("#txt-hero-title")).toHaveText(publishedTitle);
  expect((await visitor.request.get(media)).status()).toBe(404);
  await confirm(page,"ביטול פרסום");
  await expect(page.getByText("הפרסום בוטל.")).toBeVisible();
  for(const path of ["/","/online"]) {
    await visitor.goto(path);
    await expect(visitor.getByText("הדף עוד לא פורסם")).toBeVisible();
  }
  await confirm(page,"פרסום הטיוטה");
  await expect(page.getByText("הטיוטה פורסמה.")).toBeVisible();
  await restore();
  await expect(page.getByRole("heading",{name:original,exact:true})).toBeVisible();
  await visitor.close();
});
