-- LP01–LP08: owner-only drafts, versioned publication, unpublish/restore,
-- public projection of the live snapshot only, approved-plan projection with
-- opt-in prices, server-only idempotent rate-limited lead intake, owner inbox.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(46);

insert into auth.users(id,email,email_confirmed_at) values
 ('81000000-0000-4000-8000-000000000001','owner-lp@example.test',now()),
 ('81000000-0000-4000-8000-000000000002','coach-lp@example.test',now()),
 ('81000000-0000-4000-8000-000000000003','trainee-lp@example.test',now());
update public.profiles set role='coach' where id in ('81000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000002');
insert into auth.sessions(id,user_id,aal) values
 ('82000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000001','aal1'),
 ('82000000-0000-4000-8000-000000000002','81000000-0000-4000-8000-000000000002','aal1'),
 ('82000000-0000-4000-8000-000000000003','81000000-0000-4000-8000-000000000003','aal1');
insert into or_private.owner_grants(profile_id) values ('81000000-0000-4000-8000-000000000001');

-- catalog fixture: one published plan (price 89000 ILS minor), one draft-only plan
insert into public.plans(id,code,tier,title) values
 ('84000000-0000-4000-8000-000000000001','premium-6m','premium','ליווי Premium'),
 ('84000000-0000-4000-8000-000000000002','basic-3m','basic','ליווי Basic');
insert into public.plan_versions(id,plan_id,version,state,price_minor,currency,contract_months,renewal,freeze_allowed,effective_from,change_reason,published_at,published_by)
 values ('85000000-0000-4000-8000-000000000001','84000000-0000-4000-8000-000000000001',1,'published',89000,'ILS',6,'monthly',true,
   timezone('Asia/Jerusalem',now())::date - 1,'fixture',now(),'81000000-0000-4000-8000-000000000001');
insert into public.plan_versions(id,plan_id,version,state,price_minor,currency,contract_months,effective_from)
 values ('85000000-0000-4000-8000-000000000002','84000000-0000-4000-8000-000000000002',1,'draft',45000,'ILS',3,timezone('Asia/Jerusalem',now())::date);

create temp table t(k text primary key, v jsonb);
grant all on t to authenticated, anon, service_role;

-- ---------------------------------------------------------------- anonymous
set local role anon;
select is(public.landing_page_v1(), '{"published":false}'::jsonb, 'LP04 unpublished page exposes nothing');
select throws_ok($$select public.landing_admin_v1()$$, '42501', null, 'anonymous cannot open the editor');
select throws_ok($$select public.submit_lead_v1('86000000-0000-4000-8000-000000000001','דנה','phone','0501234567',null,null,1,repeat('a',64))$$,
  '42501', null, 'anonymous cannot call lead intake directly (server route only)');
select throws_ok($$select * from public.landing_drafts$$, '42501', null, 'anonymous cannot read drafts table');

-- ---------------------------------------------------------------- non-owner coach and trainee
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000002","session_id":"82000000-0000-4000-8000-000000000002","aal":"aal1"}',true);
select throws_ok($$select public.landing_admin_v1()$$, '42501', 'owner_required', 'LP03 non-owner coach cannot open the editor');
select throws_ok($$select public.save_landing_draft_v1(0,'{"hero":{"title":"x"}}')$$, '42501', 'owner_required', 'non-owner coach cannot save');
select throws_ok($$select public.landing_leads_v1()$$, '42501', 'owner_required', 'LP05 non-owner cannot read leads');
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000003","session_id":"82000000-0000-4000-8000-000000000003","aal":"aal1"}',true);
select throws_ok($$select public.preview_landing_v1()$$, '42501', 'owner_required', 'trainee cannot preview the draft');
select throws_ok($$select * from public.landing_leads$$, '42501', null, 'trainee cannot read the leads table');

