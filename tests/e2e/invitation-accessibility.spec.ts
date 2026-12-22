import {test,expect} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {coachAndTrainee,login,sql} from "./fixtures";
import {auditState,reflow} from "../accessibility/check";

test("keyboard invitation validation, private link, clipboard denial and reopening",async({page})=>{
  test.setTimeout(120000);
  const {coach}=await coachAndTrainee();
  const count=()=>Number(sql(`select count(*) from or_private.invitations where coach_id='${coach.id}'`));
  const initial=count();
  await page.addInitScript(()=>Object.defineProperty(navigator,"clipboard",{
    value:{writeText:async()=>{throw new DOMException("Denied","NotAllowedError");}},
  }));
  await login(page,coach);
  await page.goto("/coach/clients?invite=1");
  const field=page.getByLabel("אימייל של המתאמנת");
  const modal=page.getByRole("dialog");
  await expect(field).toBeFocused();
  await field.fill("invalid");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(modal.getByRole("alert")).toHaveText(/נא להזין/);
  await expect(field).toHaveAttribute("aria-describedby","inv-err");
  expect.soft(await field.evaluate(e=>document.activeElement===e),"return to invalid field").toBe(true);
  expect.soft(await field.inputValue(),"retain attempted input").toBe("invalid");
  expect(count()).toBe(initial);
  await auditState(page,"invitation error");
  await reflow(page,"invitation error");
  await field.fill(randomUUID()+"@e2e.or.test");
  await field.press("Enter");
  await expect(modal.getByRole("status").filter({hasText:"ההזמנה נוצרה"})).toBeVisible();
  expect(count()).toBe(initial+1);
  const link=page.getByLabel("קישור הצטרפות");
  expect.soft(await link.evaluate(e=>document.activeElement===e),"focus after submit").toBe(true);
  await auditState(page,"invitation created");
  await reflow(page,"invitation created");
  await modal.getByRole("button",{name:"העתקת הקישור"}).click();
  await expect.soft(modal.getByRole("alert")).toContainText("ידנית",{timeout:3000});
  expect.soft(await link.evaluate(e=>e instanceof HTMLInputElement && document.activeElement===e &&
    e.selectionStart===0 && !!e.value && e.selectionEnd===e.value.length),"select for manual copy").toBe(true);
  await page.keyboard.press("Escape");
  const trigger=page.getByRole("button",{name:"הזמנת מתאמנת",exact:true});
  await expect(trigger).toBeFocused();
  await trigger.press("Enter");
  await expect.soft(field).toBeFocused({timeout:3000});
  expect(await link.count(),"previous private link must be removed").toBe(0);
});
