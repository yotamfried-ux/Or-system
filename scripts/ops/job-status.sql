-- Outcome and age of each scheduled job. No customer data.
\set ON_ERROR_STOP on
begin isolation level repeatable read read only;
select job, outcome, attempted_at at time zone 'UTC' as attempted_utc, succeeded_at at time zone 'UTC' as succeeded_utc,
  date_trunc('second', now()-succeeded_at) as age
from or_private.job_runs order by job;
-- Mail that would be sent when the delivery job resumes, and what happened to mail already sent.
select status, delivery_status, last_error_class, count(*), min(created_at) at time zone 'UTC' as oldest_utc
from auth.email_outbox group by 1,2,3 order by 1,2,3;
select kind as mail_kind, count(*), max(created_at) at time zone 'UTC' as latest_utc from auth.email_outbox group by 1 order by 1;
-- What joining asks people to sign, and whether a workout waits for a valid declaration.
select kind as document, tier, max(version) filter (where approved_at<=now()) as published_version
from public.content_versions where kind in ('health','terms') group by 1,2 order by 1,2;
select coalesce((or_private.active_medical_policy()).enforce_workout_start,false) as workout_needs_declaration;
-- With whom trainees are connected, and where the measurements of the last two days were saved. Counts only.
select case when exists(select from or_private.owner_grants g where g.profile_id=r.coach_id and g.revoked_at is null) then 'owner' else 'another coach' end as coach,
  r.active as connected, count(*) as connections, count(*) filter (where m.n>0) as measured_in_two_days, date_trunc('hour',max(m.latest)) at time zone 'UTC' as latest_utc
from public.coach_trainees r
left join lateral (select count(*) n, max(p.updated_at) latest from public.progress_metrics p where p.relationship_id=r.id and p.updated_at>now()-interval '2 days') m on true
group by 1,2 order by 1 desc,2 desc;
select case when exists(select from or_private.owner_grants g where g.profile_id=i.coach_id and g.revoked_at is null) then 'owner' else 'another coach' end as invited_by,
  case when i.accepted_by is not null then 'accepted' when i.cancelled_at is not null then 'cancelled' when i.expires_at<=now() then 'expired' else 'waiting' end as invitation,
  count(*), max(i.created_at)::date as latest_day
from or_private.invitations i group by 1,2 order by 1 desc,2;
commit;
