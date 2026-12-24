-- Publishes the health declaration and the terms from src/content, for every plan. From then on both are required.
-- Running it again changes nothing unless the text changed; a changed text becomes a new version.
\set ON_ERROR_STOP on
\set intake `cat src/content/intake.json`
\set terms `cat src/content/terms-v2.json`
begin;
select pg_advisory_xact_lock(hashtext('publish-documents'));
create temp table wanted on commit drop as
select 'health' as kind, null::text as tier, jsonb_build_object(
    'title','הצהרת בריאות',
    'instructions',:'intake'::jsonb#>>'{health,1}',
    'questions',(select jsonb_agg(jsonb_build_object('id','q'||n,'text',q) order by n)
      from jsonb_array_elements_text(:'intake'::jsonb->'questions') with ordinality as x(q,n))) as content
union all
select 'terms', plan, jsonb_build_object(
    'title',:'terms'::jsonb->>'published_title',
    'text',(select string_agg(n||'. '||s,E'\n\n' order by n)
      from jsonb_array_elements_text(:'terms'::jsonb->'sections') with ordinality as x(s,n)),
    'disclaimer',:'terms'::jsonb->>'disclaimer',
    'agreement',:'terms'::jsonb->>'agreement',
    'service_policy','v2')
from unnest(array['basic','premium','personal','group']) as plan;

insert into public.content_versions(kind,tier,version,content,approved_at)
select w.kind,w.tier,1+coalesce((select max(c.version) from public.content_versions c
    where c.kind=w.kind and c.tier is not distinct from w.tier),0),w.content,now()
from wanted w
where not exists(select from public.content_versions c
  where c.id=or_private.active_content(w.kind,w.tier) and c.content=w.content);

-- What the terms say about a package: a freeze of up to 7 days in three months and 14 in six (the smaller limit is applied
-- by the package length), agreed with the coach, and an answer within 48 working hours. A freeze moves the end date.
insert into public.membership_policies(terms_id,automatic_renewal,freeze_max_days,freeze_notice_days,freeze_extends_term,response_window,approved_at)
select or_private.active_content('terms',w.tier),false,14,0,true,'עד 48 שעות בימי עבודה',now()
from wanted w where w.kind='terms'
  and not exists(select from public.membership_policies p where p.terms_id=or_private.active_content('terms',w.tier));

select c.kind as document,c.tier,c.version,p.id is not null as has_rules
from wanted w join public.content_versions c on c.id=or_private.active_content(w.kind,w.tier)
left join public.membership_policies p on p.terms_id=c.id order by 1,2;
commit;
