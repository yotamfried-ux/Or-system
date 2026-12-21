import { test, expect, type Page } from "@playwright/test";
import { coachAndTrainee, login } from "./fixtures";

// Regression for the axe-wide target-size failure at 390 px on /coach/account in the password-error state:
// the section nav (.acct-toc) was sticky at top:8px underneath the 79 px sticky top bar, so a wrapped,
// multi-row nav sat over the first password toggle and left 9.9 px of it clickable.
// Rules checked at every width: no sticky nav below a sticky top bar, each toggle keeps at least 24 CSS px
// of unobscured height after it is focused (WCAG 2.5.8, 2.4.11), and the section anchor clears the bar.
const widths = [320, 390, 768, 899, 900, 1023, 1024, 1440];

async function visibleHeight(page: Page, selector: string, index: number) {
  return page.evaluate(({ selector, index }) => {
    const el = document.querySelectorAll<HTMLElement>(selector)[index];
    const r = el.getBoundingClientRect();
    let visible = 0;
    for (let y = Math.max(0, Math.ceil(r.top)); y < Math.min(innerHeight, Math.floor(r.bottom)); y += 1) {
      const hit = document.elementFromPoint(r.left + r.width / 2, y + 0.5);
      if (hit && (hit === el || el.contains(hit))) visible += 1;
    }
    return visible;
  }, { selector, index });
}

async function submitPasswordErrors(page: Page, current: string, next: string, confirm: string) {
  const form = page.locator("#password form");
  await form.getByLabel("סיסמה נוכחית", { exact: true }).fill(current);
  await page.locator("#ac-new-password").fill(next);
  await page.locator("#ac-new-confirm").fill(confirm);
  await form.getByRole("button", { name: "עדכון הסיסמה" }).click();
  await page.waitForTimeout(800);
}

async function checkAccountPage(page: Page, path: string, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(path, { waitUntil: "networkidle" });
  await submitPasswordErrors(page, "wrong-password-1", "short", "other");
  const bar = await page.evaluate(() => {
    const visible = (s: string) => { const e = document.querySelector<HTMLElement>(s); return !!e && getComputedStyle(e).display !== "none" && getComputedStyle(e).position === "sticky"; };
    const toc = document.querySelector<HTMLElement>(".acct-toc")!;
    const style = getComputedStyle(toc);
    const stickyBars = [".topbar", ".tnav"].filter(visible);
    const barBottom = Math.max(0, ...stickyBars.map((s) => document.querySelector(s)!.getBoundingClientRect().bottom));
    return { position: style.position, top: parseFloat(style.top) || 0, stickyBars, barBottom,
      margin: parseFloat(getComputedStyle(document.querySelector(".acct-sec")!).scrollMarginTop) };
  });
  if (bar.stickyBars.length) {
    expect(bar.position, `${path} @${width}: section nav must not stick underneath a sticky top bar`).not.toBe("sticky");
    expect(bar.margin, `${path} @${width}: section anchors must clear the sticky bar`).toBeGreaterThanOrEqual(bar.barBottom);
  }
  // The only shell without a sticky top bar and with room for a one-row nav is the coach desktop rail layout.
  if (path.startsWith("/coach") && width >= 1024) expect(bar.position, `${path} @${width}: desktop nav stays sticky`).toBe("sticky");
  else expect(bar.position, `${path} @${width}: a wrapped sticky nav covers focused fields on narrow screens`).not.toBe("sticky");
  const toggles = await page.locator("#password .pw__toggle").count();
  expect(toggles).toBe(3);
  for (let i = 0; i < toggles; i++) {
    expect.soft(await visibleHeight(page, "#password .pw__toggle", i), `${path} @${width}: toggle ${i} unobscured height as left by the error submit`).toBeGreaterThanOrEqual(24);
    await page.locator("#password .pw__toggle").nth(i).focus();
    const toggle = page.locator("#password .pw__toggle").nth(i);
    const box = (await toggle.boundingBox())!;
    expect.soft(box.width, `${path} @${width}: toggle ${i} width`).toBeGreaterThanOrEqual(24);
    expect.soft(await visibleHeight(page, "#password .pw__toggle", i), `${path} @${width}: toggle ${i} unobscured height when focused`).toBeGreaterThanOrEqual(24);
    // The focused control must not be covered by a sticky bar (WCAG 2.4.11).
    expect.soft(await page.evaluate((i) => {
      const el = document.querySelectorAll<HTMLElement>("#password .pw__toggle")[i];
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!hit && el.contains(hit);
    }, i), `${path} @${width}: toggle ${i} centre covered while focused`).toBe(true);
  }
}

test("coach account: sticky bars never cover the password toggles", async ({ page }) => {
  test.setTimeout(240_000);
  const { coach } = await coachAndTrainee();
  await login(page, coach);
  for (const w of widths) await checkAccountPage(page, "/coach/account", w);
});

test("trainee account: sticky bars never cover the password toggles", async ({ page }) => {
  test.setTimeout(240_000);
  const { trainee } = await coachAndTrainee();
  await login(page, trainee);
  for (const w of widths) await checkAccountPage(page, "/app/account", w);
});
