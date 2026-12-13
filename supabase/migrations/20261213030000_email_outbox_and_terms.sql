-- Additive migration:
-- 1. Enable 'terms' retrieval in or_private.published_content (still requires approved_at <= now()).
-- 2. Add auth.email_outbox + auth.claim_email_outbox (FOR UPDATE SKIP LOCKED, 5-minute lease)
--    for reliable, provider-neutral transactional email delivery (Q04).

create or replace function or_private.published_content(p_kind text, p_scope text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id,
    'kind', c.kind,
    'scope', c.tier,
    'version', c.version,
    'locale', c.locale,
    'content', c.content,
    'approved_at', c.approved_at,
    'sha256', encode(c.content_sha256, 'hex')
  )
  from public.content_versions c
  where c.kind = p_kind
    and c.kind in ('privacy_notice', 'collection_notice', 'purpose_notice', 'accessibility', 'cookies', 'terms')
    and c.tier is not distinct from p_scope
    and c.approved_at is not null
    and c.approved_at <= now()
  order by c.version desc
  limit 1
$$;

create table if not exists auth.email_outbox (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null unique,
  kind text not null check (
    kind in (
      'verification',
      'verification_resend',
      'invite',
      'activation',
      'password_reset',
      'email_change_new',
      'email_change_notice',
      'security_notice'
    )
  ),
  recipient_email text not null,
  user_id uuid references auth.users(id) on delete cascade,
  token_id uuid,
  subject text not null,
  body_text text not null,
  status text not null default 'queued' check (
    status in ('queued', 'sending', 'sent', 'failed', 'cancelled', 'dead_letter')
  ),
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 5 check (max_attempts between 1 and 20),
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  provider text,
  provider_message_id text,
  last_error_code text,
  last_error_class text check (last_error_class in ('transient', 'permanent', 'config', 'unknown')),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  cancelled_at timestamptz,
  dead_lettered_at timestamptz
);

create index if not exists auth_email_outbox_due_idx
  on auth.email_outbox (next_attempt_at asc)
  where status in ('queued', 'failed', 'sending');

create or replace function auth.claim_email_outbox(p_limit integer default 20)
returns setof auth.email_outbox
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with picked as (
    select o.id
    from auth.email_outbox o
    where (
      (o.status in ('queued', 'failed') and o.next_attempt_at <= now())
      or (o.status = 'sending' and coalesce(o.locked_until, o.next_attempt_at) <= now())
    )
      and o.attempts < o.max_attempts
    order by o.next_attempt_at asc, o.created_at asc
    limit greatest(1, least(p_limit, 100))
    for update skip locked
  )
  update auth.email_outbox o
     set status = 'sending',
         attempts = o.attempts + 1,
         locked_until = now() + interval '5 minutes',
         next_attempt_at = now() + interval '5 minutes'
  from picked
  where o.id = picked.id
  returning o.*;
end $$;

grant select, insert, update on auth.email_outbox to or_identity;
grant execute on function auth.claim_email_outbox(integer) to or_identity;
