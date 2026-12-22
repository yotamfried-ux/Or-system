-- An atomic batch. Only tables in a dedicated disposable database are used.
-- Synthetic dates are anchored to the run manifest, including inactive history.
create temp table cohorts on commit drop as
select t.*, c.coach, c.anchor, c.days,
  c.anchor - (case when t.status='active' then 0 else 30 end) as last_day
from jsonb_to_recordset(current_setting('test.cohort')::jsonb) as t(
  "index" int, "userId" uuid, "relationshipId" uuid, "membershipId" uuid, name text, email text,
  tier text, status text, "wCount" int, "mCount" int, "msgCount" int, "mediaCount" int,
  "payCount" int, "payAmountMinor" int) cross join scale_test.run c;
insert into auth.users(id,email,password_hash,email_confirmed_at)
  select "userId",email,current_setting('test.hash'),last_day-days from cohorts;
update public.profiles p set display_name=t.name from cohorts t where p.id=t."userId";
insert into public.coach_trainees(id,coach_id,trainee_id,active,created_at)
  select "relationshipId",coach,"userId",true,last_day-days from cohorts;
insert into public.memberships(id,relationship_id,tier,starts_on,ends_on,initial_months,status,plan_version_id,price_minor,currency)
  select "membershipId","relationshipId",tier,last_day-150,last_day+case when status='active' then 30 else 0 end,
    6,status,md5('version'||tier)::uuid,"payAmountMinor",'ILS' from cohorts;
insert into public.membership_events(relationship_id,membership_id,kind,occurred_at)
  select "relationshipId","membershipId",'started',last_day-150 from cohorts;
insert into public.consents(relationship_id,content_version_id,signed_name,signed_at)
  select "relationshipId",md5('terms'||tier)::uuid,name,last_day-days from cohorts;
insert into public.program_assignments(id,relationship_id,program_id,program_version,assigned_at)
  select md5('assignment'||"relationshipId")::uuid,"relationshipId",md5('program'||coach)::uuid,1,last_day-days from cohorts;
create temp table workouts on commit drop as
  select "relationshipId" rel,md5('assignment'||"relationshipId")::uuid assignment,
    md5('cw'||"relationshipId"||':'||n)::uuid calendar,md5('session'||"relationshipId"||':'||n)::uuid session,
    (last_day-ceil((n-1)*days::numeric/"wCount")::int + time '09:00') at time zone 'Asia/Jerusalem' as started,
    case when n%9=0 then 'partial' else 'completed' end state,n
  from cohorts cross join lateral generate_series(1,"wCount") n;
insert into public.calendar_workouts(id,relationship_id,assignment_id,workout_key,scheduled_at,time_zone,state,revision)
  select calendar,rel,assignment,'A',started,'Asia/Jerusalem',state,1 from workouts;
insert into public.workout_sessions(id,relationship_id,calendar_workout_id,state,revision,started_at,finished_at)
  select session,rel,calendar,state,1,started,started+interval '35 minutes' from workouts;
insert into public.workout_items(id,session_id,group_order,exercise_order,group_type,kind,prescribed_exercise_id,
  prescribed_display_name,prescribed_instructions,exercise_id,display_name,instructions)
  select md5(session::text||k)::uuid,session,k,1,'regular','prescribed',e.id,e.name,e.instructions,e.id,e.name,e.instructions
  from workouts cross join generate_series(1,4) k join public.exercises e on e.id=md5('exercise'||k)::uuid;
insert into public.workout_sets(session_id,item_id,ordinal,prescribed_reps,rest_seconds,weight_kg,weight_entered,reps,completed,updated_at)
  select session,md5(session::text||k)::uuid,i,10,90,case when done then 15+k*2+n%10 end,done,
    case when done then 8+i end,done,started+make_interval(mins=>k*6+i)
  from workouts cross join generate_series(1,4) k cross join generate_series(1,3) i
  cross join lateral (select state='completed' or k<4 as done) x;
insert into public.progress_metrics(relationship_id,measured_on,weight_kg,steps)
  select "relationshipId",last_day-(n-1)*days/"mCount",60+("index"%30)+n*0.01,3500+(n*71)%8000
  from cohorts cross join lateral generate_series(1,"mCount") n;
