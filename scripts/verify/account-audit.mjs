// Visual + accessibility audit of the authentication and account screens (V1 §31), on a disposable database only.
// Captures every screen/state at the 8 required widths (horizontal-overflow check), saves 2x screenshots at 390 and
// 1440 for review, and runs axe (WCAG 2.2 A/AA) at 390 and 1440.
//
// Needs: a built app on OR_TEST_APP_URL started with PUBLIC_REGISTRATION=on, EMAIL_PROVIDER=test_loopback, EMAIL_FROM and
// EMAIL_API_URL_LOOPBACK=http://127.0.0.1:3199/emails; OR_TEST_DB_URL (superuser) and OR_EPHEMERAL=1.
// Makes the synthetic database's business unambiguous (one owner), so never point it at a shared database.
import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { resolve } from "node:path";
import * as axePkg from "@axe-core/playwright";
import { chromium } from "playwright";
import { passwordHash } from "../../src/server/credentials.mjs";
import { isolatedDatabase } from "./guard.mjs";
import { settlePage, VIEWPORT_HEIGHT, WIDTHS } from "./shared.mjs";

if (process.env.OR_EPHEMERAL !== "1") throw new Error("account-audit runs only against a disposable database (OR_EPHEMERAL=1).");
const app = process.env.OR_TEST_APP_URL ?? "http://127.0.0.1:3100";
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(app) || process.env.EMAIL_PROVIDER !== "test_loopback") throw Error("Isolated test receiver required");
const db = isolatedDatabase(process.env.OR_TEST_DB_URL);
const out = resolve(process.env.ACCOUNT_AUDIT_DIR ?? "docs/frontend/evidence/account-2026-12-13");
const AxeBuilder = axePkg.AxeBuilder ?? axePkg.default?.AxeBuilder ?? axePkg.default ?? axePkg;
const sql = (s, ...args) => execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", ...args.flatMap((a, i) => ["-v", `a${i}=${a}`]), db],
  { encoding: "utf8", input: s }).trim();

const mail = [];
const receiver = createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { try { mail.push(JSON.parse(b)); } catch { /* */ } res.end(JSON.stringify({id:req.headers["idempotency-key"] ?? randomUUID()})); }); });
await new Promise((r) => receiver.listen(3199, "127.0.0.1", r));

function totp(seed) {
  const a = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const key = Buffer.from([...seed].map((c) => a.indexOf(c).toString(2).padStart(5, "0")).join("").match(/.{8}/g).map((b) => parseInt(b, 2)));
  const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const d = createHmac("sha1", key).update(c).digest();
  return String((d.readUInt32BE(d[19] & 15) & 0x7fffffff) % 1e6).padStart(6, "0");
}

// ---- synthetic business: one owner, approved privacy notice, an entitled-less self-registered trainee ----------
const pw = `Audit-${randomUUID()}`, hash = await passwordHash(pw);
const coach = randomUUID(), done = randomUUID(), fresh = randomUUID(), tag = coach.slice(0, 6);
const coachEmail = `audit-owner.${tag}@example.com`, doneEmail = `audit-ready.${tag}@example.com`, freshEmail = `audit-new.${tag}@example.com`;
if (sql("select count(*) from or_private.owner_grants where revoked_at is null") !== "0") throw Error("Dedicated owner-free fixture required");
sql(`begin;
  insert into auth.users(id,email,password_hash,email_confirmed_at) values(:'a0',:'a3',:'a6',now()),(:'a1',:'a4',:'a6',now()),(:'a2',:'a5',:'a6',now());
  update public.profiles set role='coach',display_name='אור זנדבנק' where id=:'a0';
  update public.profiles set display_name='נגה לוי' where id=:'a1';
  update public.profiles set display_name='דנה כהן' where id=:'a2';
  insert into or_private.owner_grants(profile_id) values(:'a0');
  insert into public.coach_trainees(coach_id,trainee_id,origin) values(:'a0',:'a1','self_registration'),(:'a0',:'a2','self_registration');
  insert into public.onboarding(relationship_id,revision,full_name,city,completed_at) select id,1,'נגה לוי','חיפה',now() from public.coach_trainees where trainee_id=:'a1';
  insert into public.content_versions(kind,tier,version,content,approved_at)
    select 'privacy_notice',null,coalesce(max(version),0)+1,'{"text":"מדיניות פרטיות סינתטית"}',now() from public.content_versions where kind='privacy_notice'; commit;`,
  coach, done, fresh, coachEmail, doneEmail, freshEmail, hash);

const browser = await chromium.launch({ executablePath: process.env.OR_TEST_CHROMIUM });
const results = [];
mkdirSync(out, { recursive: true });

