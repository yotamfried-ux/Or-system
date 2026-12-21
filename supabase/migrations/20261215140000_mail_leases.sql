-- Each delivery attempt gets a unique receipt. Expired attempts must never
-- acknowledge a newer claim or leave the final attempt stuck in sending.
alter table auth.email_outbox add column lease_id uuid;
create index email_expired_lease on auth.email_outbox(locked_until,id) where status='sending';

create function auth.claim_email_batch(p_limit integer,p_key text)
returns setof auth.email_outbox language plpgsql security definer set search_path='' as $$
begin
  if p_limit is null or p_limit not between 1 and 100 then
    raise sqlstate '22023' using message='invalid_email_limit';
  end if;
  with abandoned as (
    select id from auth.email_outbox
    where status='sending' and coalesce(locked_until,next_attempt_at)<=now()
      and attempts>=max_attempts and (p_key is null or idempotency_key=p_key)
    order by locked_until,id limit 100 for update skip locked
  )
  update auth.email_outbox o set status='dead_letter',lease_id=null,locked_until=null,
    last_error_code='LEASE_EXPIRED',last_error_class='unknown',dead_lettered_at=now(),
    delivery_status='failed',delivery_updated_at=now()
    from abandoned a where o.id=a.id;

  return query
  with picked as (
    select o.id from auth.email_outbox o
    where ((o.status in ('queued','failed') and o.next_attempt_at<=now())
       or (o.status='sending' and coalesce(o.locked_until,o.next_attempt_at)<=now()))
      and o.attempts<o.max_attempts and (p_key is null or o.idempotency_key=p_key)
    order by o.next_attempt_at,o.created_at,o.id
    limit p_limit for update skip locked
  )
  update auth.email_outbox o set status='sending', attempts=o.attempts+1, lease_id=gen_random_uuid(),
      locked_until=now()+interval '5 minutes', next_attempt_at=now()+interval '5 minutes'
    from picked where o.id=picked.id returning o.*;
end $$;
revoke all on function auth.claim_email_batch(integer,text) from public,anon,authenticated,service_role;
grant execute on function auth.claim_email_batch(integer,text) to or_identity;

create or replace function auth.claim_email_outbox(p_limit integer default 20)
returns setof auth.email_outbox language sql security definer set search_path='' as $$
  select * from auth.claim_email_batch(greatest(1,least(p_limit,100)),null)
$$;
revoke all on function auth.claim_email_outbox(integer) from public,anon,authenticated,service_role;
grant execute on function auth.claim_email_outbox(integer) to or_identity;

create index email_dead_letter_recent on auth.email_outbox(dead_lettered_at) where dead_lettered_at is not null;
create index email_adverse_recent on auth.email_outbox(delivery_updated_at) where delivery_status in ('complained','bounced','failed');
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'or_runtime') then
    revoke update,delete on auth.email_webhook_events from or_runtime;
  end if;
end $$;
