// Operator-issued temporary first password (migration 20261213020000): a never-activated owner signs in with it,
// lands on /coach, is held on the password form (no dashboard, no data API) until she chooses her own password,
// and the temporary password stops working afterwards. Isolated PostgreSQL + built app only; never production.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { chromium } from "playwright";
import { db } from "../../scripts/verify/fixture.mjs";
import { passwordHash } from "../../src/server/credentials.mjs";

const app = process.env.OR_TEST_APP_URL;
const sql = (s, ...args) => execFileSync(process.env.OR_TEST_PSQL ?? "psql",
  ["-X", "-At", "-v", "ON_ERROR_STOP=1", ...args.flatMap((a, i) => ["-v", `a${i}=${a}`]), db],
  { encoding: "utf8", input: s, stdio: ["pipe", "pipe", "pipe"] }).trim();

/** Signs in and waits until the browser settles on `expected` (or stays on /login with the error shown). */
async function signIn(page, email, password, expected) {
  await page.goto(`${app}/login`);
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("form:has(#email) button[type=submit]");
  if (expected === "/login") await page.locator("#login-error").waitFor({ timeout: 15000 });
  else await page.waitForURL((u) => u.pathname === expected, { timeout: 15000 });
  await page.waitForLoadState("networkidle");
  return new URL(page.url()).pathname;
}

test("temporary first password: /coach, forced change, then full access", async () => {
  const id = randomUUID(), email = `first.${id}@example.com`;
  const temporary = "Abcd-Efgh-2345-Jkmn", personal = `Personal-${randomUUID()}`;
  sql(`insert into auth.users(id,email) values(:'a0',:'a1');
       update public.profiles set role='coach',display_name='Synthetic' where id=:'a0';
       insert into or_private.owner_grants(profile_id) values(:'a0');
       select auth.set_initial_password(:'a0', :'a2');`, id, email, await passwordHash(temporary));
  assert.equal(sql("select password_change_required from auth.users where id=:'a0'", id), "t");

  const browser = await chromium.launch({executablePath:process.env.OR_TEST_CHROMIUM});
  try {
    const page = await (await browser.newContext()).newPage();
    assert.equal(await signIn(page, email, temporary, "/coach/account"), "/coach/account", "login → /coach → first-password form");
    assert.ok(await page.getByRole("heading", { name: "בחירת סיסמה אישית" }).isVisible());
    assert.equal(await page.locator("nav.rail, nav.bottomnav").count(), 0, "no dashboard navigation yet");

    await page.goto(`${app}/coach/clients`);
    assert.equal(new URL(page.url()).pathname, "/coach/account", "dashboard pages are held back");
    const api = await page.request.post(`${app}/api/v1/exports`, { headers: { origin: app, "content-type": "application/json" },
      data: { id: randomUUID(), kind: "customers", filters: {}, columns: ["name"] } });
    assert.equal(api.status(), 401, "data API treats the pending account as signed out");

    await page.fill("input[name=current]", temporary);
    await page.fill("input[name=password]", personal);
    await page.fill("input[name=confirm]", personal);
    await Promise.all([page.waitForURL((u) => u.pathname === "/coach", { timeout: 15000 }), page.click("form:has(input[name=current]) button[type=submit]")]);
    assert.ok(await page.locator("nav.rail").count() > 0, "dashboard with navigation after the change");
    assert.equal(sql("select password_change_required from auth.users where id=:'a0'", id), "f");

    await page.goto(`${app}/coach/account`);
    assert.ok(await page.getByRole("heading", { name: "אימות דו-שלבי" }).isVisible(), "owner can enrol her own authenticator");

    const fresh = await (await browser.newContext()).newPage();
    assert.equal(await signIn(fresh, email, temporary, "/login"), "/login", "temporary password no longer works");
    assert.equal(await signIn(fresh, email, personal, "/coach"), "/coach", "personal password signs in to /coach");
  } finally {
    await browser.close();
  }
});
