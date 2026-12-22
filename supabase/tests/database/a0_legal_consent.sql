-- E02/E03/E10 content registry, purpose consent, notices; ADR 0001 item 6.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(35);

insert into auth.users(id,email,email_confirmed_at) values
 ('a1000000-0000-4000-8000-000000000001','owner@example.test',now()),
 ('a1000000-0000-4000-8000-000000000002','trainee@example.test',now());
update public.profiles set role='coach' where id='a1000000-0000-4000-8000-000000000001';
insert into auth.sessions(id,user_id,aal) values
 ('a2000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000001','aal2'),
 ('a2000000-0000-4000-8000-000000000002','a1000000-0000-4000-8000-000000000002','aal1');
insert into or_private.owner_grants(profile_id) values ('a1000000-0000-4000-8000-000000000001');
insert into public.coach_trainees(id,coach_id,trainee_id) values
 ('a3000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000002');

-- Operator publishes synthetic notices (fixtures only; not legal text).
insert into public.content_versions(id,kind,tier,version,content,approved_at) values
 ('a4000000-0000-4000-8000-000000000001','purpose_notice','marketing_email',1,'{"text":"synthetic","controller":"synthetic","purpose":"marketing"}',now()-interval '1 hour'),
 ('a4000000-0000-4000-8000-000000000002','privacy_notice',null,1,'{"text":"synthetic privacy"}',now()-interval '1 hour');
select isnt((select content_sha256 from public.content_versions where id='a4000000-0000-4000-8000-000000000002'),null,'approved content is sealed with a hash');
select throws_ok($$update public.content_versions set content='{"text":"changed"}' where id='a4000000-0000-4000-8000-000000000002'$$,'55000','published_content_immutable','published notice immutable');
select throws_ok($$insert into public.content_versions(kind,tier,version,content,approved_at) values ('collection_notice','health',1,'{"text":"x"}',now())$$,
  '22023','invalid_notice_content','collection notice requires controller and purpose');

create function pg_temp.actor(u text, s text) returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',u,'session_id',s,'aal','aal2','amr',
    jsonb_build_array(jsonb_build_object('method','totp','timestamp',extract(epoch from now())::bigint)))::text,true) $$;
grant execute on function pg_temp.actor(text,text) to authenticated;

-- ADR 0001 item 6: owner (even with step-up) has no path to publish or activate content.
set local role authenticated;
select pg_temp.actor('a1000000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000001');
select throws_ok($$insert into public.content_versions(kind,version,content,approved_at) values ('privacy_notice',2,'{"text":"x"}',now())$$,'42501',null,'owner cannot insert legal content');
select throws_ok($$update public.content_versions set approved_at=now() where id='a4000000-0000-4000-8000-000000000001'$$,'42501',null,'owner cannot approve legal content');
select throws_ok($$update or_private.processing_purposes set active=true$$,'42501',null,'owner cannot activate an optional purpose');

set local role anon;
select is((public.published_content_v1('privacy_notice')->>'version')::int,1,'privacy notice readable before login');
select is(public.published_content_v1('privacy_notice','x'),null,'unknown scope returns nothing');

set local role authenticated;
select pg_temp.actor('a1000000-0000-4000-8000-000000000002','a2000000-0000-4000-8000-000000000002');
select is((select v->>'decision' from jsonb_array_elements(public.my_consents_v1()) v where v->>'purpose'='marketing_email'),'none','marketing defaults to none');
select throws_ok($$select public.set_purpose_consent_v1(gen_random_uuid(),'marketing_email',true,'a4000000-0000-4000-8000-000000000001')$$,
  '22023','purpose_not_active','inactive purpose cannot be granted');
select throws_ok($$select public.set_purpose_consent_v1(gen_random_uuid(),'service_operation',false)$$,'22023','invalid_consent_purpose','essential purposes are contractual, not consent');
reset role;
update or_private.processing_purposes set active=true where code='marketing_email';
select ok(not or_private.may_contact_for('a1000000-0000-4000-8000-000000000002','marketing_email'),'active purpose without consent: no contact');
set local role authenticated;
select pg_temp.actor('a1000000-0000-4000-8000-000000000002','a2000000-0000-4000-8000-000000000002');
select throws_ok($$select public.set_purpose_consent_v1(gen_random_uuid(),'marketing_email',true,'a4000000-0000-4000-8000-000000000002')$$,
  '22023','stale_or_unknown_notice','consent must reference the purpose notice in force');
