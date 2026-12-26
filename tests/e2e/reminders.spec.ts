import { execFileSync } from "node:child_process";
import { auditState, reflow } from "../accessibility/check";
import { softwareKey } from "../fixtures/software-key";
import { coachAndTrainee, login, sql, workoutToday, type Account } from "./fixtures";
import { expect, test, type Page } from "./test";

const pathOf = (page: Page) => { const u = new URL(page.url()); return u.pathname + u.search; };
const enter = async (page: Page, a: Account) => {
  await page.getByLabel("אימייל").fill(a.email);
  await page.getByLabel("סיסמה").fill(a.password);
  await page.getByRole("button", { name: "כניסה", exact: true }).click();
};
/** The code that the messages carry (src/server/credentials.mjs). */
const code = (user: string) => execFileSync("node", ["--input-type=module", "-e", `import {signed} from "./src/server/credentials.mjs"; process.stdout.write(signed("reminders","${user}"))`], { encoding: "utf8" });

test("a link from an e-mail opens the exact screen, after one sign-in when it is needed", async ({ page, browser }) => {
  test.setTimeout(120000);
  const { coach, trainee, relationshipId } = await coachAndTrainee();
  sql(`insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months) values('${relationshipId}','basic',or_private.today()-2,or_private.today()+90,3)`);
  const { calendarId } = await workoutToday(coach, relationshipId);
  const links = [`/app/workout/${calendarId}`, "/app/progress?part=measure&tape=1", "/app/progress?part=photos"];
  // Signed out: the link asks who it is, and then goes on.
  await page.goto(links[0]);
  expect(new URL(page.url()).pathname).toBe("/login");
  await enter(page, trainee);
  await page.waitForURL(`**${links[0]}`);
  // Signed in: straight there, also from a sign-in page that was left open.
  for (const link of links) { await page.goto(link); expect(pathOf(page)).toBe(link); }
  await page.goto(`/login?next=${encodeURIComponent(links[1])}`);
  expect(pathOf(page)).toBe(links[1]);
  // Never out of the site, and never into the other area.
  for (const bad of ["https://example.com/", "//example.com", "/\\example.com", "/coach"]) {
    await page.goto(`/login?next=${encodeURIComponent(bad)}`);
    expect(new URL(page.url()).pathname, bad).toBe("/app");
  }
  // The coach is the one signed in in this browser: the trainee signs in beside her.
  const context = await browser.newContext(), side = await context.newPage();
  await login(side, coach);
  await side.goto(links[1]);
  expect(new URL(side.url()).pathname).toBe("/login");
  await enter(side, trainee);
  await side.waitForURL((u) => u.pathname + u.search === links[1]);
  await side.goto("/coach/settings/reminders");
  await expect(side.getByRole("heading", { name: "תזכורות למתאמנים" })).toBeVisible();
  await context.close();
});

/** The browser's part of WebAuthn, answered by a key in software. Browsers offer it for names only, and the tests run on an IP address. */
async function givePhoneKey(page: Page, origin: string) {
  const key = softwareKey(origin);
  await page.context().exposeFunction("phoneKey", (kind: "create" | "get", challenge: string) => { const a = key[kind](challenge); return { id: a.id, response: a.response as Record<string, unknown> }; });
  await page.context().addInitScript(() => {
    const ask = (window as unknown as { phoneKey(kind: string, challenge: string): Promise<{ id: string; response: Record<string, unknown> }> }).phoneKey;
    const from = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)).buffer;
    const answer = (kind: "create" | "get") => async (o: { publicKey: { challenge: ArrayBuffer } }) => {
      const challenge = btoa(String.fromCharCode(...new Uint8Array(o.publicKey.challenge))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      const { id, response: { transports, ...parts } } = await ask(kind, challenge);
      const response: Record<string, unknown> = Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, from(v as string)]));
      if (transports) response.getTransports = () => transports;
      return { id, rawId: from(id), type: "public-key", response, authenticatorAttachment: "platform", getClientExtensionResults: () => ({}) };
    };
    Object.defineProperty(navigator, "credentials", { value: { create: answer("create"), get: answer("get") } });
    PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async () => true;
  });
}

test("a sign-in with the phone's key lands on the exact screen of the link", async ({ page, baseURL }) => {
  const { coach, trainee } = await coachAndTrainee();
  await givePhoneKey(page, new URL(baseURL!).origin);
  const link = "/app/progress?part=photos";
  await login(page, trainee);
  await page.goto("/app/account");
  await page.locator("#quick").getByLabel("סיסמה נוכחית").fill(trainee.password);
  await page.getByRole("button", { name: "הפעלה במכשיר הזה" }).click();
  await expect(page.getByText("הכניסה המהירה הופעלה")).toBeVisible();
  // Signing out leaves the browser knowing that a key exists. The second time the coach is signed in in this browser.
  for (const other of [null, coach]) {
    const known = (await page.context().cookies()).filter((c) => c.name.includes("or_quick"));
    await page.context().clearCookies();
    await page.context().addCookies(known);
    if (other) { await page.goto("/login"); await enter(page, other); await page.waitForURL("**/coach"); }
    await page.goto(link);
    expect(new URL(page.url()).pathname).toBe("/login");
    await page.getByRole("button", { name: "כניסה עם טביעת אצבע או פנים" }).click();
    await page.waitForURL((u) => u.pathname + u.search === link);
    await expect(page.getByRole("heading", { level: 1, name: "התקדמות" })).toBeVisible();
  }
});

