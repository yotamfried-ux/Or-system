#!/usr/bin/env bash
# The app on 127.0.0.1:3100 with a disposable PostgreSQL 15 and invented people, on a GitHub runner (Linux or macOS).
# Leaves both running for tests/devices/run.mjs. Never use it with a database that matters.
set -euo pipefail
umask 077
for name in SESSION_SECRET CRON_SECRET LEAD_HASH_SECRET REVIEW_DEMO_PASSWORD PGPASSWORD RUNTIME_PASSWORD; do
  value="$(openssl rand -hex 24)"
  echo "::add-mask::$value"
  export "$name=$value"
done
export NEXT_TELEMETRY_DISABLED=1 LEADS_ENABLED=on NEXT_PUBLIC_APP_URL=http://127.0.0.1:3100
export PGHOST=127.0.0.1 PGPORT=5439 PGUSER=postgres OR_EPHEMERAL=1 PGOPTIONS='-c jit=off'
export OR_REVIEW_DB_URL="postgresql://postgres:$PGPASSWORD@127.0.0.1:5439/or_verify"
work="$(mktemp -d)"
TEST_STORE="$(mktemp -d /tmp/or-store-XXXXXXXX)" # the shape that storage-double.mjs accepts
export TEST_STORE
openssl rand 32 > "$TEST_STORE/key"

npm run build > "$work/build.log" 2>&1 &
build=$!
if [ "$(uname)" = Darwin ]; then
  brew install --quiet postgresql@15 > "$work/brew.log" 2>&1
  PATH="$(brew --prefix postgresql@15)/bin:$PATH"
  export PATH
  printf '%s\n' "$PGPASSWORD" > "$work/pw"
  initdb -D "$work/db" -U postgres --encoding=UTF8 --locale=C --auth=scram-sha-256 --pwfile="$work/pw" > /dev/null
  pg_ctl -D "$work/db" -l "$work/db.log" -o "-h 127.0.0.1 -p $PGPORT -k ''" -w start > /dev/null
else
  docker run --detach --name device-db --publish "127.0.0.1:$PGPORT:5432" --env POSTGRES_PASSWORD="$PGPASSWORD" \
    "${POSTGRES_IMAGE:?}" > "$work/docker.log" 2>&1
fi
ready=
for _ in {1..60}; do if psql -XAtc 'select 1' -d postgres > /dev/null 2>&1; then ready=1; break; fi; sleep 1; done
[ -n "$ready" ] || { echo "::error::The database did not start"; exit 1; }
# db/bootstrap.sql installs pgTAP, which only the database tests use. An empty extension of that name takes its place here.
control="comment='empty stand-in'\ndefault_version='0'\nrelocatable=true\n"
if [ "$(uname)" = Darwin ]; then
  extensions="$(pg_config --sharedir)/extension"
  printf "$control" > "$extensions/pgtap.control"
  printf -- '-- empty\n' > "$extensions/pgtap--0.sql"
else
  docker exec device-db sh -c "cd /usr/share/postgresql/15/extension && printf \"$control\" > pgtap.control && echo '-- empty' > pgtap--0.sql"
fi
psql -Xq -d postgres -c 'create database or_verify'
node scripts/verify/db-reset.mjs > "$work/reset.log" 2>&1 || { tail -20 "$work/reset.log"; exit 1; }
printf "alter role or_runtime password '%s';\n" "$RUNTIME_PASSWORD" | psql -Xq -v ON_ERROR_STOP=1 -d or_verify
npm run -s review:seed > "$work/seed.log" 2>&1 || { tail -20 "$work/seed.log"; exit 1; }
wait "$build" || { tail -40 "$work/build.log"; exit 1; }

export CLOUD_SQL_DATABASE_URL="postgresql://or_runtime:$RUNTIME_PASSWORD@127.0.0.1:5439/or_verify"
export GCS_PROGRESS_BUCKET=synthetic-progress GCS_TECHNIQUE_BUCKET=synthetic-technique GCS_MEDICAL_BUCKET=synthetic-medical
export GCS_SITE_BUCKET=synthetic-site GCS_PROFESSIONAL_BUCKET=synthetic-professional
nohup env -u OR_REVIEW_DB_URL -u PGPASSWORD node --import ./tests/integration/storage-double.mjs \
  node_modules/next/dist/bin/next start --hostname 0.0.0.0 --port 3100 > "$work/app.log" 2>&1 < /dev/null &
for _ in {1..60}; do if curl -fsS "$NEXT_PUBLIC_APP_URL/api/v1/health" > /dev/null 2>&1; then echo "The app is up"; exit 0; fi; sleep 1; done
tail -20 "$work/app.log"
echo "::error::The app did not start"
exit 1
