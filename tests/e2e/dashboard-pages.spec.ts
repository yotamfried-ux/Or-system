import {randomUUID} from "node:crypto";
import type {Page} from "@playwright/test";
import {test,expect} from "./test";
import {coachAndTrainee,extraRoster,login,sql,workoutToday} from "./fixtures";

/** What the list under "דורש טיפול" says it holds: its rows, and the number in each line of what is worth completing. */
const listed=async(page:Page)=>await page.locator("#queue .queue > li").count()
  +(await page.locator("#queue .ct-also li").allTextContents()).reduce((n,x)=>n+Number(/^(?:ועוד )?(\d+) /.exec(x)?.[1]??1),0);

test("the number, its line and the list say the same when only something to complete is left",async({page})=>{
  const {coach,trainee}=await coachAndTrainee();
  await login(page,coach);
  await page.goto("/coach");
  const tile=page.getByRole("navigation",{name:"תמונת מצב"}).getByRole("link",{name:/דורש טיפול/}),list=page.locator("#queue");
  await tile.click();
  await expect(list.locator(".queue > li")).toHaveCount(0);
  await expect(list.locator(".ct-also li")).toHaveCount(1);
  await expect(list.locator(".ct-also li")).toContainText(trainee.name);
  await expect(tile.locator("b")).toHaveText("1");
  await expect(tile.locator(".dash__n")).toHaveText((await list.locator(".ct-also li").innerText()).trim());
  await expect(list).not.toContainText("אין כרגע משהו שמחכה לך");
  // And when nothing at all is left, all three say so.
  sql(`update coach_trainees set active=false,closed_at=now() where coach_id='${coach.id}'`);
  await page.reload();
  await expect(tile.locator("b")).toHaveText("0");
  await expect(tile.locator(".dash__n")).toHaveText("הכול טופל");
  await expect(list).toContainText("אין כרגע משהו שמחכה לך");
  await expect(list.locator(".ct-also")).toHaveCount(0);
});

