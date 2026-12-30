#!/usr/bin/env bash
# The demo site: the live image with its own database and invented people only. Production data is never read.
#   demo-site.sh reset   rebuild the demo database from DEMO_DUMP and serve the live image (erases earlier demo work)
#   demo-site.sh clean   remove the invented people, keeping the coach and everyone who joined for real
#   demo-site.sh testers one coach and one connected trainee for whoever tests the demo, or new passwords for the two
#   demo-site.sh update  serve the live image and apply new migrations, keeping what was entered
# Never prints a password, a connection string or a key.
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${GCP_PROJECT:?}" "${GCP_REGION:?}" "${CLOUDSQL_INSTANCE:?}" "${LIVE_SERVICE:?}" "${DEMO_SERVICE:?}" "${DEMO_URL:?}" "${LIVE_URL:?}"
[[ "$DEMO_SERVICE" == or-review-staging && "$DEMO_SERVICE" != "$LIVE_SERVICE" ]] || { echo "Unexpected demo service" >&2; exit 2; }
db=or_demo_db login=or_demo_runtime
# Each running copy of the demo opens up to four connections, and during a change two copies run side by side.
logins=10
scope=(--project="$GCP_PROJECT" --region="$GCP_REGION" --quiet)
fail() { echo "::error::$1"; exit 1; }
work="$(mktemp -d)"; umask 077
trap 'kill $(jobs -p) 2>/dev/null || true; rm -rf "$work"' EXIT

live="$(gcloud run services describe "$LIVE_SERVICE" "${scope[@]}" --format=json)"
image="$(jq -er '.spec.template.spec.containers[0].image' <<<"$live")"
release="$(curl --max-time 15 -fsS "$LIVE_URL/api/v1/health?ready=1" | jq -er 'select(.database=="ok") | .releaseSha')" || fail "The live site is not ready."
git diff --quiet "$release" HEAD -- supabase/migrations || fail "The live site is older than this commit. Wait for the deployment."

admin="$(gcloud secrets versions access latest --secret=OR_SYSTEM_ADMIN_URL --project="$GCP_PROJECT")"
echo "::add-mask::$admin"
base="${admin%%\?*}"; base="${base%/*}"
at() { printf '%s/%s?host=127.0.0.1&port=%s' "$base" "$1" "${SQL_PORT:-5434}"; }
if [[ -z "${SQL_PORT:-}" ]]; then
  curl -fsSL https://storage.googleapis.com/cloud-sql-connectors/cloud-sql-proxy/v2.14.3/cloud-sql-proxy.linux.amd64 -o "$work/proxy"
  chmod +x "$work/proxy"
  "$work/proxy" "$CLOUDSQL_INSTANCE" --port 5434 >/dev/null 2>&1 &
  for _ in $(seq 1 30); do pg_isready -q -h 127.0.0.1 -p 5434 && break; sleep 1; done
fi
run() { PGOPTIONS='-c client_min_messages=error' psql -XqAt -v ON_ERROR_STOP=1 "$(at "$1")" "${@:2}"; }

case "${1:-}" in
reset)
  : "${DEMO_DUMP:?}"
  [[ "${COACH_HASH:-}" =~ ^s1\.[0-9a-f]{32}\.[0-9a-f]{128}$ ]] || fail "coach_hash is not a password hash."
  password="$(openssl rand -hex 24)"; echo "::add-mask::$password"
  # The demo login may not open any other database of this instance. Every other login keeps the access it has.
  run postgres <<SQL
select 'create role $login login noinherit nocreatedb nocreaterole' where not exists(select from pg_roles where rolname='$login') \gexec
alter role $login connection limit $logins password '$password';
grant anon, authenticated, service_role, or_identity to $login;
grant $login to current_user; -- lets the rebuild end the demo's own open connections
begin;
select format('grant connect on database %I to %I',d.datname,r.rolname) from pg_database d cross join pg_roles r
  where d.datname='or_system_db' and r.rolcanlogin and r.rolname<>'$login' and has_database_privilege(r.rolname,d.oid,'connect') \gexec
