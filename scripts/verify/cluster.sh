#!/bin/bash
# Runs inside the verification container only. Never contacts Cloud SQL.
set -euo pipefail
export PATH=/usr/lib/postgresql/15/bin:$PWD/node_modules/.bin:$PATH
export PGHOST=127.0.0.1 PGPORT=5439 PGUSER=postgres OR_EPHEMERAL=1
export PGPASSWORD="$(openssl rand -hex 24)"
runtime_password="$(openssl rand -hex 24)"
cluster="$(mktemp -d)"
chown postgres:postgres "$cluster"
cd /tmp
pwfile="$(mktemp)"
printf '%s\n' "$PGPASSWORD" > "$pwfile"
chown postgres:postgres "$pwfile"
chmod 600 "$pwfile"
runuser -u postgres -- initdb -D "$cluster" --encoding=UTF8 --locale=C.UTF-8 --auth-local=peer --auth-host=scram-sha-256 --pwfile="$pwfile" >/dev/null
rm -f "$pwfile"
runuser -u postgres -- pg_ctl -D "$cluster" -l "$cluster/log" -o "-h 127.0.0.1 -p $PGPORT -k $cluster" -w start
trap 'runuser -u postgres -- pg_ctl -D "$cluster" -m fast -w stop' EXIT
cd - >/dev/null
createdb or_verify
export OR_REVIEW_DB_URL="postgresql://postgres:$PGPASSWORD@127.0.0.1:$PGPORT/or_verify"
export CLOUD_SQL_DATABASE_URL="postgresql://or_runtime:$runtime_password@127.0.0.1:$PGPORT/or_verify"
npm run db:reset
printf "alter role or_runtime password '%s';\n" "$runtime_password" | psql -X -v ON_ERROR_STOP=1 -d or_verify
case "$1" in
 schema) npm run types:db; npm run test:db ;;
 integration) npm run test:integration ;;
 browser) npm run review:seed; node scripts/verify/with-app.mjs npm run test:e2e ;;
 visual)
   npm run review:seed
   node scripts/verify/with-app.mjs bash -c '
     failed=0
     for audit in scripts/verify/width-sweep.mjs scripts/verify/axe-audit.mjs tests/tools/color-audit.mjs; do
       node "$audit" || failed=1
     done
     exit "$failed"'
   ;;
 *) exit 2 ;;
esac
