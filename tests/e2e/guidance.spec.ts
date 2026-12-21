import {test,expect} from "@playwright/test";
import {coachAndTrainee,login,sql} from "./fixtures";
import copy from "../../src/content/welcome.json" with {type:"json"};

for(const tier of ["basic","premium","personal","group"] as const) {
  test(tier+" opens the matching welcome once, saves progress and reopens both guides",async({page})=>{
    const {trainee,relationshipId}=await coachAndTrainee({tier});
    await login(page,trainee);
    const begin=page.getByRole("button",{name:"הבנתי, נתחיל"});
    const card=page.locator("section").filter({has:begin});
    await expect(begin).toBeVisible();
    for(const text of copy[tier].slice(1)) await expect(card).toContainText(text);
    await expect(card).not.toContainText(/ציוד|תשלום|תאריך התחלה/);
    await expect(card.getByRole("link",{name:"לתוכנית"})).toHaveAttribute("href","/app/calendar");
    await expect(card.getByRole("link",{name:"לפרטי הליווי"})).toHaveAttribute("href","/app/account#service");
    await begin.click();
    await expect(page.getByText("1 מתוך 4")).toBeVisible();
    await page.reload();
    await expect(begin).toHaveCount(0);
    const links=["/app/calendar","/app#checkins","/app/progress","/app/messages"];
    for(const [index,href] of links.entries()) {
      const tour=page.locator('section[aria-live="polite"]').filter({hasText:(index+1)+" מתוך 4"});
      await expect(tour.getByRole("link")).toHaveAttribute("href",href);
      if(index===1) await expect(tour).toContainText(tier==="premium"?"שבועי":"חודשי");
      if(index===2) expect((await tour.innerText()).includes("סרטוני טכניקה")).toBe(tier==="premium");
      await tour.getByRole("button",{name:index===3?"סיום":"הבא",exact:true}).click();
    }
    const skip=page.getByRole("button",{name:"דילוג",exact:true});
    await expect(skip).toHaveCount(0);
    expect(sql(`select welcome_seen and tour_seen from trainee_preferences where relationship_id='${relationshipId}'`)).toBe("t");
    await page.reload();
    await expect(skip).toHaveCount(0);
    await page.goto("/app/account");
    await page.getByRole("button",{name:"הודעת הפתיחה"}).click();
    await expect(card).toContainText(copy[tier][1]);
    await skip.click();
    await page.getByRole("button",{name:"סיור באפליקציה"}).click();
    await expect(page.getByText("1 מתוך 4")).toBeVisible();
    await skip.click();
    await page.goto("/app");
    await expect(begin).toHaveCount(0);
    await expect(skip).toHaveCount(0);
  });
}
