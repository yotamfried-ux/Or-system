import { test, expect } from "@playwright/test";
import {publicRoutes,transitions,factor} from "../accessibility/inventory";
import {auditState,reflow} from "../accessibility/check";
import {coachAndTrainee,login} from "./fixtures";

test.describe("Accessibility & RTL Qualification (SI 5568 / WCAG 2.2 AA)", () => {
  for (const route of publicRoutes) {
    test(`axe WCAG 2.2 AA, landmarks, skip link, and RTL on ${route}`, async ({ page }) => {
      await page.goto(route, { waitUntil: "networkidle" });
      await page.evaluate(async () => {
        const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        const step = Math.max(240, Math.round(window.innerHeight * 0.75));
        for (let y = 0; y <= maxY; y += step) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 50));
        }
        window.scrollTo(0, maxY);
        await new Promise((r) => setTimeout(r, 450));
        window.scrollTo(0, 0);
        await document.fonts.ready;
        await Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined)));
      });

      expect(new URL(page.url()).pathname).toBe(route);
      const htmlAttrs = await page.evaluate(() => ({
        lang: document.documentElement.lang,
        dir: document.documentElement.dir,
        mainCount: document.querySelectorAll("main").length,
        mainIdCount: document.querySelectorAll("#main").length,
        skipHref: document.querySelector("a.skip")?.getAttribute("href") ?? null,
      }));
      expect(htmlAttrs.lang).toBe("he");
      expect(htmlAttrs.dir).toBe("rtl");
      expect(htmlAttrs.mainCount).toBe(1);
      expect(htmlAttrs.mainIdCount).toBe(1);
      expect(htmlAttrs.skipHref).toBe("#main");

      await auditState(page,route);
      await reflow(page,route);
    });
  }

  for(const {path,post,failure} of transitions) test("waiting and expired challenge "+path,async({page})=>{
    // Pause the exchange locally to exercise the otherwise transient state.
    let release!:()=>void;
    const hold=new Promise<void>(resolve=>{release=resolve;});
    await page.route(post,async route=>{
      await hold;
      await route.fulfill({status:400});
    });
    try {
      const request=page.waitForRequest(r=>new URL(r.url()).pathname===post&&r.method()==="POST");
      await page.goto(path+"#code=synthetic");
      await request;
      await expect(page.locator("main [role=status]")).toBeVisible();
      expect(new URL(page.url()).hash).toBe("");
      await auditState(page,path+" waiting");
      await reflow(page,path);
    } finally {release();}
    await page.waitForURL(failure);
    await auditState(page,path+" expired");
    await reflow(page,path+" expired");
  });

  test("factor challenge requires a pending login and labels invalid input",async({page,context})=>{
    const {totp}=await import("../../scripts/review-seed-totp.mjs");
    // The owner uses step-up. Only an enrolled trainee gets a sign-in challenge.
    const {trainee:user}=await coachAndTrainee();
    await login(page,user);
    await page.goto("/app/account#factor");
    const section=page.locator("#factor");
    await section.getByLabel("סיסמה נוכחית",{exact:true}).fill(user.password);
    await section.getByRole("button",{name:"חיבור אפליקציית אימות"}).click();
    const seed=(await section.locator(".acct-seed").innerText()).replaceAll(" ","");
    await section.getByLabel("קוד מהאפליקציה").fill(totp(seed));
    await section.getByRole("button",{name:"אישור והפעלה"}).click();
    await page.waitForURL(/factor=enrolled/);
    await context.clearCookies();
    await page.goto("/login");
    await page.getByLabel("אימייל").fill(user.email);
    await page.getByLabel("סיסמה").fill(user.password);
    await page.getByRole("button",{name:"כניסה"}).click();
    await page.waitForURL(url=>url.pathname===factor);
    const input=page.getByLabel("קוד בן 6 ספרות");
    await expect(input).toBeFocused();
    await auditState(page,factor);
    await reflow(page,factor);
    await input.fill("123");
    await input.press("Enter");
    await expect(input).toHaveAttribute("aria-invalid","true");
    await expect(input).toHaveAttribute("aria-describedby","otp-e");
    await expect(page.locator("#otp-e[role=alert]")).toBeVisible();
    await auditState(page,factor+" error");
  });
});

test("accessibility help uses the confirmed public contact without sending anything",async({page})=>{
  const {WHATSAPP}=await import("../../src/content/business");
  await page.goto("/accessibility");
  const contact=page.getByRole("region",{name:/דיווח על בעיית נגישות/});
  const phone=contact.getByRole("link",{name:/התקשרו/});
  await expect(phone).toHaveAttribute("href","tel:"+WHATSAPP.international);
  const message=contact.getByRole("link",{name:/וואטסאפ/});
  const url=new URL((await message.getAttribute("href"))!);
  expect(url.origin+url.pathname).toBe("https://wa.me/"+WHATSAPP.waNumber);
  expect(url.searchParams.get("text")).toContain("נגישות");
  await phone.focus();
  await page.keyboard.press("Tab");
  await expect(message).toBeFocused();
});

test("closing conversation keeps full opacity through entry and reduced motion",async({page})=>{
  for(const reducedMotion of ["no-preference","reduce"] as const){
    await page.emulateMedia({reducedMotion});
    await page.goto("/");
    const bubble=page.locator(".v5-lp-chat__in");
    await bubble.scrollIntoViewIfNeeded();
    if(reducedMotion==="no-preference") await expect(page.locator("#sec-closing")).toHaveClass(/v5-is-in/);
    const samples=await bubble.evaluate(el=>{
      const chain=[el,el.closest(".v5-lp-chat")!,el.closest(".v5-lp-final__content-col")!,el.closest("#sec-closing")!];
      const animations=chain.flatMap(n=>n.getAnimations());
      return [0,.25,.5,.75,1].flatMap(f=>{
        for(const a of animations){
          a.pause();
          const timing=a.effect!.getComputedTiming();
          a.currentTime=(timing.delay??0)+Number(timing.duration)*f;
        }
        return chain.map(n=>parseFloat(getComputedStyle(n).opacity));
      });
    });
    expect(samples).toEqual(Array(20).fill(1));
  }
});