revoke connect on database or_system_db from public;
do \$\$ begin
  if has_database_privilege('$login','or_system_db','connect') then raise exception 'The demo login can still open production'; end if;
  if not has_database_privilege('or_runtime','or_system_db','connect') then raise exception 'The live application would lose access'; end if;
end \$\$;
commit;
drop database if exists $db with (force);
create database $db;
SQL
  # The restoring login owns everything here, as it does on production.
  sed -e '/^SET client_min_messages/d' -e 's/^ALTER DEFAULT PRIVILEGES FOR ROLE postgres /ALTER DEFAULT PRIVILEGES /' "$DEMO_DUMP" | run "$db" --single-transaction >/dev/null
  { echo "create table or_private.schema_migrations(filename text primary key, applied_at timestamptz not null default now(), source_sha256 text);"
    for f in supabase/migrations/*.sql; do printf "insert into or_private.schema_migrations(filename,source_sha256) values('%s','%s');\n" "${f##*/}" "$(sha256sum "$f" | cut -d' ' -f1)"; done
    echo "update auth.users set password_hash='$COACH_HASH' where email='delivered+coach@resend.dev';"
    echo "revoke connect on database $db from public; grant connect on database $db to $login;"
  } | run "$db" --single-transaction
  [[ "$(run "$db" -c "select count(*) from auth.users u join public.profiles p on p.id=u.id where p.role='coach' and u.password_hash='$COACH_HASH'")" == 1 ]] || fail "The coach account is missing."

  url="postgresql://$login:$password@localhost/$db?host=/cloudsql/$CLOUDSQL_INSTANCE"
  # Mail uses the live sender. Photo storage and public registration stay off, so nothing reaches real customers' files.
  current="$(gcloud run services describe "$DEMO_SERVICE" "${scope[@]}" --format=json)"
  jq -n --arg url "$url" --arg session "$(openssl rand -hex 32)" --arg cron "$(openssl rand -hex 32)" --arg lead "$(openssl rand -hex 32)" \
    --arg origin "$DEMO_URL" --arg release "$release" --argjson live "$live" '
    [["CLOUD_SQL_DATABASE_URL",$url],["SESSION_SECRET",$session],["CRON_SECRET",$cron],["LEAD_HASH_SECRET",$lead],["APP_ORIGIN",$origin],
     ["NEXT_PUBLIC_APP_URL",$origin],["RELEASE_SHA",$release],["PG_POOL_MAX","2"],["LEADS_ENABLED","off"]] | map({name:.[0],value:.[1]})
    | . + [$live.spec.template.spec.containers[0].env[]? | select(.name | IN("EMAIL_PROVIDER","EMAIL_FROM","RESEND_API_KEY","RESEND_WEBHOOK_SECRET"))]' > "$work/env.json"
  service() { # mail on|off
    jq --slurpfile env "$work/env.json" --arg image "$image" --arg sql "$CLOUDSQL_INSTANCE" --arg mail "$1" '
      del(.status,.metadata.resourceVersion,.metadata.generation,.metadata.uid,.metadata.selfLink,.metadata.creationTimestamp,.spec.template.metadata.name)
      | .spec.template.spec.containers |= [.[0] | del(.command,.args,.volumeMounts,.livenessProbe,.startupProbe) | .image=$image
          | .env=(if $mail=="on" then $env[0] else [$env[0][] | select(.name|test("^(EMAIL|RESEND)_")|not)]+[{name:"EMAIL_PROVIDER",value:"disabled"}] end)]
      | del(.spec.template.spec.volumes)
      | .spec.template.metadata.annotations |= ((. // {}) + {"run.googleapis.com/cloudsql-instances":$sql,"autoscaling.knative.dev/maxScale":"1"} | del(."run.googleapis.com/secrets"))
      | .spec.traffic=[{latestRevision:true,percent:100}]' <<<"$current" > "$work/service.json"
    gcloud run services replace "$work/service.json" "${scope[@]}" > "$work/out" 2>&1
  }
  if service on; then echo "Mail: on"
  else
    grep -E "PERMISSION|ermission|ERROR" "$work/out" | head -5 || true
    service off || { grep -E "ERROR|ermission" "$work/out" | head -5; fail "The demo service was not updated."; }
    echo "Mail: off (the demo service may not read the mail secrets)"
  fi;;
update)
  run postgres -c "alter role $login connection limit $logins"
  bash scripts/db/migration-plan.sh > "$work/plan.sql"
  psql -Xq -v ON_ERROR_STOP=1 "$(at "$db")" -f "$work/plan.sql"
  gcloud run services update "$DEMO_SERVICE" "${scope[@]}" --image="$image" --update-env-vars="RELEASE_SHA=$release" > "$work/out" 2>&1 ||
    { grep -E "ERROR|ermission" "$work/out" | head -5; fail "The demo service was not updated."; };;
clean)
  # The backup covers the whole instance. Without permission to take one now, the latest automatic one must be recent.
  instance="${CLOUDSQL_INSTANCE##*:}"
  gcloud sql backups create --instance="$instance" --project="$GCP_PROJECT" --description="before demo clean-up" --quiet >/dev/null 2>&1 ||
    echo "::warning::No permission for an on-demand backup. Relying on the latest automated one."
  latest="$(gcloud sql backups list --instance="$instance" --project="$GCP_PROJECT" --filter='status=SUCCESSFUL' --sort-by=~endTime --limit=1 --format='value(endTime)')"
  age=$(( ( $(date +%s) - $(date -d "${latest:-1970-01-01}" +%s) ) / 3600 ))
  [[ "$age" -ge 0 && "$age" -lt 26 ]] || fail "No backup from the last 26 hours. Nothing was removed."
  echo "Backup: $latest"
  psql -Xq -v ON_ERROR_STOP=1 "$(at "$db")" -f scripts/ops/demo-clean.sql;;
