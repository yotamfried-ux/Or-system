// Self-service trainee registration and account management (migration 20261213040000), end to end against an
// isolated PostgreSQL database and the built app. Email goes to a local receiver (EMAIL_API_URL_LOOPBACK), never
// to a real provider. Synthetic accounts only; never production.
//
// The app must be started with: PUBLIC_REGISTRATION=on OR_EPHEMERAL=1 EMAIL_PROVIDER=test_loopback EMAIL_FROM=<any>
// EMAIL_API_URL_LOOPBACK=http://127.0.0.1:3199/emails. Run this file on its own (not in parallel with other
// integration files): it makes the synthetic database's coaching business unambiguous (exactly one owner).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import pg from "pg";
import { chromium } from "playwright";
import { db } from "../../scripts/verify/fixture.mjs";
import { passwordHash } from "../../src/server/credentials.mjs";
import { newSeed, sealSeed } from "../../src/server/factor.mjs";

const app = process.env.OR_TEST_APP_URL;
const sql = (s, ...args) => execFileSync(process.env.OR_TEST_PSQL ?? "psql",
  ["-X", "-At", "-v", "ON_ERROR_STOP=1", ...args.flatMap((a, i) => ["-v", `a${i}=${a}`]), db],
  { encoding: "utf8", input: s, stdio: ["pipe", "pipe", "pipe"] }).trim();

// ---- local email receiver ---------------------------------------------------------------------------------------
const mail = [];
let receiver;
before(async () => {
  receiver = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => { try { mail.push(JSON.parse(body)); } catch { /* ignore */ } res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({id: req.headers["idempotency-key"] || randomUUID()})); });
  });
  await new Promise((r) => receiver.listen(3199, "127.0.0.1", r));
});
after(() => receiver?.close());
const inbox = (to) => mail.filter((m) => m.to?.includes(to));
async function waitMail(to, count) {
  for (let i = 0; i < 60 && inbox(to).length < count; i++) await new Promise((r) => setTimeout(r, 100));
  return inbox(to);
}
// What a person presses: the button in the designed message. The plain-text part must carry the same address.
const linkIn = (m, path) => {
  const href = [...m.html.matchAll(/<a href="([^"]+)"/g)].map((x) => x[1].replaceAll("&amp;", "&")).find((x) => x.startsWith(`${app}${path}#code=`));
  if (href) assert.ok(m.text.includes(`: ${href}\n`), "both parts of the message carry the same link");
  return href;
};

// ---- TOTP for synthetic authenticator enrolment -----------------------------------------------------------------
function totp(seed, now = Date.now()) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...seed].map((c) => alphabet.indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(now / 30000)));
  const d = createHmac("sha1", key).update(counter).digest();
  return String((d.readUInt32BE(d[19] & 15) & 0x7fffffff) % 1000000).padStart(6, "0");
}

// ---- fixtures ---------------------------------------------------------------------------------------------------
const coachId = randomUUID(), coachEmail = `reg-owner.${coachId}@example.com`;
before(async () => {
  // One owner coach (the business trainees register with) and an approved privacy notice.
  sql(`update or_private.owner_grants set revoked_at = clock_timestamp() where revoked_at is null;
       insert into auth.users(id,email,password_hash,email_confirmed_at) values(:'a0',:'a1',:'a2',now());
       update public.profiles set role='coach',display_name='אור סינתטית' where id=:'a0';
       insert into or_private.owner_grants(profile_id) values(:'a0');`, coachId, coachEmail, await passwordHash(`Coach-${randomUUID()}`));
});