test("the address in the request cannot be forged to lead a sign-in elsewhere", async ({ request }) => {
  const r = await request.get("/app/progress?part=measure", { headers: { "x-or-page": "/app/account" }, maxRedirects: 0 });
  expect(new URL(r.headers().location, "http://x").searchParams.get("next") ?? await r.text()).toContain("/app/progress?part=measure");
});

test("the coach chooses the reminders of everyone, and takes a choice back", async ({ page }) => {
  const { coach } = await coachAndTrainee();
  await login(page, coach);
  await page.goto("/coach/settings/reminders");
  const now = () => sql(`select workout_leads::text||' '||workout_changes||' '||followup||' '||measurements from or_private.reminder_settings where coach_id='${coach.id}'`);
  const card = page.getByRole("region", { name: "לפני אימון" }), save = card.getByRole("button", { name: "שמירה" });
  await expect(card.getByRole("checkbox", { name: "יום לפני", exact: true })).toBeChecked();
  await expect(save).toHaveCount(0);
  await card.getByRole("checkbox", { name: "שעתיים לפני" }).click();
  await expect(card.getByRole("listitem")).toHaveText([/^יום לפני.*09:00.*מחר/, /^שעתיים לפני.*16:00.*היום/]);
  expect(now(), "nothing is saved by a press on a time").toBe("");
  await save.click();
  await expect(page.locator(".undo-bar")).toContainText("נשמר");
  expect(now()).toBe("{P1D,PT2H} true true true");
  await page.getByRole("switch", { name: "לשלוח מייל כשהגיע הזמן למדידה" }).click();
  await expect.poll(now).toBe("{P1D,PT2H} true true false");
  await page.locator(".undo-bar").getByRole("button", { name: "ביטול" }).click();
  await expect(page.getByRole("switch", { name: "לשלוח מייל כשהגיע הזמן למדידה" })).toBeChecked();
  await expect.poll(now).toBe("{P1D,PT2H} true true true");
  // None at all is a choice too, and it can be taken back.
  for (const name of ["יום לפני", "שעתיים לפני"]) await card.getByRole("checkbox", { name, exact: true }).click();
  await save.click();
  await expect(card).toContainText("לא מגיעה תזכורת לאימון");
  await expect.poll(now).toBe("{} true true true");
  await page.locator(".undo-bar").getByRole("button", { name: "ביטול" }).click();
  await expect(card.getByRole("checkbox", { name: "שעתיים לפני" })).toBeChecked();
  await expect.poll(now).toBe("{P1D,PT2H} true true true");
  await reflow(page, "reminder settings");
  await auditState(page, "reminder settings");
  await page.goto("/coach/settings");
  await expect(page.getByRole("link", { name: /תזכורות למתאמנים/ })).toContainText("תזכורת לאימון: יום לפני, שעתיים לפני");
});

