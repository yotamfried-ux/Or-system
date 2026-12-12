import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { sql } from "./fixtures";

// Journey I (TOTP): the owner's step-up factor. The app must be started with OWNER_TOTP_USER_ID and OWNER_TOTP_SECRET (synthetic values); the test skips otherwise.
const secret = process.env.OWNER_TOTP_SECRET;
function code(seed: string, now = Date.now()) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...seed].map((c) => alphabet.indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(now / 30000)));
  const d = createHmac("sha1", key).update(counter).digest();
  return String((d.readUInt32BE(d[19] & 15) & 0x7fffffff) % 1000000).padStart(6, "0");
}

test("owner step-up: a wrong code is refused, the right code is accepted and recorded on the session", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "a TOTP step is single-use per 30 s window (replay protection), so it runs once");
  test.skip(!secret || !process.env.OWNER_TOTP_USER_ID, "server not started with a synthetic owner TOTP secret");
  const creds = JSON.parse(readFileSync(".review-credentials.local.json", "utf8")).accounts as Record<string, { email: string; password: string }>;
  const owner = Object.values(creds).find((a) => a.email.startsWith("or@"))!;
  await page.goto("/login");
  await page.getByLabel("אימייל").fill(owner.email);
  await page.getByLabel("סיסמה").fill(owner.password);
  await page.getByRole("button", { name: "כניסה" }).click();
  await page.waitForURL(/\/coach/);
  await page.goto("/coach/settings");
  const wrong = code(secret!) === "000000" ? "111111" : "000000";
  await page.getByLabel(/קוד בן שש ספרות/).fill(wrong);
  await page.getByRole("button", { name: "אימות הקוד" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "לא הצלחנו לאמת" })).toBeVisible();
  await page.getByLabel(/קוד בן שש ספרות/).fill(code(secret!));
  await page.getByRole("button", { name: "אימות הקוד" }).click();
  await expect(page.getByText("האימות בתוקף עד 15 דקות")).toBeVisible();
  expect(sql(`select count(*) from auth.sessions where user_id='${process.env.OWNER_TOTP_USER_ID}' and aal='aal2' and revoked_at is null`)).not.toBe("0");
});
