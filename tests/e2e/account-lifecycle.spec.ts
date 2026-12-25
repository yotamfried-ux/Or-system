import { unfold } from "./coach-ui";
import { createHash, randomUUID } from "node:crypto";
import { expect, test, type Page } from "./test";
import { createAccount, login, sql } from "./fixtures";
import { signed } from "../../src/server/credentials.mjs";

// Coach account lifecycle on SYNTHETIC accounts in the isolated verification database. Nothing here touches a real
// account, a real mailbox or a deployed database. Links are produced exactly as the operator workflow / mailer
// produce them: a token row whose digest is sha256(signed("recovery", id)), opened through /auth/callback#code=.

const q = (s: string) => `'${s.replaceAll("'", "''")}'`;
const digest = (code: string) => createHash("sha256").update(code).digest("hex");

/** A provisioned coach account with no password yet (as the operator provisions Or), plus a fresh account link. */
function provisionCoach(owner = false) {
  const id = randomUUID();
  const email = `coach.new.${id.slice(0, 8)}@e2e.or.test`;
  sql(`insert into auth.users(id,email) values(${q(id)},${q(email)})`);
  sql(`update public.profiles set role='coach', display_name='מאמנת חדשה' where id=${q(id)}`);
  if (owner) sql(`insert into or_private.owner_grants(profile_id) values(${q(id)}) on conflict do nothing`);
  return { id, email };
}
function issueLink(userId: string, hours = 48) {
  const rid = randomUUID();
  const code = signed("recovery", rid);
  sql(`select auth.issue_account_link(${q(userId)},${q(rid)},${q(digest(code))},interval '${hours} hours')`);
  return { rid, url: `/auth/callback#code=${encodeURIComponent(code)}` };
}
function recoveryLinkFor(email: string) {
  const rid = sql(`select r.id from auth.password_reset_tokens r join auth.users u on u.id=r.user_id where lower(u.email)=${q(email.toLowerCase())} and r.used_at is null order by r.created_at desc limit 1`);
  return rid ? `/auth/callback#code=${encodeURIComponent(signed("recovery", rid))}` : null;
}
async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("אימייל").fill(email);
  await page.getByLabel("סיסמה", { exact: true }).fill(password);
  await page.getByRole("button", { name: "כניסה", exact: true }).click();
}
const loginRefused = (page: Page) => expect(page.getByRole("alert").filter({ hasText: "האימייל או הסיסמה אינם נכונים" })).toBeVisible();

test.beforeEach(() => { sql("delete from auth.or_throttle"); });

test("first-time activation: Hebrew password setup, validation feedback, activation, sign-in and the coach dashboard; the link is single-use", async ({ page }) => {
  const coach = provisionCoach();
  const link = issueLink(coach.id);
  await page.goto(link.url);
  await page.waitForURL(/\/reset\/update$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ברוכים הבאים! בוחרים סיסמה לחשבון");

  const pw = page.getByLabel("סיסמה חדשה", { exact: true });
  const confirm = page.getByLabel("אימות הסיסמה", { exact: true });
  // Too short, then a mismatch: clear Hebrew feedback, nothing saved.
  await pw.fill("short"); await confirm.fill("short");
  await page.getByRole("button", { name: "הפעלת החשבון" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "לפחות 8 תווים" })).toBeVisible();
  const password = `Activate-1${randomUUID().slice(0, 7)}`;
  await pw.fill(password); await confirm.fill(password + "x");
  // Length and letters+numbers met; the confirmation does not match yet.
  await expect(page.getByRole("list", { name: "דרישות הסיסמה" }).locator("li[data-ok]")).toHaveCount(2);
  await page.getByRole("button", { name: "הפעלת החשבון" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "האימות אינו זהה" })).toBeVisible();
  // Show/hide toggles the field type.
  await page.getByRole("button", { name: "הצגת התווים" }).first().click();
  await expect(pw).toHaveAttribute("type", "text");
  await confirm.fill(password);
  // All three rules met: length, letters and numbers, confirmation matches.
  await expect(page.getByRole("list", { name: "דרישות הסיסמה" }).locator("li[data-ok]")).toHaveCount(3);
  await page.getByRole("button", { name: "הפעלת החשבון" }).click();

  // Straight into the account, without typing the same details again.
  await page.waitForURL(/\/coach$/);
  expect(sql(`select used_at is not null from auth.password_reset_tokens where id=${q(link.rid)}`)).toBe("t");
  await expect(page.getByRole("navigation", { name: "ניווט ראשי" }).first()).toBeVisible();

  // Reused link: refused, with a way forward.
  await page.context().clearCookies();
  await page.goto(link.url);
  await page.waitForURL(/(?:\/login\?link=expired|\/reset\/update)$/);
  if (page.url().includes("/reset/update")) await expect(page.getByRole("heading", { name: "הקישור כבר לא בתוקף" })).toBeVisible();
  else await expect(page.getByRole("status").filter({ hasText: "הקישור פג או כבר נוצל" })).toBeVisible();
});