test("one trainee gets reminders of her own, and goes back to those of everyone", async ({ page, context }) => {
  test.setTimeout(120000);
  const { coach, relationshipId: id } = await coachAndTrainee();
  const own = () => sql(`select coalesce(workout_leads::text,'general') from or_private.trainee_reminders where relationship_id='${id}'`);
  await login(page, coach);
  const stale = await context.newPage();
  const at = `/coach/clients/${id}?tab=tracking#reminders`;
  for (const tab of [page, stale]) await tab.goto(at);
  const card = page.locator("#reminders"), save = card.getByRole("button", { name: "שמירה" }), box = (name: string) => card.getByRole("checkbox", { name, exact: true });
  await expect(card.getByRole("radio", { name: "כמו לכולם (יום לפני)" })).toBeChecked();
  await expect(card.getByRole("checkbox")).toHaveCount(0);
  // Two reminders, one save. The choice starts from what holds now.
  await card.getByRole("radio", { name: "תזכורות אישיות" }).click();
  await expect(box("יום לפני")).toBeChecked();
  await box("שעתיים לפני").click();
  await save.click();
  await expect(page.locator(".undo-bar")).toContainText("נשמר");
  expect(own()).toBe("{P1D,PT2H}");
  // Another screen that was open since before is refused, and keeps what was chosen in it.
  const old = stale.locator("#reminders");
  await old.getByRole("radio", { name: "תזכורות אישיות" }).click();
  await old.getByRole("checkbox", { name: "שעה לפני", exact: true }).click();
  await old.getByRole("button", { name: "שמירה" }).click();
  await expect(old.getByRole("alert")).toContainText("הנתונים השתנו בינתיים");
  await expect(old.getByRole("checkbox", { name: "שעה לפני", exact: true })).toBeChecked();
  await stale.close();
  // Any other time. What is impossible is said at the field, and a typed time is saved also without "הוספה".
  await card.getByRole("button", { name: "זמן אחר" }).click();
  const n = card.getByLabel("כמה זמן לפני");
  await expect(n).toBeFocused();
  await n.fill("5");
  await n.press("Enter");
  await expect(page.locator("[data-gap-note]")).toHaveAttribute("data-gap-note", "מספר בין 15 ל־180");
  await n.fill("45");
  await n.press("Enter");
  await expect(box("45 דקות לפני")).toBeChecked();
  await card.getByRole("button", { name: "זמן אחר" }).click();
  await card.getByLabel("יחידה").selectOption("day");
  await n.fill("3");
  await save.click();
  await expect.poll(own).toBe("{P3D,P1D,PT2H,PT45M}");
  await page.reload();
  for (const name of ["3 ימים לפני", "יום לפני", "שעתיים לפני", "45 דקות לפני"]) await expect(box(name)).toBeChecked();
  await reflow(page, "a trainee's reminders");
  await auditState(page, "a trainee's reminders");
  // Five at the most.
  await box("שעה לפני").click();
  await box("חצי שעה לפני").click();
  await expect(card.getByRole("alert")).toContainText("אפשר עד 5 תזכורות");
  await expect(box("חצי שעה לפני")).not.toBeChecked();
  // Back to everyone's.
  await card.getByRole("radio", { name: "כמו לכולם (יום לפני)" }).click();
  await save.click();
  await expect.poll(own).toBe("general");
  await page.goto(`/coach/clients/${id}`);
  await page.getByText("עוד פעולות").click();
  await page.getByRole("link", { name: "תזכורות לפני אימון" }).click();
  await expect(card.getByRole("radio", { name: "כמו לכולם (יום לפני)" })).toBeChecked();
  await expect(card).toBeInViewport();
});

test("a trainee stops the reminders in the account, and from the link in the message without signing in", async ({ page, browser, request }) => {
  const { trainee } = await coachAndTrainee();
  const on = () => sql(`select coalesce((select reminders::text from or_private.reminder_choices where trainee_id='${trainee.id}'),'none')`);
  await login(page, trainee);
  await page.goto("/app/account");
  const choice = page.getByRole("switch", { name: "לקבל תזכורות במייל" });
  await expect(choice).toBeChecked();
  await choice.click();
  await expect(page.locator("#mail").getByRole("status")).toContainText("לא יגיעו תזכורות");
  expect(on()).toBe("false");
  await page.reload();
  await expect(choice).not.toBeChecked();
  await choice.click();
  await expect.poll(on).toBe("true");
  await reflow(page, "account with reminders");

  const link = `/reminders#code=${encodeURIComponent(code(trainee.id))}`;
  const context = await browser.newContext(), out = await context.newPage();
  await out.goto(link);
  await expect(out.getByRole("button", { name: "להפסקת התזכורות" })).toBeEnabled();
  expect(on(), "opening the link changes nothing").toBe("true");
  await auditState(out, "reminders link");
  await reflow(out, "reminders link");
  await out.getByRole("button", { name: "להפסקת התזכורות" }).click();
  await expect(out.getByText("התזכורות הופסקו.")).toBeVisible();
  expect(on()).toBe("false");
  await out.getByRole("button", { name: "לקבל שוב תזכורות" }).click();
  await expect(out.getByText("התזכורות יגיעו שוב.")).toBeVisible();
  expect(on()).toBe("true");
  expect(await context.cookies(), "the link signs nobody in").toEqual([]);
  await out.goto("/reminders#code=wrong");
  await out.reload();
  await out.getByRole("button", { name: "להפסקת התזכורות" }).click();
  await expect(out.locator("main").getByRole("alert")).toContainText("הקישור לא שלם");
  await context.close();

  // The mail program's own button: one POST with the code in the address, which can only turn off.
  const post = (c: string, data?: object) => request.post(`/api/v1/mail/reminders${c}`, data ? { data } : { form: { "List-Unsubscribe": "One-Click" } });
  expect((await post(`?code=${encodeURIComponent(code(trainee.id))}`)).status()).toBe(200);
  expect(on()).toBe("false");
  expect((await post("?code=wrong")).status()).toBe(400);
  expect((await post("", { code: code(trainee.id), on: true })).status(), "another site cannot turn them on").toBe(403);
  expect((await request.get(`/api/v1/mail/reminders?code=${encodeURIComponent(code(trainee.id))}`)).status()).toBe(405);
});
