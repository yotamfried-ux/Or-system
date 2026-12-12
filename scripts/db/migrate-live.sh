#!/bin/bash
# Non-destructive, idempotent migration runner for live or_system_db.
# Never drops, resets, or reseeds data, accounts, or landing content.
set -euo pipefail

: "${OR_SYSTEM_ADMIN_URL:?OR_SYSTEM_ADMIN_URL is required}"
DB_URL="$(printf '%s' "$OR_SYSTEM_ADMIN_URL" | sed -E 's|\?host=.*||')?host=127.0.0.1&port=5432"

psql -X -v ON_ERROR_STOP=1 "$DB_URL" -c "
  create table if not exists or_private.schema_migrations (
    filename text primary key,
    applied_at timestamptz not null default now()
  );
"

# Baseline existing live or_system_db if schema_migrations is empty and profiles already exists
if [ "$(psql "$DB_URL" -Atc "select count(*) from or_private.schema_migrations")" = "0" ] && \
   [ "$(psql "$DB_URL" -Atc "select to_regclass('public.profiles') is not null")" = "t" ]; then
  echo "Baselining existing or_system_db migrations through 20261212100000_email_delivery_job.sql"
  for f in $(ls supabase/migrations/*.sql | sort); do
    base="$(basename "$f")"
    if [[ "$base" < "20261212100001" ]]; then
      psql -X -v ON_ERROR_STOP=1 "$DB_URL" -v fname="$base" \
        <<< "insert into or_private.schema_migrations(filename) values (:'fname') on conflict do nothing;"
    fi
  done
fi

for f in $(ls supabase/migrations/*.sql | sort); do
  base="$(basename "$f")"
  applied="$(psql "$DB_URL" -Atc "select count(*) from or_private.schema_migrations where filename = '$base'")"
  if [ "$applied" = "0" ]; then
    echo "Applying new migration: $base"
    psql -X -v ON_ERROR_STOP=1 --single-transaction "$DB_URL" -f "$f"
    psql -X -v ON_ERROR_STOP=1 "$DB_URL" -v fname="$base" \
      <<< "insert into or_private.schema_migrations(filename) values (:'fname');"
  fi
done

echo "Live database migrations up to date."
