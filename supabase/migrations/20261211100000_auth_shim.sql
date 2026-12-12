-- Auth GUC shim for Cloud SQL PostgreSQL 15 (no GoTrue runtime).
-- Reads per-transaction GUCs set by withRequestContext via set_config(..., true)
-- so existing RLS policies calling auth.uid(), auth.role(), and auth.jwt()
-- continue to evaluate identically to Supabase/GoTrue.

create schema if not exists auth;

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create or replace function auth.role()
returns text
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.role', true), '');
$$;

create or replace function auth.jwt()
returns jsonb
language sql
stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
$$;
