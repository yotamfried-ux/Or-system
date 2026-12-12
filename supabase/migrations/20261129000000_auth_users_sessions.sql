-- First-party auth tables for Cloud SQL PostgreSQL 15 (no GoTrue runtime).
-- Applied before 20261130000000_identity.sql so public.profiles FK and
-- create_or_profile trigger on auth.users resolve cleanly.

create schema if not exists auth;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  email_confirmed_at timestamptz,
  banned_until timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create table auth.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  not_after timestamptz,
  created_at timestamptz not null default now()
);

create index auth_sessions_user_id_idx on auth.sessions(user_id);

revoke all on auth.users, auth.sessions from public, anon, authenticated;
