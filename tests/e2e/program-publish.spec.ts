import { expect, test } from "./test";
import { coachAndTrainee, login, sql } from "./fixtures";
import { addExercise, askPublish, publish, unfold } from "./coach-ui";

// Journeys C and H: coach builds, publishes and assigns a program, then reduces it with an approved Deload version.
test("coach publishes a program, assigns it, then publishes an approved Deload version", async ({ page }) => {
  const { coach, trainee } = await coachAndTrainee();
  sql(`insert into public.exercises(id,coach_id,name,category) values(gen_random_uuid(),'${coach.id}','סקוואט בדיקה','רגליים')`);
  await login(page, coach);
  const title = `תוכנית בדיקה ${Date.now() % 100000}`;
  await page.goto("/coach/programs/new");
  await page.getByLabel("שם התוכנית").fill(title);
  await addExercise(page);
  await page.locator(".pb-ex__h button").click();
  await page.getByRole("button", { name: "עוד סט" }).click();
  await publish(page, 1, { label: `לשייך ל${trainee.name}` });
  await page.waitForURL(/\/coach\/programs\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("status")).toContainText("גרסה 1 פורסמה"); // still there after the move to the program's own address
  await expect.poll(() => sql(`select count(*) from public.program_versions v join public.programs p on p.id=v.program_id where p.name='${title}'`)).toBe("1");
  expect(sql(`select count(*) from public.program_assignments a join public.programs p on p.id=a.program_id where p.name='${title}'`)).not.toBe("0");

  await page.goto(`/coach/programs/${sql(`select id from public.programs where name='${title}'`)}`);
  await unfold(page, "Deload");
  await page.getByRole("button", { name: "יצירת טיוטת Deload" }).click();
  const approval = page.getByLabel("בדקתי את הטיוטה ואני מאשרת פרסום Deload");
  await askPublish(page); // cannot publish a Deload without explicit approval: the press leads to it
  await expect(approval).toBeFocused();
  expect(sql(`select count(*) from public.program_versions v join public.programs p on p.id=v.program_id where p.name='${title}'`)).toBe("1");
  await approval.check();
  await publish(page, 2);
  await expect.poll(() => sql(`select count(*) from public.program_versions v join public.programs p on p.id=v.program_id where p.name='${title}'`)).toBe("2");
});