insert into public.protein_entries(relationship_id,consumed_on,grams,target_grams)
  select "relationshipId",last_day-(n-1)*days/"mCount",75+n%35,100
  from cohorts cross join lateral generate_series(1,"mCount") n where tier='premium';
insert into public.checkin_schedules(id,coach_id,relationship_id,cadence,anchor_date,local_time,timezone)
  select md5('schedule'||"relationshipId")::uuid,coach,"relationshipId",'monthly',last_day-days,'09:00','Asia/Jerusalem' from cohorts;
insert into public.checkins(id,relationship_id,schedule_id,scheduled_at,scheduled_date,timezone,period_start,status,submitted_at)
  select md5('check'||"relationshipId")::uuid,"relationshipId",md5('schedule'||"relationshipId")::uuid,
    last_day-1,last_day-1,'Asia/Jerusalem',last_day-31,'submitted',last_day from cohorts;
insert into public.chat_messages(id,relationship_id,sender_id,client_message_id,body,created_at)
  select md5('chat'||"relationshipId"||':'||n)::uuid,"relationshipId",case when n%2=0 then coach else "userId" end,
    md5('message'||"relationshipId"||':'||n)::uuid,'עדכון אימון לדוגמה '||n,last_day-(n-1)*days/"msgCount"
  from cohorts cross join lateral generate_series(1,"msgCount") n;
insert into public.notifications(recipient_id,relationship_id,kind,dedupe_key,urgency,created_at)
  select "userId","relationshipId",'checkin_due','scale:'||"relationshipId",'normal',last_day-1 from cohorts;
insert into public.private_media(id,relationship_id,owner_id,kind,state,photo_month,photo_angle,share_with_coach,created_at,uploaded_at)
  select md5('photo'||"relationshipId"||':'||n)::uuid,"relationshipId","userId",'progress_photo','ready',
    date_trunc('month',dt)::date,(array['front','side','back'])[1+(n%3)],true,dt,dt
  from cohorts cross join lateral generate_series(0,"mediaCount"-1) n
  cross join lateral (select last_day-make_interval(months=>n/3) dt) x;
-- Store actual tiny PNG bytes in a test-only object store. No production GCS contact.
insert into scale_test.objects(bucket,path,body)
  select bucket_id,object_name,decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
  from public.private_media m join cohorts t on t."relationshipId"=m.relationship_id;
insert into public.payment_records(id,relationship_id,membership_id,amount_minor,currency,method,received_on,recorded_by,request)
  select md5('pay'||"relationshipId"||':'||n)::uuid,"relationshipId","membershipId","payAmountMinor",'ILS',
    case when n%2=0 then 'bit' else 'cash' end,last_day-1-(n-1)*140/"payCount",coach,jsonb_build_object('amount_minor',"payAmountMinor")
  from cohorts cross join lateral generate_series(1,"payCount") n;
insert into public.payment_refunds(id,payment_id,amount_minor,refunded_on,reason,recorded_by,request)
  select md5('refund'||"relationshipId")::uuid,md5('pay'||"relationshipId"||':1')::uuid,"payAmountMinor"/2,
    last_day,'synthetic adjustment',coach,jsonb_build_object('amount_minor',"payAmountMinor"/2) from cohorts where "index"%10=0;
insert into or_private.audit_events(actor_id,relationship_id,action,subject_id)
  select coach,"relationshipId",'membership_started',"membershipId" from cohorts;
insert into public.privacy_requests(id,requester_id,kind)
  select md5('privacy'||"userId")::uuid,"userId",'access' from cohorts where "index"%25=0;
insert into auth.email_outbox(idempotency_key,kind,recipient_email,user_id,subject,body_text,status,cancelled_at)
  select 'test:'||"userId",'security_notice',email,"userId",'הודעה לבדיקה','בדיקה בלבד','cancelled',now() from cohorts;
insert into or_private.export_jobs(id,owner_id,kind,filters,columns,state)
  select md5('export'||"userId")::uuid,coach,'customers','{}',array['name'],'expired' from cohorts where "index"%50=0;