test("old urgent reports outrank 260 newer notifications, independent expiring memberships and paged agenda",async({page})=>{
  test.setTimeout(180000);
  const {coach,relationshipId:id}=await coachAndTrainee();
  const {assignmentId}=await workoutToday(coach,id);
  const [ending,...others]=extraRoster(coach,27);
  const schedule=randomUUID(),pain=randomUUID();
  sql(`insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months,status)
    values ('${ending.rel}','basic',or_private.today()-85,or_private.today()+5,3,'active');
    insert into calendar_workouts(id,relationship_id,assignment_id,workout_key,scheduled_at,time_zone)
    select gen_random_uuid(),'${id}','${assignmentId}','A',now(),'Asia/Jerusalem' from generate_series(1,26);
    insert into pain_reports(id,relationship_id,operation_id,notes) values('${pain}','${id}',gen_random_uuid(),'old alert');
    insert into checkin_schedules(id,coach_id,relationship_id,cadence,anchor_date,local_time,timezone)
    values('${schedule}','${coach.id}','${id}','monthly',or_private.today()-730,'09:00','Asia/Jerusalem');
    insert into checkins(relationship_id,schedule_id,scheduled_at,scheduled_date,timezone,period_start,status,submitted_at,pain,pain_notes)
    select '${id}','${schedule}',now()-n*interval '1 day',or_private.today()-n,'Asia/Jerusalem',or_private.today()-n-1,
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
  const alerts=page.locator("#queue .queue > li"),tiles=page.getByRole("navigation",{name:"תמונת מצב"});
  await expect(alerts).toHaveCount(25);
  await expect(alerts.nth(1)).toContainText("old alert");
  // Whoever ends soon has a list of her own, on the first page of the others.
  await tiles.getByRole("link",{name:/חבילות שנגמרות/}).click();
  await expect(page.locator("#ending .queue > li")).toHaveCount(1);
  await expect(page.locator("#ending .queue > li")).toContainText(ending.name);
  await tiles.getByRole("link",{name:/מתאמנים היום/}).click();
  await expect(page.locator("#queue")).toBeHidden();
  await expect(tiles.getByRole("link",{name:/מתאמנים היום/}).locator("b"),"people, and not workouts").toHaveText("1");
  await expect(page.locator(".ct-agenda > li")).toHaveCount(25);
  await page.getByRole("navigation",{name:"עמודי אימונים"}).getByText("הבא").click();
  await expect(page.locator(".ct-agenda > li")).toHaveCount(2);
  await tiles.getByRole("link",{name:/דורש טיפול/}).click();
  await page.getByRole("navigation",{name:"עמודי התראות"}).getByText("הבא").click();
  await expect(alerts).toHaveCount(3);
  await alerts.first().getByRole("button",{name:"טופל (10)"}).click();
  await expect(alerts).toHaveCount(2);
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
         values ('${member}','${other.rel}','basic',or_private.today()-85,or_private.today()+5,3,'active');
       insert into notifications(recipient_id,relationship_id,kind,dedupe_key,urgency)
       values ('${coach.id}','${relationshipId}','pain_reported','pain-report:${first}','urgent'),
              ('${coach.id}','${relationshipId}','pain_reported','pain-report:${second}','urgent'),
              ('${coach.id}','${other.rel}','checkin_low_score','checkin-low-score:'||gen_random_uuid(),'attention'),
              ('${coach.id}','${other.rel}','membership_renewal_due','membership-due:${member}:'||(or_private.today()+5),'normal'),
              ('${coach.id}','${other.rel}','inactivity','inactivity:'||gen_random_uuid(),'attention');`);
  await login(page,coach);
  await page.goto("/coach");
  const tiles=page.getByRole("navigation",{name:"תמונת מצב"});
  const urgent=page.getByRole("link",{name:"רק דחופים · 2"});
  const items=page.locator("#queue .queue > li"),tile=(name:RegExp)=>tiles.getByRole("link",{name});
  expect.soft(await items.count(),"two pain reports, score, inactivity").toBe(4);
  await expect(tile(/דורש טיפול/).locator("b"),"the four, and what is worth completing under them").toHaveText(String(await listed(page)));
  expect.soft(await items.filter({hasText:"ללא פעילות"}).count()).toBe(1);
  await expect(items.first(),"pain comes first").toContainText("urgent-");
  await urgent.click();
  await page.waitForURL(url=>url.pathname!=="/coach" || !!url.search);
  await expect(items,"KPI count must equal its filtered queue").toHaveCount(2);
  await expect(items.filter({hasText:"urgent-"})).toHaveCount(2);
  await page.getByRole("link",{name:"לכל ההתראות"}).click();
  await expect(items).toHaveCount(4);
  await tile(/חבילות שנגמרות/).click();
  await expect(page.locator("#ending .queue > li"),"the reminder and the date are one row").toHaveCount(1);
  await expect(page.locator("#ending .queue > li")).toContainText("חידוש");
  await expect(tile(/חבילות שנגמרות/).locator("b")).toHaveText("1");
  await tile(/הודעות חדשות/).click();
  await expect(page.locator("#messages")).toContainText("אין הודעות שלא נקראו");
  await tile(/מתאמנים היום/).click();
  await expect(page).toHaveURL(/show=today/);
  await expect(tile(/מתאמנים היום/)).toHaveAttribute("aria-current","true");
  await expect(page.locator("#agenda li")).toHaveCount(1);
  await expect(tile(/מתאמנים היום/).locator("b")).toHaveText("1");
  // The home page and the calendar call the same workout by the same name.
  await expect(page.locator("#agenda li")).toContainText(sql(`select case when kind='self' then 'אונליין' else 'פרונטלי' end from calendar_workouts where relationship_id in ('${relationshipId}','${other.rel}') and or_private.today()=timezone('Asia/Jerusalem',scheduled_at)::date`));
  // The address opens the same list again, and a phone or a computer shows the week with it.
  await page.reload();
  await expect(page.locator("#agenda")).toBeVisible();
  await expect(page.locator("#queue")).toBeHidden();
  await expect(page.locator(".wm tbody tr")).toHaveCount(2);
  // Nobody has used the invitation that was sent, so it is counted here, on the menu and in the list.
  await page.goto("/coach/clients");
  await expect(page.locator(".cl-card")).toHaveCount(2);
});

test("an invitation that was not used yet is counted on the home page, on the menu and in the list",async({page})=>{
  const {coach}=await coachAndTrainee();
  await login(page,coach);
  await page.goto("/coach");
  const row=page.getByRole("link",{name:/הזמנות ממתינות/});
  await expect(row).toContainText("0");
  sql(`insert into or_private.invitations(coach_id,email_digest,token_digest,expires_at) values('${coach.id}',extensions.digest('${randomUUID()}','sha256'),extensions.digest('${randomUUID()}','sha256'),now()+interval '7 days')`);
  await page.reload();
  await expect(row).toContainText("1");
  await expect(page.locator("nav:visible").filter({has:page.getByRole("link",{name:"תוכניות"})}).first().getByText("הזמנה אחת ממתינה")).toBeAttached();
  await row.click();
  await expect(page).toHaveURL(/f=invited/);
  await expect(page.getByRole("region",{name:/הזמנות ממתינות/}).getByRole("listitem")).toHaveCount(1);
  await page.getByRole("link",{name:/הזמנות ממתינות.*הסרה/}).click();
  await expect(page.locator(".cl-card")).toHaveCount(1);
});
