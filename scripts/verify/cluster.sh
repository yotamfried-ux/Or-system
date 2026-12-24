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
 recovery)
   # This cluster was created by this process. Keep every fault on loopback.
   [[ "${GITHUB_ACTIONS:-}" == true && "$OR_EPHEMERAL" == 1 ]]
   [[ "$(psql -XAt -d or_verify -c 'show data_directory')" == "$cluster" ]]
   export OR_TEST_DB_URL="$OR_REVIEW_DB_URL"
   node --conditions=react-server --test --test-concurrency=1 tests/integration/{runtime-pool,pool-failures}.mjs
   node --conditions=react-server --test tests/integration/ledger-model.mjs
   node --conditions=react-server --test --test-concurrency=1 tests/integration/{ledger-concurrency,export-purge}.mjs
   mail_result=$(mktemp)
   npx vitest run -c vitest.database.config.ts tests/integration/mail-worker.db.ts --reporter=json --outputFile="$mail_result"
   jq -e '.success and .numPassedTests == 1 and .numPendingTests == 0' "$mail_result" >/dev/null
   echo "Mail worker tests passed 1/1"
   node --conditions=react-server --test tests/integration/worker-exit.mjs
   npm run -s review:seed >/dev/null
   node --test tests/integration/landing-concurrency.mjs tests/integration/demo-clean.mjs
   node scripts/verify/with-app.mjs bash scripts/verify/temporary-outage.sh "$cluster"
   ;;
 schema)
   npm run types:db
   node --test --test-concurrency=1 tests/integration/{migration-runner,operational-signals}.mjs
   npm run test:db
   node --test tests/integration/export-purge.mjs
   ;;
 integration) npm run test:integration ;;
 gcs-e2e) npm run review:seed; node scripts/verify/with-app.mjs ./node_modules/.bin/playwright test --grep "use real GCS" ;;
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
 with-container)
   container_image="${2:?container image required}"
   shift 2
   npm run review:seed
   cid="$(docker run -d --network=host \
     -e PORT=3100 \
     -e NODE_ENV=production \
     -e NEXT_TELEMETRY_DISABLED=1 \
     -e RELEASE_SHA="${RELEASE_SHA:-verify}" \
     -e CLOUD_SQL_DATABASE_URL="$CLOUD_SQL_DATABASE_URL" \
     -e SESSION_SECRET="$SESSION_SECRET" \
     -e CRON_SECRET="$CRON_SECRET" \
     -e LEAD_HASH_SECRET="$LEAD_HASH_SECRET" \
     -e REVIEW_DEMO_PASSWORD="$REVIEW_DEMO_PASSWORD" \
     -e REVIEW_DEPLOYMENT="${REVIEW_DEPLOYMENT:-on}" \
     -e LEADS_ENABLED="${LEADS_ENABLED:-on}" \
     -e NEXT_PUBLIC_APP_URL="${NEXT_PUBLIC_APP_URL:-http://127.0.0.1:3100}" \
     "$container_image")"
   cleanup_all() {
     docker rm -f "$cid" >/dev/null 2>&1 || true
     runuser -u postgres -- pg_ctl -D "$cluster" -m fast -w stop
   }
   trap cleanup_all EXIT
   for i in $(seq 1 80); do
     if curl -fsS http://127.0.0.1:3100/api/v1/health >/dev/null 2>&1; then break; fi
     sleep 0.25
   done
   curl -fsS http://127.0.0.1:3100/api/v1/health >/dev/null
   export REVIEW_BASE_URL=http://127.0.0.1:3100
   "$@"
   ;;
 *) exit 2 ;;
esac