async function signIn(page, email) {
  await page.goto(`${app}/login`);
  await page.fill("#email", email); await page.fill("#password", pw);
  await page.click("form:has(#email) button[type=submit]");
  await page.waitForURL((u) => u.pathname !== "/login", { timeout: 20000 });
}
async function capture(name, open) {
  const ctx = await browser.newContext({ locale: "he-IL", timezoneId: "Asia/Jerusalem", deviceScaleFactor: 2, viewport: { width: 1440, height: VIEWPORT_HEIGHT } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  console.log(`… ${name}`);
  try {
    await open(page);
    const widths = [];
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
      await settlePage(page);
      const m = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth, dir: document.documentElement.dir || getComputedStyle(document.body).direction }));
      widths.push({ width, overflow: m.scroll > m.inner, dir: m.dir });
      if (width === 390 || width === 1440) {
        await page.screenshot({ path: `${out}/${name}-${width}.png`, fullPage: true });
        const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa","wcag22a","wcag22aa"]).analyze();
        widths.at(-1).incomplete = axe.incomplete.map(v=>v.id);
        widths.at(-1).axe = axe.violations.map((v) => `${v.id} (${v.nodes.length})`);
      }
    }
    results.push({ name, path: new URL(page.url()).pathname, widths });
  } catch (e) {
    results.push({ name, error: String(e?.message ?? e) });
  } finally { await ctx.close(); }
}

await capture("login", (p) => p.goto(`${app}/login`));
await capture("login-error", async (p) => {
  await p.goto(`${app}/login`); await p.fill("#email", coachEmail); await p.fill("#password", "wrong-password-1");
  await p.click("form:has(#email) button[type=submit]"); await p.locator("#login-error").waitFor();
});
await capture("register", (p) => p.goto(`${app}/register`));
await capture("register-errors", async (p) => {
  await p.goto(`${app}/register`); await p.fill("#rg-name", "א"); await p.fill("#rg-email", "x"); await p.fill("#rg-password", "short");
  await p.fill("#rg-confirm", "other"); await p.click("form:has(#rg-name) button[type=submit]"); await p.locator("#rg-name-e").waitFor();
});
await capture("register-check", async (p) => {
  await p.goto(`${app}/register`); await p.fill("#rg-name", "שירה אברהם"); await p.fill("#rg-email", `audit-signup.${tag}@example.com`);
  await p.fill("#rg-password", pw); await p.fill("#rg-confirm", pw); await p.check("#rg-privacy");
  await p.click("form:has(#rg-name) button[type=submit]"); await p.waitForURL((u) => u.pathname === "/register/check");
});
await capture("register-link-expired", (p) => p.goto(`${app}/register/check?link=expired`));
await capture("reset", (p) => p.goto(`${app}/reset`));
await capture("onboarding-welcome", async (p) => { await signIn(p, freshEmail); await p.goto(`${app}/onboarding?welcome=1`); });
await capture("app-service-pending", async (p) => { await signIn(p, doneEmail); await p.goto(`${app}/app`); });
await capture("app-account", async (p) => { await signIn(p, doneEmail); await p.goto(`${app}/app/account`); });
await capture("coach-account", async (p) => { await signIn(p, coachEmail); await p.goto(`${app}/coach/account`); });
await capture("login-code", async (p) => {
  await signIn(p, doneEmail); await p.goto(`${app}/app/account#factor`);
  await p.locator("#factor input[name=current]").fill(pw); await p.locator("#factor button[type=submit]").first().click();
  const seed = (await p.locator(".acct-seed").textContent()).replace(/\s/g, "");
  await p.fill("#ac-otp", totp(seed)); await p.getByRole("button", { name: "אישור והפעלה" }).click();
  await p.getByText("אפליקציית האימות מחוברת").waitFor();
  await p.context().clearCookies();
  await p.goto(`${app}/login`); await p.fill("#email", doneEmail); await p.fill("#password", pw);
  await p.click("form:has(#email) button[type=submit]"); await p.waitForURL((u) => u.pathname === "/login/code");
});
sql("update or_private.owner_grants set revoked_at=clock_timestamp() where profile_id=:'a0'",coach); // no single owner → gate closed
await capture("register-closed", (p) => p.goto(`${app}/register`));

await browser.close();
receiver.close();
writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 2) + "\n");
const failures = results.filter((r) => r.error || r.widths.some((w) => w.overflow || w.axe?.length || w.dir !== "rtl"));
for (const r of results) console.log(r.error ? `ERROR ${r.name}: ${r.error}` :
  `${r.name.padEnd(22)} ${r.path.padEnd(18)} overflow:${r.widths.filter((w) => w.overflow).map((w) => w.width).join(",") || "none"} axe:${[...new Set(r.widths.flatMap((w) => w.axe ?? []))].join(",") || "0"}`);
console.log(failures.length ? `FAIL ${failures.length}/${results.length}` : `PASS ${results.length} screens × ${WIDTHS.length} widths`);
process.exitCode = failures.length ? 1 : 0;
