import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { sql } from "./fixtures";

// Journey A: a visitor leaves a lead on the public landing page; the owner sees it and manages it. Requires LEADS_ENABLED=on and the seeded synthetic owner.
test("a lead from the landing page reaches the owner, who marks it contacted and closes it", async ({ page }) => {
  const creds = JSON.parse(readFileSync(".review-credentials.local.json", "utf8")).accounts as Record<string, { email: string; password: string }>;
  const owner = creds.owner ?? Object.values(creds).find((a) => a.email.startsWith("or@"))!;
  sql("delete from public.landing_leads"); // synthetic DB: the lead rate limit (5 per source per hour) is a feature; clear earlier test leads so reruns do not trip it
  const name = `Lead ${randomUUID().slice(0, 6)}`;
  await page.goto("/#contact");
  await page.getByLabel("שם", { exact: true }).fill(name);
  await page.getByLabel("מספר טלפון").fill("0501234567");
  await page.getByRole("button", { name: "שליחת פנייה" }).click();
  await expect.poll(() => sql(`select count(*) from public.landing_leads where name='${name}'`)).toBe("1");

  await page.goto("/login");
  await page.getByLabel("אימייל").fill(owner.email);
  await page.getByLabel("סיסמה").fill(owner.password);
  await page.getByRole("button", { name: "כניסה" }).click();
  await page.waitForURL(/\/coach/);
  await page.goto("/coach/settings");
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toBeVisible();
  await expect(row).toContainText("חדשה");
  await row.getByRole("button", { name: "סימון שחזרתי" }).click();
  await expect.poll(() => sql(`select status from public.landing_leads where name='${name}'`)).toBe("contacted");
  await expect(row.getByRole("button", { name: "סגירה" })).toBeDisabled();
  await row.getByLabel("סיבת סגירה").selectOption("no_response");
  await row.getByRole("button", { name: "סגירה" }).click();
  await expect.poll(() => sql(`select status from public.landing_leads where name='${name}'`)).toBe("closed");
  await expect(row).toContainText("אין מענה");
});