test("activation links: invalid, expired and superseded links are refused; a fresh link invalidates every earlier one", async ({ page }) => {
  const coach = provisionCoach();
  // Invalid (tampered signature).
  await page.goto(`/auth/callback#code=${randomUUID()}.${"0".repeat(64)}`);
  await page.waitForURL(/\/login\?link=expired/);
  await expect(page.getByRole("status").filter({ hasText: "הקישור פג או כבר נוצל" })).toBeVisible();
  // Expired.
  const old = issueLink(coach.id);
  sql(`update auth.password_reset_tokens set expires_at=now()-interval '1 minute' where id=${q(old.rid)}`);
  await page.goto(old.url);
  await page.waitForURL(/\/reset\/update$/);
  await expect(page.getByRole("heading", { name: "הקישור כבר לא בתוקף" })).toBeVisible();
  await expect(page.getByRole("link", { name: "לבקשת קישור חדש" })).toHaveAttribute("href", "/reset");
  // Superseded: issuing a new link kills the previous (e.g. exposed) one.
  const exposed = issueLink(coach.id);
  const fresh = issueLink(coach.id);
  expect(sql(`select used_at is not null from auth.password_reset_tokens where id=${q(exposed.rid)}`)).toBe("t");
  await page.context().clearCookies();
  await page.goto(exposed.url);
  await page.waitForURL(/\/reset\/update$/);
  await expect(page.getByRole("heading", { name: "הקישור כבר לא בתוקף" })).toBeVisible();
  await page.context().clearCookies();
  await page.goto(fresh.url);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ברוכים הבאים! בוחרים סיסמה לחשבון");
  // Links are capped at 72 hours whatever the operator asks for.
  const long = issueLink(coach.id, 500);
  expect(Number(sql(`select extract(epoch from expires_at-now())/3600 from auth.password_reset_tokens where id=${q(long.rid)}`))).toBeLessThanOrEqual(72);
});

