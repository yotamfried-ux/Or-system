import {test,expect} from "./test";
import {coachAndTrainee,login,rpc,sql} from "./fixtures";
import {Client} from "pg";
import {db} from "../../scripts/verify/fixture.mjs";
import {categories} from "../../src/lib/programs/training";
import { publish as publishAs } from "./coach-ui";

test("ten proposals remain unpublished, require a saved review and publish the exact reviewed version",async({page})=>{
  test.setTimeout(180000);
  const {coach,relationshipId}=await coachAndTrainee();
  sql(`insert into public.exercises(id,coach_id,name,category,equipment)
    select gen_random_uuid(),'${coach.id}',x,x,array['משקל גוף'] from unnest(array['רגליים','חזה','גב','בטן']) x`);
  await login(page,coach);
  const save=page.getByRole("button",{name:"שמירת טיוטה לבדיקה"});
  const approve=page.getByLabel(/בדקתי את התרגילים/);
  const publish=page.getByRole("button",{name:"פרסום",exact:true});
  expect(categories).toHaveLength(10);
  for(const kind of categories) {
    await page.goto("/coach/programs/new?"+new URLSearchParams({kind,who:"אישה"}));
    await expect(page.locator(".pb-ex").first()).toBeVisible();
    await expect(approve).toBeDisabled();
    await publish.click(); // nothing is published before the draft is saved and approved
    await expect(save).toBeFocused();
    await save.click();
    await expect(approve).toBeEnabled();
    await expect(page).toHaveURL(/draft=/);
  }
  expect(sql(`select count(*) from or_private.training_drafts where coach='${coach.id}' and approved_at is null`)).toBe("10");
  expect(sql(`select count(*) from public.programs where coach_id='${coach.id}'`)).toBe("0");
  await page.goto("/coach/programs");
  await page.getByRole("link",{name:/^נשים · אישה · גרסה 1/}).click();
  await expect(approve).toBeEnabled();
  const id=new URL(page.url()).searchParams.get("draft")!;
  const draft=()=>JSON.parse(sql(`select workouts from or_private.training_drafts where id='${id}'`));
  await expect(rpc(coach.client,"publish_program_v1",{p_id:id,p_name:"טיוטה",p_expected_version:0,p_workouts:draft()})).rejects.toThrow(/template_review_required/);
  const c=new Client({connectionString:db});
  await c.connect();
  try {
    const session=await c.query("select id from auth.sessions where user_id=$1 and not_after>now() order by not_after desc limit 1",[coach.id]);
    await c.query("set role authenticated");
    await c.query("select set_config('request.jwt.claims',$1,false),set_config('request.jwt.claim.sub',$2,false)",[
      JSON.stringify({role:"authenticated",sub:coach.id,session_id:session.rows[0].id,aal:"aal1"}),coach.id]);
    await expect(c.query("select or_private.publish_training_draft($1,1,false)",[id])).rejects.toThrow(/template_review_required/);
    await expect(c.query("select or_private.publish_training_draft($1,2,true)",[id])).rejects.toThrow(/stale_revision/);
  } finally {await c.end();}
  await approve.check();
  await page.getByLabel("שם התוכנית").fill("הצעה מעודכנת");
  await expect(approve).not.toBeChecked();
  await publish.click();
  await expect(save).toBeFocused();
  await save.click();
  await expect(approve).toBeEnabled();
  await expect(page.getByText(/טיוטה מוצעת · גרסה 2/)).toBeVisible();
  const exercise=draft()[0].groups[0].exercises[0].exercise_id;
  sql(`update public.exercises set name='תרגיל מעודכן' where id='${exercise}'`);
  await approve.check();
  await publishAs(page,1);
  await expect(page.locator("#pb-status").getByRole("alert")).toContainText("פרטי התרגילים השתנו");
  expect(sql(`select count(*) from public.programs where id='${id}'`)).toBe("0");
  await save.click();
  await expect(page.locator(".pb-ex__name").first()).toHaveText("תרגיל מעודכן");
  await approve.check();
  await publishAs(page,1,relationshipId);
  await expect(page).toHaveURL(new RegExp("/coach/programs/"+id+"$"));
  expect(sql(`select count(*) from or_private.training_drafts d join public.program_versions v on v.program_id=d.id
    join public.template_tags t using(program_id) join public.program_assignments a using(program_id)
    where d.id='${id}' and d.approved_by='${coach.id}' and d.revision=3 and d.workouts=v.workouts
    and t.category='נשים' and a.relationship_id='${relationshipId}' and a.program_version=v.version and v.version=1`)).toBe("1");
});