async function fillRegistration(page, { name, email, password, confirm = password, privacy = true, keyboard = false }) {
  await page.goto(`${app}/register`);
  await page.fill("#rg-name", name);
  await page.fill("#rg-email", email);
  await page.fill("#rg-password", password);
  await page.fill("#rg-confirm", confirm);
  if (privacy) await page.check("#rg-privacy");
  // Playwright cannot see a button settle in a page without scripts, so there the form is sent from the keyboard.
  if (keyboard) await page.press("form:has(#rg-name) button[type=submit]", "Enter");
  else await page.click("form:has(#rg-name) button[type=submit]");
}
async function signIn(page, email, password, next = "") {
  await page.goto(`${app}/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("form:has(#email) button[type=submit]");
  await Promise.race([
    page.waitForURL((u) => u.pathname !== "/login", { timeout: 15000 }),
    page.locator("#login-error").waitFor({ timeout: 15000 }),
  ]).catch(() => {});
  await page.waitForLoadState("networkidle");
}
const path = (page) => new URL(page.url()).pathname;

test("registration gate, validation, verification, routing, entitlement and account management", async () => {
  const browser = await chromium.launch({executablePath:process.env.OR_TEST_CHROMIUM});
  try {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();

    // Gate: no approved privacy notice yet → registration is closed and says so; login does not advertise it.
    await page.goto(`${app}/register`);
    assert.ok(await page.getByText("ההרשמה העצמית עוד לא פתוחה").isVisible(), "closed state without approved privacy notice");
    await page.goto(`${app}/login`);
    assert.equal(await page.getByRole("link", { name: "הרשמה" }).count(), 0, "login has no registration link while closed");
    sql(`insert into public.content_versions(kind,tier,version,content,approved_at)
         select 'privacy_notice',null,coalesce(max(version),0)+1,'{"text":"מדיניות פרטיות סינתטית לבדיקה"}',now() from public.content_versions where kind='privacy_notice';`);
    await page.goto(`${app}/login`);
    assert.ok(await page.getByRole("link", { name: "הרשמה" }).isVisible(), "login offers registration once open");

    // Validation (server-side, Hebrew, field-level).
    const id = randomUUID().slice(0, 8), email = `reg.${id}@example.com`, password = `Reg-${randomUUID()}`;
    // Without scripts: once they run, the page itself stops at the first empty field and the server is never asked.
    const plain = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
    await fillRegistration(plain, { name: "א", email: "not-an-email", password: "short", confirm: "other", privacy: false, keyboard: true });
    await plain.locator("#rg-name-e").waitFor();
    for (const f of ["#rg-name-e", "#rg-email-e", "#rg-password-e", "#rg-confirm-e", "#rg-privacy-e"]) assert.ok(await plain.locator(f).isVisible(), `error shown: ${f}`);
    await plain.context().close();
    assert.equal(sql("select count(*) from auth.registrations where email like 'not-an-email%'"), "0", "nothing stored for invalid input");

    // Honeypot: silently dropped.
    await page.goto(`${app}/register`);
    await page.evaluate(() => { document.querySelector("#rg-website").value = "http://spam.example"; });
    await page.fill("#rg-name", "בוט"); await page.fill("#rg-email", `bot.${id}@example.com`);
    await page.fill("#rg-password", password); await page.fill("#rg-confirm", password); await page.check("#rg-privacy");
    await page.click("form:has(#rg-name) button[type=submit]");
    await page.waitForURL((u) => u.pathname === "/register/check");
    assert.equal(sql("select count(*) from auth.registrations where email=:'a0'", `bot.${id}@example.com`), "0", "honeypot submission stored nothing");

    // Valid registration → check-email screen, email with link, but no account yet.
    await fillRegistration(page, { name: "נגה בדיקה", email: email.toUpperCase(), password });
    await page.waitForURL((u) => u.pathname === "/register/check");
    assert.ok(await page.getByText(email).isVisible(), "address shown for typo checking (not in the URL)");
    assert.ok(!page.url().includes("@"), "no address in the URL");
    const first = (await waitMail(email, 1))[0];
    assert.ok(first, "verification email delivered to the normalized address");
    const link1 = linkIn(first, "/auth/verify");
    assert.ok(link1, "email contains a verification link");
    assert.equal(sql("select count(*) from auth.users where lower(email)=:'a0'", email), "0", "no account before verification");

    // Existing address: same visitor answer, notice goes to the mailbox owner, no registration stored.
    await fillRegistration(page, { name: "מתחזה", email: coachEmail, password });
    await page.waitForURL((u) => u.pathname === "/register/check");
    const notice = await waitMail(coachEmail, 1);
    assert.match(notice[0].subject, /כבר יש לך חשבון/, "existing account receives a notice instead of a link");
    assert.equal(linkIn(notice[0], "/auth/verify"), undefined, "the notice grants nothing");
    const notified = await (await browser.newContext()).newPage();
    for (const target of ["/login", "/reset"]) {
      const href = new RegExp(`<a href="(${app}${target}#email=[^"]+)"`).exec(notice[0].html)?.[1];
      assert.ok(href, `the notice leads to ${target}`);
      await notified.goto("about:blank"); await notified.goto(href);
      await notified.waitForFunction((v) => document.querySelector("#email")?.value === v, coachEmail);
      assert.ok(!notified.url().includes("#"), "the address leaves the address bar");
    }
    const header = await fetch(/<img src="([^"]+)"/.exec(notice[0].html)[1]);
    assert.equal(header.headers.get("content-type"), "image/png", "the logo in the message is served");
    assert.equal(header.headers.get("cross-origin-resource-policy"), "cross-origin", "mail clients may show the logo");
    assert.equal(sql("select count(*) from auth.registrations where email=:'a0'", coachEmail.toLowerCase()), "0", "nothing queued for an existing account");

    // Resend: a new link, the earlier one stops working.
    await page.goto(`${app}/register/check`);
    if (!(await page.locator("#rs-email").isVisible())) await page.click("summary");
    await page.fill("#rs-email", email);
    await page.click("form:has(#rs-email) button[type=submit]");
    await page.getByText("נשלח אליה קישור חדש").waitFor();
    const link2 = linkIn((await waitMail(email, 2))[1], "/auth/verify");
    assert.ok(link2 && link2 !== link1, "resend issued a different link");
    await page.goto(link1);
    await page.waitForURL((u) => u.pathname === "/register/check", { timeout: 15000 });
    assert.ok(await page.getByText("הקישור כבר לא בתוקף").isVisible(), "superseded link refused");

    // Verification creates the account, signs it in and continues to onboarding.
    await page.goto(link2);
    await page.waitForURL((u) => u.pathname === "/onboarding", { timeout: 15000 });
    assert.ok(await page.getByText("כתובת האימייל אושרה והחשבון נפתח").isVisible(), "welcome confirmation");
    assert.equal(sql(`select p.role||':'||r.origin||':'||(r.coach_id=:'a1')::text||':'||(select count(*) from public.memberships m where m.relationship_id=r.id)
      from auth.users u join public.profiles p on p.id=u.id join public.coach_trainees r on r.trainee_id=u.id where lower(u.email)=:'a0'`, email, coachId),
      "trainee:self_registration:true:0", "trainee profile, relationship with the owner, no paid service");
    assert.equal(sql("select count(*) from or_private.owner_grants g join auth.users u on u.id=g.profile_id where lower(u.email)=:'a0'", email), "0", "no owner capability");

    // Reusing the link does nothing.
    const other = await (await browser.newContext()).newPage();
    await other.goto(link2);
    await other.waitForURL((u) => u.pathname === "/register/check", { timeout: 15000 });
    assert.equal(sql("select count(*) from auth.users where lower(email)=:'a0'", email), "1", "exactly one account");

    // Role isolation and entitlement: the trainee cannot reach the coach area or service pages.
    for (const target of ["/coach", "/coach/clients", "/coach/account", "/app/messages", "/app/progress", "/app/calendar"]) {
      await page.goto(`${app}${target}`);
      assert.ok(!path(page).startsWith("/coach"), `${target}: no coach area`);
      // The coach area asks for a coach's own sign-in, since both accounts may be open side by side.
      const held = target.startsWith("/coach") ? ["/login"] : ["/onboarding", "/app"];
      assert.ok(held.includes(path(page)), `${target}: held at ${held.join("/")} (got ${path(page)})`);
    }
    const api = await page.request.post(`${app}/api/v1/exports`, { headers: { origin: app, "content-type": "application/json" },
      data: { id: randomUUID(), kind: "customers", filters: {}, columns: ["name"] } });
    assert.ok([401, 403].includes(api.status()), `owner export API refused (${api.status()})`);

    // Onboarding resumption: a saved draft survives a new session (completion itself needs approved health/terms content).
    const rel = sql("select r.id from public.coach_trainees r join auth.users u on u.id=r.trainee_id where lower(u.email)=:'a0'", email);
    sql("insert into public.onboarding(relationship_id,revision,full_name,city) values(:'a0',1,'נגה בדיקה','חיפה')", rel);

    // Completed onboarding without a service: informative pending state, limited navigation, one coach notification.
    sql("update public.onboarding set completed_at=now() where relationship_id=:'a0'", rel);
    await page.goto(`${app}/app`);
    assert.ok(await page.getByRole("heading", { name: "החשבון מוכן. השירות עוד לא הופעל" }).isVisible(), "service-pending state");
    assert.equal(await page.locator(".tnav a[href='/app/messages']").count(), 0, "service navigation hidden before entitlement");
    assert.equal(sql("select count(*) from public.notifications where relationship_id=:'a0' and kind='self_signup_ready'", rel), "1", "Or notified once");
    await page.goto(`${app}/app/messages`);
    assert.equal(path(page), "/app", "messages gated until Or starts a service");

    // Sign-out, then sign-in routing from the database role; `next` cannot escalate or leave the site.
    await page.goto(`${app}/app/account`);
    await page.locator("#devices").getByRole("button", { name: "יציאה מהחשבון" }).click();
    await page.waitForURL((u) => u.pathname === "/login");
    await signIn(page, email, password, "/coach/clients");
    assert.equal(path(page), "/app", "next=/coach is ignored for a trainee");
    await page.goto(`${app}/login`);
    assert.equal(path(page), "/app", "signed-in visitor on /login goes to their area");
    await page.context().clearCookies();
    await signIn(page, email, password, "//evil.example/x");
    assert.equal(new URL(page.url()).host, new URL(app).host, "no open redirect");

    // Personal details: name and contact.
    await page.goto(`${app}/app/account`);
    await page.fill("#ac-name", "נגה לוי");
    await page.locator("form:has(#ac-name) button").click();
    await page.getByText("השם נשמר.").waitFor();
    assert.equal(sql("select display_name from public.profiles p join auth.users u on u.id=p.id where lower(u.email)=:'a0'", email), "נגה לוי");

    // Password change: wrong current refused; success revokes other sessions; old password rejected.
    const second = await (await browser.newContext()).newPage();
    await signIn(second, email, password);
    assert.equal(path(second), "/app", "second device signed in");
    const next = `Next-${randomUUID()}`;
    await page.goto(`${app}/app/account#password`);
    await page.fill("#password input[name=current], form:has(#ac-new-password) input[name=current]", "wrong-password-123");
    await page.fill("#ac-new-password", next); await page.fill("#ac-new-confirm", next);
    await page.locator("form:has(#ac-new-password) button[type=submit]").click();
    await page.getByText("הסיסמה הנוכחית אינה נכונה").waitFor();
    await page.fill("form:has(#ac-new-password) input[name=current]", password);
    await page.fill("#ac-new-password", next); await page.fill("#ac-new-confirm", "mismatch-" + next);
    await page.locator("form:has(#ac-new-password) button[type=submit]").click();
    await page.getByText("האימות אינו זהה").first().waitFor();
    await page.fill("form:has(#ac-new-password) input[name=current]", password);
    await page.fill("#ac-new-password", next); await page.fill("#ac-new-confirm", next);
    await page.locator("form:has(#ac-new-password) button[type=submit]").click();
    await page.getByText("הסיסמה עודכנה").waitFor();
    await second.goto(`${app}/app/account`);
    assert.equal(path(second), "/login", "other device signed out after the change");
    const security = await waitMail(email, 3);
    assert.ok(security.some((m) => /הסיסמה לחשבון שלך שונתה/.test(m.subject)), "security notification sent");
    await signIn(second, email, password);
    assert.equal(path(second), "/login", "previous password rejected");
    await signIn(second, email, next);
    assert.equal(path(second), "/app", "new password works");

    // Sign out other devices from the account page.
    await page.goto(`${app}/app/account`);
    await page.getByRole("button", { name: "ניתוק כל המכשירים האחרים" }).click();
    await page.getByText("כל המכשירים האחרים נותקו").waitFor();
    await second.goto(`${app}/app`);
    assert.equal(path(second), "/login", "other device revoked");

    // The account offers a quick sign-in, not an authenticator. One connected before still guards the sign-in.
    await page.goto(`${app}/app/account`);
    await page.locator("#quick").waitFor();
    assert.equal(await page.locator("#factor").count(), 0, "no authenticator is offered to a trainee");
    const uid = sql("select id from auth.users where lower(email)=:'a0'", email), seed = newSeed();
    sql("insert into auth.totp_factors(user_id,secret_box,confirmed_at) values(:'a0',:'a1',now()) returning 1", uid, sealSeed(seed, uid));
    const third = await (await browser.newContext()).newPage();
    await signIn(third, email, next);
    assert.equal(path(third), "/login/code", "password alone is not enough after enrolment");
    await third.goto(`${app}/app`);
    assert.equal(path(third), "/login", "pending sign-in grants no access");
    await third.goto(`${app}/login/code`);
    await third.fill("#otp", "000000");
    await third.click("form:has(#otp) button[type=submit]");
    await third.locator("#otp-e").waitFor();
    await new Promise((r) => setTimeout(r, 31000 - (Date.now() % 30000))); // next TOTP step (replay-protected)
    await third.fill("#otp", totp(seed));
    await third.click("form:has(#otp) button[type=submit]");
    await third.waitForURL((u) => u.pathname === "/app", { timeout: 15000 });

    // Email change: confirmed only from the new mailbox.
    const moved = `moved.${id}@example.com`;
    await page.goto(`${app}/app/account`);
    await page.click("summary:has-text('שינוי כתובת האימייל')");
    await page.fill("#ac-email", moved);
    await page.locator("form:has(#ac-email) input[name=current]").fill(next);
    await page.locator("form:has(#ac-email) button[type=submit]").click();
    await page.getByText("שלחנו קישור אישור לכתובת החדשה").waitFor();
    const change = linkIn((await waitMail(moved, 1))[0], "/auth/email");
    assert.ok(change, "confirmation sent to the new address");
    assert.equal(sql("select count(*) from auth.users where lower(email)=:'a0'", moved), "0", "not changed before confirmation");
    await page.goto(change);
    // This browser was signed in, authenticator included, and stays in the account.
    await page.waitForURL((u) => u.pathname === "/app/account", { timeout: 15000 });
    assert.ok(await page.getByText("כתובת האימייל עודכנה").isVisible(), "the change is confirmed on screen");
    assert.equal(sql("select count(*) from auth.users where lower(email)=:'a0'", moved), "1", "changed after confirmation");
    // Elsewhere the link opens nothing: only the password is left to type.
    const again = `again.${id}@example.com`;
    await page.click("summary:has-text('שינוי כתובת האימייל')");
    await page.fill("#ac-email", again);
    await page.locator("form:has(#ac-email) input[name=current]").fill(next);
    await page.locator("form:has(#ac-email) button[type=submit]").click();
    const elsewhere = await (await browser.newContext()).newPage();
    await elsewhere.goto(linkIn((await waitMail(again, 1))[0], "/auth/email"));
    await elsewhere.waitForURL((u) => u.pathname === "/login", { timeout: 15000 });
    await elsewhere.waitForFunction((v) => document.querySelector("#email")?.value === v, again);
    await elsewhere.goto(`${app}/app`);
    assert.equal(path(elsewhere), "/login", "a stranger's browser is not signed in");
    await page.goto(`${app}/app`);
    assert.equal(path(page), "/login", "the earlier session ended with the change");

    // Forgotten password via email link.
    await page.goto(`${app}/reset`);
    await page.fill("#email", again);
    await page.click("form:has(#email) button[type=submit]");
    await page.getByText("נשלח אליה קישור").waitFor();
    const reset = linkIn((await waitMail(again, 2)).at(-1), "/auth/callback");
    assert.ok(reset, "reset link delivered");
    await page.goto(reset);
    await page.waitForURL((u) => u.pathname === "/reset/update", { timeout: 15000 });
    const recovered = `Recovered-${randomUUID()}`;
    await page.fill("input[name=password]", recovered);
    await page.fill("input[name=confirm]", recovered);
    await page.click("form:has(input[name=confirm]) button[type=submit]");
    // The new password is not asked for again, but a reset never skips the authenticator.
    await page.waitForURL((u) => u.pathname === "/login/code", { timeout: 15000 });
    await page.goto(`${app}/app`);
    assert.equal(path(page), "/login", "no access before the code");
    await signIn(page, again, next);
    assert.equal(path(page), "/login", "password before recovery rejected");
  } finally {
    await browser.close();
  }
});

