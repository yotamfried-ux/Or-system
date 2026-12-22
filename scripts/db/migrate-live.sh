#!/usr/bin/env bash
# Upgrade only through the existing authenticated Cloud SQL proxy.
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${OR_SYSTEM_ADMIN_URL:?OR_SYSTEM_ADMIN_URL is required}"
DB_URL="$(printf '%s' "$OR_SYSTEM_ADMIN_URL" | sed -E 's|\?host=.*||')?host=127.0.0.1&port=5432"
# Render completely before opening a connection. A rendering error cannot
# leave a partially generated script running against the target.
plan="$(bash scripts/db/migration-plan.sh)"
psql -X -v ON_ERROR_STOP=1 "$DB_URL" <<SQL
do \$target\$
begin
  if current_database() <> 'or_system_db' then
    raise exception 'Unexpected live database name';
  end if;
end \$target\$;
$plan
SQL
echo "Live database migrations up to date."
