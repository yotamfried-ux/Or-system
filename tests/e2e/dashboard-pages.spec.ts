import {randomUUID} from "node:crypto";
import {test,expect} from "./test";
import {coachAndTrainee,extraRoster,login,sql,workoutToday} from "./fixtures";

test("old urgent reports outrank 260 newer notifications, independent expiring memberships and paged agenda",async({page})=>{
  test.setTimeout(180000);
  const {coach,relationshipId:id}=await coachAndTrainee();
  const {assignmentId}=await workoutToday(coach,id);
  const [ending,...others]=extraRoster(coach,27);
  const schedule=randomUUID(),pain=randomUUID();
  sql(`insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months,status)
    values ('${ending.rel}','basic',current_date-85,current_date+5,3,'active');
    insert into calendar_workouts(id,relationship_id,assignment_id,workout_key,scheduled_at,time_zone)
    select gen_random_uuid(),'${id}','${assignmentId}','A',now(),'Asia/Jerusalem' from generate_series(1,26);
    insert into pain_reports(id,relationship_id,operation_id,notes) values('${pain}','${id}',gen_random_uuid(),'old alert');
    insert into checkin_schedules(id,coach_id,relationship_id,cadence,anchor_date,local_time,timezone)
    values('${schedule}','${coach.id}','${id}','monthly',current_date-730,'09:00','Asia/Jerusalem');
    insert into checkins(relationship_id,schedule_id,scheduled_at,scheduled_date,timezone,period_start,status,submitted_at,pain,pain_notes)
    select '${id}','${schedule}',now()-n*interval '1 day',current_date-n,'Asia/Jerusalem',current_date-n-1,
           'submitted',now()-n*interval '1 day',n=22,case when n=22 then 'old questionnaire' end
    from generate_series(1,22) n;
    insert into notifications(recipient_id,relationship_id,kind,dedupe_key,urgency,created_at)
    values ('${coach.id}','${id}','pain_reported','pain-report:${pain}','urgent',now()-interval '90 days');
    insert into notifications(recipient_id,relationship_id,kind,dedupe_key,urgency,created_at)
    select '${coach.id}','${id}','checkin_pain','checkin-pain:'||id,'urgent',now()-interval '22 days'
    from checkins where relationship_id='${id}' and pain;
    insert into notifications(recipient_id,relationship_id,kind,dedupe_key,urgency)
    select '${coach.id}',id,'checkin_overdue','late:'||id||':'||n,'attention' from coach_trainees
    cross join generate_series(1,10) n where coach_id='${coach.id}' and id not in ('${id}','${ending.rel}');`);
  expect(others.length).toBe(26);
  await login(page,coach);
  await page.goto("/coach");
  const alerts=page.locator(".queue > li");
  await expect(alerts).toHaveCount(25);
  await expect(alerts.nth(1)).toContainText("old alert");
  await expect(alerts.nth(2)).toContainText(ending.name);
  await expect(page.locator(".ct-agenda > li")).toHaveCount(25);
  await page.getByRole("navigation",{name:"עמודי אימונים"}).getByText("הבא").click();
  await expect(page.locator(".ct-agenda > li")).toHaveCount(2);
  await page.getByRole("navigation",{name:"עמודי התראות"}).getByText("הבא").click();
  await expect(alerts).toHaveCount(4);
  await expect(page.locator(".ct-agenda > li")).toHaveCount(2);
  await alerts.first().getByRole("button",{name:"טופל (10)"}).click();
  await expect(alerts).toHaveCount(3);
  expect(sql(`select count(*) from notifications where recipient_id='${coach.id}' and kind='checkin_overdue' and read_at is not null`)).toBe("10");
  await page.goto("/coach");
  await alerts.first().getByRole("link",{name:"לשאלון",exact:true}).click();
  const open=page.locator("details.cp-ck[open]");
  await expect(open).toContainText("old questionnaire");
  await open.getByRole("button",{name:"סימון כנקרא"}).click();
  await expect(open.getByRole("button",{name:"סימון כנקרא"})).toHaveCount(0);
});

test("each dashboard KPI opens the records counted and ordinary alerts stay distinct",async({page})=>{
  test.setTimeout(150000);
  const {coach,relationshipId}=await coachAndTrainee();
  const [other]=extraRoster(coach,1);
  await workoutToday(coach,relationshipId);
  const [first,second,member]=[randomUUID(),randomUUID(),randomUUID()];
  sql(`insert into pain_reports(id,relationship_id,operation_id,notes)
       values ('${first}','${relationshipId}',gen_random_uuid(),'urgent-one'),
              ('${second}','${relationshipId}',gen_random_uuid(),'urgent-two');
       insert into memberships(id,relationship_id,tier,starts_on,ends_on,initial_months,status)
         values ('${member}','${other.rel}','basic',current_date-85,current_date+5,3,'active');
       insert into notifications(recipient_id,relationship_id,kind,dedupe_key,urgency)
       values ('${coach.id}','${relationshipId}','pain_reported','pain-report:${first}','urgent'),
              ('${coach.id}','${relationshipId}','pain_reported','pain-report:${second}','urgent'),
              ('${coach.id}','${other.rel}','checkin_low_score','checkin-low-score:'||gen_random_uuid(),'attention'),
              ('${coach.id}','${other.rel}','membership_renewal_due','membership-due:${member}:'||(current_date+5),'normal'),
              ('${coach.id}','${other.rel}','inactivity','inactivity:'||gen_random_uuid(),'attention');`);
  await login(page,coach);
  await page.goto("/coach");
  const tiles=page.getByRole("navigation",{name:"תמונת מצב"});
  const urgent=page.getByRole("link",{name:"רק דחופים · 2"});
  const items=page.locator(".queue > li");
  expect.soft(await items.count(),"two pain reports, score, one renewal, inactivity").toBe(5);
  expect.soft(await items.filter({hasText:"ללא פעילות"}).count()).toBe(1);
  expect.soft(await items.filter({hasText:"חידוש"}).count()).toBe(1);
  await expect(items.first(),"pain comes first").toContainText("urgent-");
  await urgent.click();
  await page.waitForURL(url=>url.pathname!=="/coach" || !!url.search);
  await expect(items,"KPI count must equal its filtered queue").toHaveCount(2);
  await expect(items.filter({hasText:"urgent-"})).toHaveCount(2);
  await page.getByRole("link",{name:"לכל ההתראות"}).click();
  await expect(items).toHaveCount(5);
  await tiles.getByRole("link",{name:/אימונים היום/}).click();
  await expect(page).toHaveURL(/#agenda$/);
  await expect(page.locator("#agenda li")).toHaveCount(1);
  // The home page and the calendar call the same workout by the same name.
  await expect(page.locator("#agenda li")).toContainText(sql(`select case when kind='self' then 'אימון עצמאי' else 'עם אור' end from calendar_workouts where relationship_id in ('${relationshipId}','${other.rel}') and or_private.today()=timezone('Asia/Jerusalem',scheduled_at)::date`));
  await tiles.getByRole("link",{name:/אימונים השבוע/}).click();
  await expect(page).toHaveURL(/#week$/);
  await expect(page.locator(".wm tbody tr")).toHaveCount(2);
  await tiles.locator('a[href$="f=all"]').click();
  await expect(page).toHaveURL(/clients\?f=all/);
  await expect(page.locator("tbody tr")).toHaveCount(2);
});
