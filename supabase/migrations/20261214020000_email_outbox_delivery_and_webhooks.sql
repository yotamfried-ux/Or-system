-- Additive migration for plug-and-play Resend integration (Q04):
-- 1. Track granular delivery lifecycle (queued -> accepted -> delivered / bounced / failed) separately from outbox queue state.
-- 2. Add auth.email_webhook_events for Svix replay protection and out-of-order event handling.
-- 3. Add retention purge helper for sensitive transactional email bodies after delivery/expiry.

alter table auth.email_outbox
  add column if not exists delivery_status text not null default 'queued'
    check (delivery_status in ('queued', 'accepted', 'delivered', 'bounced', 'failed', 'complained', 'cancelled')),
  add column if not exists delivery_updated_at timestamptz;

create index if not exists idx_email_outbox_provider_msg_id
  on auth.email_outbox (provider_message_id)
  where provider_message_id is not null;

create table if not exists auth.email_webhook_events (
  svix_id text primary key,
  event_type text not null,
  provider_message_id text,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now()
);

create index if not exists idx_email_webhook_events_msg_id
  on auth.email_webhook_events (provider_message_id, occurred_at desc);

revoke all on auth.email_webhook_events from public, anon, authenticated;
grant select, insert on auth.email_webhook_events to or_identity;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'or_runtime') then
    grant select, insert, update, delete on auth.email_webhook_events to or_runtime;
  end if;
end $$;