select is((public.set_purpose_consent_v1('a5000000-0000-4000-8000-000000000001','marketing_email',true,'a4000000-0000-4000-8000-000000000001')->>'decision'),'granted','explicit opt-in recorded');
select is((public.set_purpose_consent_v1('a5000000-0000-4000-8000-000000000001','marketing_email',true,'a4000000-0000-4000-8000-000000000001')->>'decision'),'granted','replay idempotent');
select throws_ok($$select public.set_purpose_consent_v1('a5000000-0000-4000-8000-000000000001','marketing_email',false)$$,'23505','consent_request_conflict','same id different decision conflicts');
reset role;
select ok(or_private.may_contact_for('a1000000-0000-4000-8000-000000000002','marketing_email'),'granted and not suppressed: contact allowed');
select is((select profile_id from public.purpose_consents where id='a5000000-0000-4000-8000-000000000001'),'a1000000-0000-4000-8000-000000000002'::uuid,'actor is server-derived');
insert into public.content_versions(id,kind,tier,version,content,approved_at)
 values('a4000000-0000-4000-8000-000000000021','purpose_notice','marketing_email',21,
 '{"text":"version 21","controller":"example","purpose":"updates"}',now());
select ok(not or_private.may_contact_for('a1000000-0000-4000-8000-000000000002','marketing_email'),'replacement notice invalidates old marketing grant');
set local role authenticated;
select is((select v->>'decision' from jsonb_array_elements(public.my_consents_v1()) v where v->>'purpose'='marketing_email'),'outdated','old decision stays visible for withdrawal');
select is((select v#>>'{published,content,text}' from jsonb_array_elements(public.my_consents_v1()) v where v->>'purpose'='marketing_email'),'version 21','current notice available for informed grant');
select throws_ok($$select public.set_purpose_consent_v1('a5000000-0000-4000-8000-000000000001','marketing_email',true,'a4000000-0000-4000-8000-000000000021')$$,'23505','consent_request_conflict','cannot reuse receipt with a different notice');
reset role;
set local role authenticated;
select pg_temp.actor('a1000000-0000-4000-8000-000000000002','a2000000-0000-4000-8000-000000000002');
select lives_ok($$select public.set_purpose_consent_v1(gen_random_uuid(),'marketing_email',false)$$,'withdrawal always allowed');
reset role;
select ok(not or_private.may_contact_for('a1000000-0000-4000-8000-000000000002','marketing_email'),'withdrawal suppresses the channel');
select throws_ok($$delete from public.purpose_consents$$,'55000','append_only','consent history cannot be erased');

-- Collection notice gate: no approved notice = unchanged; approved notice = acknowledgement first.
insert into public.content_versions(id,kind,tier,version,content,approved_at) values
 ('a4000000-0000-4000-8000-000000000003','collection_notice','onboarding',1,'{"text":"synthetic","controller":"synthetic","purpose":"onboarding"}',now()-interval '1 minute');
set local role authenticated;
select pg_temp.actor('a1000000-0000-4000-8000-000000000002','a2000000-0000-4000-8000-000000000002');
select is(or_private.pending_collection_notice('onboarding')->>'id','a4000000-0000-4000-8000-000000000003','only the active notice is presented for review');
select throws_ok($$select public.acknowledge_notice_v1('onboarding',gen_random_uuid())$$,
  '22023','stale_or_unknown_notice','a different version cannot be acknowledged');
select throws_ok($$select public.save_onboarding_v1('a3000000-0000-4000-8000-000000000001',0,'{"city":"תל אביב"}',false)$$,
  'PT409','notice_acknowledgement_required','collection blocked until the notice in force is acknowledged');
select lives_ok($$select public.acknowledge_notice_v1('onboarding','a4000000-0000-4000-8000-000000000003')$$,'trainee acknowledges the notice');
select is(or_private.pending_collection_notice('onboarding'),null::jsonb,'accepted version no longer interrupts the form');
select pg_temp.actor('a1000000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000001');
select is(or_private.pending_collection_notice('onboarding')->>'version','1','receipts are isolated between accounts');
select pg_temp.actor('a1000000-0000-4000-8000-000000000002','a2000000-0000-4000-8000-000000000002');
select lives_ok($$select public.save_onboarding_v1('a3000000-0000-4000-8000-000000000001',0,'{"city":"תל אביב"}',false)$$,'collection proceeds after acknowledgement');

reset role;
insert into public.content_versions(id,kind,tier,version,content,approved_at,content_sha256) values
 ('a4000000-0000-4000-8000-000000000004','collection_notice','chat',1,'{"text":"synthetic","controller":"synthetic","purpose":"chat"}',now()-interval '1 minute','\x00');
select isnt((select content_sha256 from public.content_versions where id='a4000000-0000-4000-8000-000000000004'),'\x00'::bytea,'supplied hash is overwritten by the database');
set local role authenticated;
select pg_temp.actor('a1000000-0000-4000-8000-000000000002','a2000000-0000-4000-8000-000000000002');
select throws_ok($$select public.send_chat_message_v1('a3000000-0000-4000-8000-000000000001',gen_random_uuid(),'שלום')$$,
  'PT409','notice_acknowledgement_required','chat collection gated once a chat notice exists');
reset role;
insert into public.content_versions(kind,tier,version,content,approved_at)
 values('collection_notice','onboarding',2,'{"text":"new text","controller":"synthetic","purpose":"onboarding"}',now());
set local role authenticated;
select is(or_private.pending_collection_notice('onboarding')->>'version','2','a newly published notice requires its own receipt');
select * from finish();
rollback;