test("account settings: navigation, wrong current password, password change signs out other devices, old password rejected", async ({ page, browser }) => {
  const coach = await createAccount("coach", "מאמנת הגדרות", true);
  await login(page, coach);
  await page.waitForURL(/\/coach/);
  // A second device signed in at the same time.
  const other = await browser.newContext({ baseURL: test.info().project.use.baseURL, locale: "he-IL" });
  const otherPage = await other.newPage();
  await signIn(otherPage, coach.email, coach.password);
  await otherPage.waitForURL(/\/coach/);

  // Entry point in the coach navigation.
  const nav = page.getByRole("navigation", { name: "ניווט ראשי" }).first();
  if (await nav.getByRole("link", { name: "החשבון שלי" }).isVisible()) await nav.getByRole("link", { name: "החשבון שלי" }).click();
  else {
    await page.getByRole("link", { name: "תפריט" }).click();
    await page.getByRole("link", { name: /החשבון שלי/ }).click();
  }
  await page.waitForURL(/\/coach\/account/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("שלום");
  await expect(page.getByText(coach.email)).toBeVisible();
  await expect(page.getByText("החשבון מחובר גם ב-")).toBeVisible();

  const form = page.locator("#password");
  await form.getByLabel("סיסמה נוכחית", { exact: true }).fill("not-the-password-123");
  const next = `Changed-${randomUUID().slice(0, 8)}`;
  await form.getByLabel("סיסמה חדשה", { exact: true }).fill(next);
  await form.getByLabel("אימות הסיסמה", { exact: true }).fill(next);
  await form.getByRole("button", { name: "עדכון הסיסמה" }).click();
  await expect(form.getByRole("alert").filter({ hasText: "הסיסמה הנוכחית אינה נכונה" })).toBeVisible();
  const hashBefore = sql(`select password_hash from auth.users where id=${q(coach.id)}`);

  await form.getByLabel("סיסמה נוכחית", { exact: true }).fill(coach.password);
  await form.getByLabel("סיסמה חדשה", { exact: true }).fill(next);
  await form.getByLabel("אימות הסיסמה", { exact: true }).fill(next);
  await form.getByRole("button", { name: "עדכון הסיסמה" }).click();
  await page.waitForURL(/password=changed/);
  await expect(page.getByRole("status").filter({ hasText: "הסיסמה עודכנה" })).toBeVisible();
  expect(sql(`select password_hash<>${q(hashBefore)} from auth.users where id=${q(coach.id)}`)).toBe("t");
  expect(sql(`select position('${next}' in password_hash) from auth.users where id=${q(coach.id)}`)).toBe("0");
  // This browser stays signed in on a rotated session; the other device is signed out.
  await page.reload();
  await expect(page).toHaveURL(/\/coach\/account/);
  await otherPage.goto("/coach");
  await otherPage.waitForURL(/\/login/);
  await other.close();

  // Logout, then the old password is refused and the new one works.
  await page.locator("#devices").getByRole("button", { name: "יציאה מהחשבון" }).click();
  await page.waitForURL(/\/login/);
  await signIn(page, coach.email, coach.password);
  await loginRefused(page);
  await signIn(page, coach.email, next);
  await page.waitForURL(/\/coach$/);
});

test("forgotten password: neutral response, single-use expiring link, new password works, previous password rejected", async ({ page }) => {
  const coach = await createAccount("coach", "מאמנת איפוס", true);
  // Unknown address: same neutral answer, no token created.
  await page.goto("/reset");
  await page.getByLabel("אימייל").fill(`nobody.${randomUUID().slice(0, 6)}@e2e.or.test`);
  await page.getByRole("button", { name: "שליחת קישור" }).click();
  await expect(page.getByRole("status")).toContainText("אם יש חשבון עם הכתובת");
  await page.goto("/reset");
  await page.getByLabel("אימייל").fill(coach.email);
  await page.getByRole("button", { name: "שליחת קישור" }).click();
  await expect(page.getByRole("status")).toContainText("אם יש חשבון עם הכתובת");
  expect(sql(`select count(*) from auth.password_reset_tokens r join auth.users u on u.id=r.user_id where u.id=${q(coach.id)} and r.expires_at<=now()+interval '20 minutes' and r.used_at is null`)).toBe("1");

  const url = recoveryLinkFor(coach.email)!;
  await page.goto(url);
  await page.waitForURL(/\/reset\/update$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("בחירת סיסמה חדשה");
  const next = `Reset-${randomUUID().slice(0, 8)}`;
  await page.getByLabel("סיסמה חדשה", { exact: true }).fill(next);
  await page.getByLabel("אימות הסיסמה", { exact: true }).fill(next);
  await page.getByRole("button", { name: "שמירת הסיסמה" }).click();
  await page.waitForURL(/\/coach$/);
  await page.context().clearCookies();
  await signIn(page, coach.email, coach.password);
  await loginRefused(page);
  await signIn(page, coach.email, next);
  await page.waitForURL(/\/coach$/);
  // Single use.
  await page.context().clearCookies();
  await page.goto(url);
  await page.waitForURL(/\/reset\/update$|\/login\?link=expired/);
  expect(page.url().includes("link=expired") || await page.getByRole("heading", { name: "הקישור כבר לא בתוקף" }).isVisible()).toBe(true);
});

test("authenticator: private enrolment for the owner, then step-up verification; wrong codes refused", async ({ page }) => {
  const owner = await createAccount("owner", "בעלת עסק בדיקה", true);
  sql(`insert into or_private.owner_grants(profile_id) values(${q(owner.id)}) on conflict do nothing`);
  const { totp } = await import("../../scripts/review-seed-totp.mjs");
  await login(page, owner);
  await page.goto("/coach/account#factor");
  const sec = page.locator("#factor");
  await expect(sec.getByText("עדיין לא מחובר")).toBeVisible();
  await sec.getByLabel("סיסמה נוכחית", { exact: true }).fill("wrong-password-xyz");
  await sec.getByRole("button", { name: "חיבור אפליקציית אימות" }).click();
  await expect(sec.getByRole("alert").filter({ hasText: "הסיסמה הנוכחית אינה נכונה" })).toBeVisible();
  await sec.getByLabel("סיסמה נוכחית", { exact: true }).fill(owner.password);
  await sec.getByRole("button", { name: "חיבור אפליקציית אימות" }).click();
  await expect(sec.getByRole("img", { name: /קוד QR/ })).toBeVisible();
  const seed = (await sec.locator(".acct-seed").innerText()).replaceAll(" ", "");
  expect(seed).toMatch(/^[A-Z2-7]{32}$/);
  // Stored only as an encrypted box.
  expect(sql(`select position(${q(seed)} in secret_box) from auth.totp_factors where user_id=${q(owner.id)}`)).toBe("0");
  const now = totp(seed);
  await sec.getByLabel("קוד מהאפליקציה").fill(now === "000000" ? "111111" : "000000");
  await sec.getByRole("button", { name: "אישור והפעלה" }).click();
  await expect(sec.getByRole("alert").filter({ hasText: "הקוד לא אומת" })).toBeVisible();
  await sec.getByLabel("קוד מהאפליקציה").fill(totp(seed));
  await sec.getByRole("button", { name: "אישור והפעלה" }).click();
  await page.waitForURL(/factor=enrolled/);
  await expect(page.locator("#factor").getByText("מחובר: הקודים מהאפליקציה פעילים")).toBeVisible();
  // Step-up for sensitive operations with the enrolled authenticator.
  await page.locator("#factor").getByLabel("קוד בן 6 ספרות").fill(totp(seed));
  await page.locator("#factor").getByRole("button", { name: "אימות", exact: true }).click();
  await expect(page.getByText("האימות בתוקף עד 15 דקות")).toBeVisible();
  expect(sql(`select count(*) from auth.sessions where user_id=${q(owner.id)} and aal='aal2' and revoked_at is null`)).not.toBe("0");
  // Fifteen minutes later a payment asks for the code first, in place, and only then shows its fields.
  const later = () => sql(`update auth.sessions set factor_at=now()-interval '20 minutes' where user_id=${q(owner.id)} and aal='aal2'`);
  later();
  await page.goto("/coach/reports?view=payments");
  await unfold(page, "רישום תשלום שלא מופיע ברשימה");
  const pay = page.locator("details#pay"), code = pay.getByLabel("קוד מאפליקציית האימות");
  await expect(pay.locator("#pay-amount")).toHaveCount(0);
  await code.fill("12");
  await pay.getByRole("button", { name: "אימות והמשך" }).click();
  await expect(code).toBeFocused();
  sql(`update auth.owner_counters set last_counter=last_counter-2 where profile_id=${q(owner.id)}`);
  await code.fill(totp(seed));
  await pay.getByRole("button", { name: "אימות והמשך" }).click();
  await expect(pay.locator("#pay-amount")).toBeVisible();
  // The old shared environment seed authorises nothing: only this account's enrolled factor exists.
  expect(sql(`select count(*) from auth.totp_factors where user_id=${q(owner.id)} and confirmed_at is not null`)).toBe("1");
});

test("role isolation and session expiry: visitors and trainees cannot reach coach account settings; expired sessions are signed out", async ({ page }) => {
  await page.goto("/coach/account");
  await page.waitForURL(/\/login/);
  const trainee = await createAccount("trainee", "מתאמנת בידוד");
  await login(page, trainee);
  await page.goto("/coach/account");
  // A coach may sign in beside the trainee. The page is only the form, without a message about the other account.
  await page.waitForURL(/\/login\?area=coach/);
  await expect(page.locator("main .banner--info[role=status]")).toHaveCount(0);
  await page.goto("/app");
  await page.waitForURL(/\/app|\/onboarding|\/join/);
  // A non-owner coach sees no authenticator section.
  await page.context().clearCookies();
  const coach = await createAccount("coach", "מאמנת לא בעלים", true);
  await login(page, coach);
  await page.goto("/coach/account");
  await expect(page.locator("#factor")).toHaveCount(0);
  // Session expiry.
  sql(`update auth.sessions set not_after=now()-interval '1 second' where user_id=${q(coach.id)}`);
  await page.goto("/coach/account");
  await page.waitForURL(/\/login/);
});
