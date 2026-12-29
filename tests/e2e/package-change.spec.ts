import { expect, test } from "./test";
import { createHmac, randomUUID } from "node:crypto";
import { coachAndTrainee, login, sql } from "./fixtures";
import { unfold } from "./coach-ui";

// Journey G: owner opens a membership, the trainee asks to move up, the owner approves the plan change (step-up session required).
test("trainee asks for a package change and the owner approves it", async ({ page, browser, baseURL }) => {
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  sql(`select or_private.grant_owner('${coach.id}')`);
  // Step-up (TOTP) session for the synthetic owner: same signed cookie format the app issues.
  const session = randomUUID(), expires = Date.now() + 3600000;
  sql(`insert into auth.sessions(id,user_id,aal,not_after,factor_at) values('${session}','${coach.id}','aal2','${new Date(expires).toISOString()}',now())`);
  const payload = `${session}.${expires}`;
  const token = `${payload}.${createHmac("sha256", process.env.SESSION_SECRET!).update(payload).digest("hex")}`;
  const owner = { token };

  const ownerCtx = await browser.newContext({ baseURL });
  await ownerCtx.addCookies([{ name: "or_session", value: owner.token, url: baseURL! }]);
  const op = await ownerCtx.newPage();
  await op.goto(`/coach/clients/${relationshipId}?tab=membership`);
  await op.getByLabel("מסלול", { exact: true }).selectOption({ label: "ליווי Basic · 3 חודשים" }); // deterministic: an upgrade must exist above it
  await op.getByRole("button", { name: "פתיחת מסגרת" }).click();
  await op.getByRole("button", { name: "אישור ופתיחת המסגרת" }).click();
  await expect(op.getByText("המסגרת נפתחה.")).toBeVisible();
  const planOf = () => sql(`select plan_version_id from public.memberships where relationship_id='${relationshipId}' and status='active'`);
  const first = planOf();

  // The form gives way to the package it opened; the confirmation has to stay.
  await expect(op.getByRole("button", { name: /פתיחת.*מסגרת/ })).toHaveCount(0);
  await expect(op.getByText("המסגרת נפתחה.")).toBeVisible();

  await login(page, trainee);
  await page.goto("/app/account");
  // The upgrade buttons are built from the published landing plans; when the live landing content has no other tier, the same request goes through the chat.
  const upgrade = page.getByRole("button", { name: /^בקשת מעבר ל/ }).first();
  if (await upgrade.count()) await upgrade.click();
  else {
    test.info().annotations.push({ type: "note", description: "no other tier in the live landing content; request sent via chat" });
    await page.goto("/app/messages");
    await page.getByLabel(/הודעה ל/).fill("היי אור, אשמח לעבור למסלול Premium. אפשר לדבר על זה?");
    await page.getByRole("button", { name: "שליחה" }).click();
  }
  await expect.poll(() => sql(`select count(*) from public.chat_messages where relationship_id='${relationshipId}' and sender_id='${trainee.id}'`)).not.toBe("0");

  await op.goto(`/coach/clients/${relationshipId}?tab=membership`);
  await unfold(op, "מעבר למסלול אחר");
  await op.getByLabel("מעבר למסלול חדש").selectOption({ index: 1 });
  await op.getByRole("checkbox", { name: /בדקתי את הבקשה/ }).check();
  await op.getByRole("button", { name: "אישור מעבר" }).click();
  await expect(op.getByText("המסלול עודכן.")).toBeVisible();
  expect(planOf()).not.toBe(first);

  // Ending a package that ran out: its controls disappear with it, and the confirmation stays.
  sql(`set session_replication_role=replica; update public.memberships set starts_on=or_private.today()-100,ends_on=or_private.today()-1,cancellation_requested_on=or_private.today()-20 where relationship_id='${relationshipId}' and status='active'`);
  await op.reload();
  await op.getByLabel("סיבת סיום מסגרת").fill("סיום תקופה");
  const end = op.getByRole("button", { name: "סיום / ביטול מסגרת" });
  await end.click();
  await expect(end).toHaveCount(0);
  await expect(op.getByText("המסגרת בוטלה.")).toBeVisible();
  await ownerCtx.close();
});