test("invitation: the coach only enters an address and one message opens the account", async () => {
  const email = `Mailed.${randomUUID()}@example.com`, lower = email.toLowerCase(), password = `Mailed-${randomUUID()}`;
  const coach = randomUUID(), coachPassword = `Coach-${randomUUID()}`;
  sql(`insert into auth.users(id,email,password_hash,email_confirmed_at) values(:'a0',:'a0'||'@example.com',:'a1',now());
       update public.profiles set role='coach',display_name='מאמנת סינתטית' where id=:'a0';`, coach, await passwordHash(coachPassword));
  const browser = await chromium.launch({executablePath:process.env.OR_TEST_CHROMIUM});
  try {
    const page = await (await browser.newContext()).newPage();
    await page.goto(`${app}/login`);
    await page.fill("#email", `${coach}@example.com`);
    await page.fill("#password", coachPassword);
    await page.click("form:has(#password) button[type=submit]");
    await page.waitForURL((u) => u.pathname.startsWith("/coach") || u.pathname.startsWith("/login/"), { timeout: 15000 });
    await page.goto(`${app}/coach/clients?invite=1`);
    await page.fill("#inv-email", email);
    await page.getByRole("button", { name: "שליחת הזמנה" }).click();
    await page.getByText("ההזמנה נשלחה במייל אל").waitFor();
    assert.ok(await page.getByLabel("קישור הצטרפות").isVisible(), "the link stays available as a backup");
    const [message] = await waitMail(lower, 1);
    assert.equal(message.subject, "אור הזמינה אותך להתאמן איתה");
    const link = linkIn(message, "/auth/invitation");
    assert.ok(link, "invitation link delivered");
    // The proof belongs to this address and this invitation only.
    const other = await (await browser.newContext()).newPage();
    await other.goto(link.replace(encodeURIComponent(lower), encodeURIComponent("other@example.com")));
    await other.waitForURL((u) => u.pathname === "/join" && u.searchParams.get("state") === "invalid", { timeout: 15000 });
    await other.goto(link.replace(/#code=./, (m) => "#code=" + (m.at(-1) === "0" ? "1" : "0")));
    await other.waitForURL((u) => u.pathname === "/join" && u.searchParams.get("state") === "invalid", { timeout: 15000 });
    // The invited person: one press, a password, the questionnaire.
    const guest = await (await browser.newContext()).newPage();
    await guest.goto(link);
    await guest.waitForURL((u) => u.pathname === "/reset/update", { timeout: 15000 });
    assert.equal(sql(`select count(*) from auth.password_reset_tokens r join auth.users u on u.id=r.user_id where u.email=:'a0' and r.delivered_at is null`, lower), "0", "nothing left for the mail worker");
    await guest.fill("input[name=password]", password);
    await guest.fill("input[name=confirm]", password);
    await guest.click("form:has(input[name=confirm]) button[type=submit]");
    await guest.waitForURL((u) => u.pathname === "/onboarding", { timeout: 15000 });
    assert.equal(sql(`select count(*) from public.coach_trainees c join auth.users u on u.id=c.trainee_id where u.email=:'a0' and c.coach_id=:'a1'`, lower, coach), "1");
    assert.equal(inbox(lower).length, 1, "one message is enough");
    // Pressed again later, elsewhere: sign in, with the address filled in.
    const later = await (await browser.newContext()).newPage();
    await later.goto(link);
    await later.waitForURL((u) => u.pathname === "/login" && u.searchParams.get("next")?.startsWith("/join?token="), { timeout: 15000 });
    await later.waitForFunction((v) => document.querySelector("#email")?.value === v, lower);
  } finally {
    await browser.close();
  }
});

test("invitation: the message activates the account", async () => {
  const id = randomUUID(), email = `invited.${id}@example.com`, token = randomBytes(32).toString("hex"), password = `Invited-${randomUUID()}`;
  sql(`insert into or_private.invitations(coach_id,email_digest,token_digest,expires_at)
       values(:'a0',extensions.digest(:'a1','sha256'),extensions.digest(:'a2','sha256'),now()+interval '1 day')`, coachId, email, token);
  const browser = await chromium.launch({executablePath:process.env.OR_TEST_CHROMIUM});
  try {
    const page = await (await browser.newContext()).newPage();
    await page.goto(`${app}/join?token=${token}`);
    await page.fill("input[name=email]", email);
    await page.click("form:has(input[name=email]) button");
    await page.waitForURL((u) => u.searchParams.get("state") === "pending");
    const link = linkIn((await waitMail(email, 1))[0], "/auth/callback");
    assert.ok(link, "activation link delivered");
    await page.goto(link);
    await page.waitForURL((u) => u.pathname === "/reset/update", { timeout: 15000 });
    assert.ok(await page.getByText("בוחרים סיסמה לחשבון").isVisible(), "recognised as an activation");
    await page.fill("input[name=password]", password);
    await page.fill("input[name=confirm]", password);
    await page.click("form:has(input[name=confirm]) button[type=submit]");
    await page.waitForURL((u) => u.pathname === "/onboarding", { timeout: 15000 });
    assert.ok(await page.getByText("החשבון נפתח").isVisible(), "straight in, without signing in again");
    // The same for a forgotten password.
    await page.context().clearCookies();
    await page.goto(`${app}/reset`);
    await page.fill("#email", email);
    await page.click("form:has(#email) button[type=submit]");
    await page.getByText("נשלח אליה קישור").waitFor();
    await page.goto(linkIn((await waitMail(email, 2)).at(-1), "/auth/callback"));
    await page.waitForURL((u) => u.pathname === "/reset/update", { timeout: 15000 });
    await page.fill("input[name=password]", password + "2");
    await page.fill("input[name=confirm]", password + "2");
    await page.click("form:has(input[name=confirm]) button[type=submit]");
    await page.waitForURL((u) => ["/app", "/onboarding"].includes(u.pathname), { timeout: 15000 });
  } finally {
    await browser.close();
  }
});

test("a name that carries a link never reaches the message", async () => {
  const email = `named.${randomUUID().slice(0, 8)}@example.com`;
  const browser = await chromium.launch({executablePath:process.env.OR_TEST_CHROMIUM});
  try {
    await fillRegistration(await browser.newPage(), { name: "https://evil.example פרס", email, password: `Reg-${randomUUID()}` });
    const [message] = await waitMail(email, 1);
    assert.ok(message && !(message.text + message.html).includes("evil.example"));
  } finally {
    await browser.close();
  }
});

test("concurrent verification of two pending links for one address creates one account", async () => {
  const email = `race.${randomUUID().slice(0, 8)}@example.com`;
  const notice = sql("select (or_private.published_content('privacy_notice',null)->>'id')");
  const hash = await passwordHash(`Race-${randomUUID()}`);
  const ids = [randomUUID(), randomUUID()];
  for (const [i, rid] of ids.entries())
    sql(`insert into auth.registrations(id,email,display_name,password_hash,token_hash,privacy_notice_id,coach_id,expires_at)
         values(:'a0',:'a1','מרוץ',:'a2',:'a3',:'a4',:'a5',now()+interval '1 hour')`, rid, email, hash, String(i).repeat(64), notice, coachId);
  const clients = [new pg.Client({ connectionString: db }), new pg.Client({ connectionString: db })];
  await Promise.all(clients.map((c) => c.connect()));
  try {
    const results = await Promise.all(clients.map((c, i) => c.query("select auth.complete_registration($1,$2,$3,3600) as uid", [ids[i], String(i).repeat(64), randomUUID()])));
    const created = results.map((r) => r.rows[0].uid).filter(Boolean);
    assert.equal(created.length, 1, "exactly one verification succeeds");
    assert.equal(sql("select count(*) from auth.users where lower(email)=:'a0'", email), "1", "one account");
    assert.equal(sql("select count(*) from public.coach_trainees r join auth.users u on u.id=r.trainee_id where lower(u.email)=:'a0'", email), "1", "one relationship");
  } finally {
    await Promise.all(clients.map((c) => c.end()));
  }
});

test("temporary password: expiry is enforced at sign-in and for live sessions", async () => {
  const id = randomUUID(), email = `temp.${id}@example.com`, temporary = "Abcd-Efgh-2345-Jkmn";
  sql(`insert into auth.users(id,email) values(:'a0',:'a1');
       update public.profiles set role='coach',display_name='Temp' where id=:'a0';
       select auth.set_initial_password(:'a0', :'a2');`, id, email, await passwordHash(temporary));
  const browser = await chromium.launch({executablePath:process.env.OR_TEST_CHROMIUM});
  try {
    const page = await (await browser.newContext()).newPage();
    await signIn(page, email, temporary);
    assert.equal(path(page), "/coach/account", "first sign-in held on the password form");
    await page.goto(`${app}/app`);
    assert.ok(["/login", "/coach/account"].includes(path(page)), "no trainee area bypass");
    sql("update auth.users set password_expires_at=now()-interval '1 second' where id=:'a0'", id);
    await page.goto(`${app}/coach/account`);
    assert.equal(path(page), "/login", "live session ends when the temporary password expires");
    await signIn(page, email, temporary);
    assert.ok(await page.getByText("הסיסמה הזמנית פגה").isVisible(), "expired temporary password explained, not accepted");
  } finally {
    await browser.close();
  }
});
