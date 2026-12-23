-- Outcome and age of each scheduled job. No customer data.
\set ON_ERROR_STOP on
begin isolation level repeatable read read only;
select job, outcome, attempted_at at time zone 'UTC' as attempted_utc, succeeded_at at time zone 'UTC' as succeeded_utc,
  date_trunc('second', now()-succeeded_at) as age
from or_private.job_runs order by job;
-- Mail that would be sent when the delivery job resumes, and what happened to mail already sent.
select status, delivery_status, last_error_class, count(*), min(created_at) at time zone 'UTC' as oldest_utc
from auth.email_outbox group by 1,2,3 order by 1,2,3;
commit;
