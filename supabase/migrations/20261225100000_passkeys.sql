-- Optional quick sign-in with the phone's own fingerprint, face or screen lock (WebAuthn passkeys). The fingerprint
-- itself never leaves the device: only a public key is kept here. A password always keeps working.
create table auth.passkeys (
  id text primary key check (length(id) between 16 and 1400),
  user_id uuid not null references auth.users(id) on delete cascade,
  public_key bytea not null check (octet_length(public_key) between 32 and 4096),
  counter bigint not null default 0 check (counter >= 0),
  transports text[] not null default '{}',
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index passkeys_by_user on auth.passkeys(user_id);
revoke all on auth.passkeys from public, anon, authenticated, service_role;
grant select, insert, delete, update(counter, last_used_at) on auth.passkeys to or_identity;

-- One-use challenges. Signing in has no known account yet, so user_id is set only when a key is being added.
create table auth.passkey_challenges (
  challenge text primary key check (length(challenge) between 32 and 200),
  user_id uuid references auth.users(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '5 minutes'
);
create index passkey_challenges_expiry on auth.passkey_challenges(expires_at);
revoke all on auth.passkey_challenges from public, anon, authenticated, service_role;
grant select, insert, delete on auth.passkey_challenges to or_identity;