-- ---------------------------------------------------------------- owner editing
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000001","session_id":"82000000-0000-4000-8000-000000000001","aal":"aal1"}',true);
select is((public.landing_admin_v1()->'draft'->>'revision')::int, 0, 'owner opens empty draft at revision 0');
select throws_ok($$select public.publish_landing_v1('87000000-0000-4000-8000-000000000001',0)$$, '22023', 'landing_incomplete', 'cannot publish without a title');
select throws_ok($$select public.save_landing_draft_v1(0,'{"hero":{"title":"<script>x</script>"}}')$$, '22023', 'invalid_landing_content', 'LP06 markup rejected');
select throws_ok($$select public.save_landing_draft_v1(0,'{"tracking":{"pixel":"x"}}')$$, '22023', 'invalid_landing_content', 'unknown sections rejected');
select throws_ok($$select public.save_landing_draft_v1(0,'{"contact":{"email":"not-an-email"}}')$$, '22023', 'invalid_landing_content', 'contact email validated');
select throws_ok($$select public.save_landing_draft_v1(0,'{"photos":[{"object":"../private/x.jpg","alt":"x","slot":"hero"}]}')$$, '22023', 'invalid_landing_content', 'photo path confined to landing bucket prefix');
select throws_ok($$select public.save_landing_draft_v1(5,'{"hero":{"title":"אימון"}}')$$, '40001', 'stale_revision', 'wrong revision is rejected');
insert into t values ('c1', jsonb_build_object(
  'hero', jsonb_build_object('title','אימונים בקצב שלך','cta_label','לשיחת היכרות'),
  'about', jsonb_build_object('body','טקסט אודות לדוגמה'),
  'services', jsonb_build_array(jsonb_build_object('kind','online','title','ליווי אונליין'),jsonb_build_object('kind','personal','title','אימון אישי','visible',false)),
  'plans', jsonb_build_array(jsonb_build_object('code','premium-6m','show_price',false),jsonb_build_object('code','basic-3m','show_price',true)),
  'contact', jsonb_build_object('phone','050-1234567','instagram','or.training'),
  'seo', jsonb_build_object('title','אור · אימונים','description','תיאור')));
insert into t values ('d1', public.save_landing_draft_v1(0, (select v from t where k='c1')));
select is((select (v->>'revision')::int from t where k='d1'), 1, 'draft saved at revision 1');
select is((public.save_landing_draft_v1(1,(select v from t where k='c1'))->>'changed')::boolean, false, 'identical save is a no-op');

-- preview shows the plan projection, price hidden unless opted-in; draft-only plan excluded
select is(jsonb_array_length(public.preview_landing_v1()->'plans'), 1, 'LP02 only currently published plans are projected');
select ok(not (public.preview_landing_v1()->'plans'->0 ? 'price_minor'), 'LP02 price hidden when show_price is false');
reset role;
select is(public.landing_page_v1(), '{"published":false}'::jsonb, 'saving a draft does not publish');
set local role authenticated;

-- publish
insert into t values ('p1', public.publish_landing_v1('87000000-0000-4000-8000-000000000001',1));
select is((select (v->>'version')::int from t where k='p1'), 1, 'LP04 first publication is version 1');
select is((public.publish_landing_v1('87000000-0000-4000-8000-000000000001',1)->>'version')::int, 1, 'publish replay is idempotent');
select throws_ok($$select public.publish_landing_v1('87000000-0000-4000-8000-000000000001',9)$$, '23505', 'landing_request_conflict', 'same request id with another revision conflicts');
select throws_ok($$select public.publish_landing_v1('87000000-0000-4000-8000-000000000002',0)$$, '40001', 'stale_revision', 'publishing a stale draft revision is rejected');

set local role anon;
select is(public.landing_page_v1()->>'version', '1', 'LP01 public reads the live snapshot');
select is(public.landing_page_v1()->'content'->'hero'->>'title', 'אימונים בקצב שלך', 'public content equals snapshot');
select ok(not (public.landing_page_v1()::text like '%85000000-0000-4000-8000-000000000002%'), 'no internal plan ids or drafts leak');

