#!/usr/bin/env bash
# Render a single psql session. Source files come from the checked-out release.
# This upgrades an already tracked database. Bootstrap uses a different path.
set -euo pipefail
export LC_ALL=C
files=(supabase/migrations/*.sql)
for path in "${files[@]}"; do
  name="${path##*/}"
  [[ -f "$path" && ! -L "$path" && "$name" =~ ^[0-9]{14}_[a-z0-9_]+\.sql$ ]] ||
    { echo 'Unexpected or missing migration file' >&2; exit 1; }
  # Forbid transaction boundaries and psql meta-commands in migration sources.
  # Server-side function bodies can still have ordinary PL/pgSQL BEGIN blocks.
  if grep -Eiq '^[[:space:]]*(\\|(begin|start transaction|end transaction|commit|rollback|abort)([[:space:]]+(transaction|work))?[[:space:]]*;)' "$path"; then
    echo "Migration needs independent transaction review: $name" >&2
    exit 1
  fi
done

cat <<'SQL'
\set ON_ERROR_STOP on
set lock_timeout='2s';
set statement_timeout='60s';
set idle_in_transaction_session_timeout='60s';
do $guard$
begin
  if not pg_try_advisory_lock(187654, 90317) then
    raise exception 'Another migration session is active';
  end if;
  if to_regclass('or_private.schema_migrations') is null then
    raise exception 'An independently verified migration ledger is required';
  end if;
  if not exists(select from or_private.schema_migrations) then
    raise exception 'Empty ledger requires independent baseline review';
  end if;
end $guard$;
begin;
alter table or_private.schema_migrations add column if not exists source_sha256 text;
alter table or_private.schema_migrations enable row level security;
revoke all on table or_private.schema_migrations from public,anon,authenticated,service_role,or_runtime,or_identity;
create temp table release_files (filename text collate "C" primary key, digest text not null);
copy release_files from stdin;
SQL
for path in "${files[@]}"; do
  digest="$(sha256sum "$path")"
  printf '%s\t%s\n' "${path##*/}" "${digest%% *}"
done
cat <<'SQL'
\.
do $review$
begin
  if exists (
    select from or_private.schema_migrations m left join release_files r using(filename)
    where r.filename is null or (m.source_sha256 is not null and m.source_sha256<>r.digest)
  ) then
    raise exception 'Applied migration absent or modified in release';
  end if;
  if exists (
    select from release_files r left join or_private.schema_migrations m using(filename)
    where m.filename is null and r.filename < (select max(filename collate "C") from or_private.schema_migrations)
  ) then
    raise exception 'Gap in migration history requires review';
  end if;
end $review$;
commit;
SQL
for path in "${files[@]}"; do
  name="${path##*/}"
  cat <<SQL
select not exists (select from or_private.schema_migrations where filename='$name') as pending \gset
\if :pending
  \echo Applying $name
  begin;
  \i $path
  insert into or_private.schema_migrations(filename,source_sha256)
    select filename,digest from pg_temp.release_files where filename='$name';
  commit;
\endif
SQL
done
