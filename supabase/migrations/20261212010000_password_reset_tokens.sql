-- Adds first-party password reset tokens table to auth schema (Cloud SQL PostgreSQL 15).
-- Stores sha256 token hashes with single-use and 30-minute expiry enforcement.

create table auth.password_reset_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index auth_password_reset_tokens_user_id_idx on auth.password_reset_tokens(user_id);
create unique index auth_password_reset_tokens_token_hash_idx on auth.password_reset_tokens(token_hash);
revoke all on auth.password_reset_tokens from public, anon, authenticated;
