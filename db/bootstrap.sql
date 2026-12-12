-- Prerequisites for an EMPTY PostgreSQL 15 verification database only.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create schema extensions;
create schema storage;
create schema auth;
create table auth.users (
  id uuid primary key, email text unique, email_confirmed_at timestamptz,
  deleted_at timestamptz, banned_until timestamptz, created_at timestamptz default now()
);
create table auth.sessions (
  id uuid primary key, user_id uuid not null references auth.users on delete cascade,
  aal text not null, created_at timestamptz default now(), updated_at timestamptz default now(),
  not_after timestamptz
);
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text, metadata jsonb, unique(bucket_id,name));
alter table storage.objects enable row level security;
grant usage on schema auth,storage to authenticated,anon,service_role;
revoke create on schema public from public;
alter table auth.users add column raw_user_meta_data jsonb, add column raw_app_meta_data jsonb;
alter table auth.sessions alter column aal set default 'aal1';
grant usage on schema extensions to anon,authenticated,service_role;
grant insert,select,delete on storage.objects to authenticated;
create extension if not exists pgtap with schema extensions;
grant execute on all functions in schema extensions to anon,authenticated,service_role;