testers)
  psql -Xq -v ON_ERROR_STOP=1 -v coach_hash="${COACH_HASH:-}" -v trainee_hash="${TRAINEE_HASH:-}" "$(at "$db")" -f scripts/ops/demo-testers.sql;;
errors)
  # Why pages failed in the last two days. Only known codes and route names are printed, never a message or a person's data.
  gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$DEMO_SERVICE\" AND severity>=DEFAULT" \
    --project="$GCP_PROJECT" --freshness=2d --limit=5000 --format=json > "$work/log.json" 2> "$work/out" || { grep -oE "PERMISSION_DENIED|UNAUTHENTICATED" "$work/out" | head -1; fail "The log could not be read."; }
  jq -r '.[] | (.timestamp[0:16]) as $t | [(.httpRequest | select(.status>=500) | "http \(.status) \(.requestUrl | sub("[?].*";"") | sub("^https?://[^/]+";"") | gsub("[0-9a-f-]{36}";"[id]"))"),
      (.jsonPayload | select(.event) | "event \(.event) \(.route // "") \(.name // "") \(.code // "")"),
      (.textPayload // empty | scan("data_unavailable:[A-Za-z0-9_]{1,20}|code: .[A-Z0-9_]{4,20}.|too many connections|timeout exceeded when trying to connect|Connection terminated|(?:Type|Range|Reference|Syntax)Error"))]
      | .[] | "\($t) \(.)"' "$work/log.json" | sort | uniq -c | tail -150
  exit 0;;
*) echo "Use reset, clean, testers, update or errors" >&2; exit 2;;
esac
for _ in $(seq 1 12); do
  [[ "$(curl --max-time 20 -fsS "$DEMO_URL/api/v1/health?ready=1" | jq -r 'select(.database=="ok") | .releaseSha')" == "$release" ]] &&
    { echo "Demo site ready: $release"; exit 0; }
  sleep "${RETRY_WAIT:-5}"
done
fail "The demo site did not become ready."
