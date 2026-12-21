#!/usr/bin/env bash
# Only a transient PG15 cluster created by cluster.sh in GitHub Actions.
set -euo pipefail
cluster="${1:?isolated cluster required}"
[[ "${GITHUB_ACTIONS:-}" == true && "$OR_EPHEMERAL" == 1 ]]
[[ "$PGHOST" == 127.0.0.1 && "$PGPORT" == 5439 && "$REVIEW_BASE_URL" == http://127.0.0.1:3100 ]]
[[ "$cluster" =~ ^/tmp/tmp\.[a-zA-Z0-9]+$ && ! -L "$cluster" ]]
[[ "$(cat "$cluster/PG_VERSION")" == 15 ]]
sql() { psql -XqAt -v ON_ERROR_STOP=1 -d or_verify -c "$1"; }
[[ "$(sql 'show data_directory')" == "$cluster" ]]
[[ "$(sql "select host(inet_server_addr())")" == "$PGHOST" ]]
# Check submitted business records, without printing identifiers or payloads.
signature() {
  sql 'select count(*),bit_xor(hashtextextended(to_jsonb(l)::text,7)),sum(hashtextextended(to_jsonb(l)::text,137)) from public.landing_leads l'
}
before="$(signature)"
[[ "${before%%|*}" -ge 7 ]]
health="$REVIEW_BASE_URL/api/v1/health"
probe() { curl -sS --max-time 10 --connect-timeout 2 "$@"; }
ready() {
  probe -f "$health?ready=1" | jq -e --arg sha "$GITHUB_SHA" '.database=="ok" and .status=="ok" and .releaseSha==$sha' >/dev/null
}
ready
control() { (cd /tmp && runuser -u postgres -- pg_ctl -D "$cluster" -l "$cluster/log" -w "$@"); }
start=$(date +%s%3N)
control -m fast stop
probe -f "$health" | jq -e --arg sha "$GITHUB_SHA" '.status=="ok" and .releaseSha==$sha' >/dev/null
file=$(mktemp)
code=$(probe -o "$file" -w '%{http_code}' "$health?ready=1")
[[ "$code" == 503 ]]
jq -e '. == {"error":{"code":"service_unavailable"}}' "$file" >/dev/null
control start
ready
[[ "$(signature)" == "$before" ]]
[[ "$(sql 'show data_directory')" == "$cluster" ]]
echo "Readiness 200/503/200, liveness stayed 200. Lead signatures matched across restart. Total drill $(( $(date +%s%3N) - start )) ms."