-- later draft edit does not change the published snapshot
set local role authenticated;
select lives_ok($$select public.save_landing_draft_v1(1, (select v from t where k='c1') || '{"about":{"body":"טיוטה חדשה"}}')$$, 'owner edits draft after publication');
set local role anon;
select is(public.landing_page_v1()->'content'->'about'->>'body', 'טקסט אודות לדוגמה', 'LP04 draft edits do not leak to the public page');
reset role;
select throws_ok($$update public.landing_versions set content='{}' where version=1$$, '55000', 'published_landing_immutable', 'published snapshots are immutable');

-- ---------------------------------------------------------------- leads (service role)
set local role service_role;
insert into t values ('l1', public.submit_lead_v1('86000000-0000-4000-8000-000000000001','דנה כהן','phone','050-7654321','premium-6m','מתעניינת',1,repeat('b',64)));
select is((select (v->>'replayed')::boolean from t where k='l1'), false, 'LP05 lead stored once');
select is((public.submit_lead_v1('86000000-0000-4000-8000-000000000001','דנה כהן','phone','050-7654321','premium-6m','מתעניינת',1,repeat('b',64))->>'replayed')::boolean, true, 'same lead id replays');
select throws_ok($$select public.submit_lead_v1('86000000-0000-4000-8000-000000000001','אחרת','phone','050-7654321',null,null,1,repeat('b',64))$$, '23505', 'lead_request_conflict', 'same id different payload conflicts');
select throws_ok($$select public.submit_lead_v1('86000000-0000-4000-8000-000000000009','ד','email','bad',null,null,1,repeat('b',64))$$, '22023', 'invalid_lead', 'invalid lead rejected');
select lives_ok($$select public.submit_lead_v1(('86000000-0000-4000-8000-00000000001'||g)::uuid,'פונה '||g,'email','p'||g||'@example.test',null,null,1,repeat('c',64)) from generate_series(0,4) g$$, 'five leads from one source accepted');
select throws_ok($$select public.submit_lead_v1('86000000-0000-4000-8000-000000000020','פונה 6','email','p6@example.test',null,null,1,repeat('c',64))$$, 'PT429', 'rate_limited', 'sixth lead within an hour is rate limited');

-- ---------------------------------------------------------------- owner inbox, unpublish, restore
set local role authenticated;
select is((public.landing_leads_v1('new')->>'total')::int, 6, 'owner sees new leads');
select throws_ok($$select public.set_lead_status_v1('86000000-0000-4000-8000-000000000001','closed')$$, '22023', 'invalid_lead_status', 'closing requires a reason');
select is(public.set_lead_status_v1('86000000-0000-4000-8000-000000000001','closed','joined')->>'status', 'closed', 'owner closes a lead with a reason');
insert into t values ('st', public.landing_admin_v1()->'state');
select throws_ok($$select public.unpublish_landing_v1(99)$$, '40001', 'stale_revision', 'unpublish needs current state revision');
select lives_ok($$select public.unpublish_landing_v1((select (v->>'revision')::int from t where k='st'))$$, 'owner unpublishes');
set local role service_role;
select throws_ok($$select public.submit_lead_v1('86000000-0000-4000-8000-000000000030','דנה','phone','0501234567',null,null,1,repeat('d',64))$$, '42501', 'landing_unpublished', 'no leads while unpublished');
set local role anon;
select is(public.landing_page_v1(), '{"published":false}'::jsonb, 'unpublished page hidden');
set local role authenticated;
insert into t values ('r1', public.restore_landing_version_v1('87000000-0000-4000-8000-000000000003',1,(public.landing_admin_v1()->'state'->>'revision')::int));
select is((select (v->>'restored_from')::int from t where k='r1'), 1, 'LP04 restore republishes version 1 as a new version');
set local role anon;
select is(public.landing_page_v1()->'content'->'about'->>'body', 'טקסט אודות לדוגמה', 'restored content is live');

select * from finish();
rollback;
