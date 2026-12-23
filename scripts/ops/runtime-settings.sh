#!/usr/bin/env bash
# Changes settings of the live service without a new build.
#   runtime-settings.sh address   make APP_URL the application's own address; PUBLIC_URL keeps working
#   runtime-settings.sh email     send mail through Resend, with the keys stored in Secret Manager
#   runtime-settings.sh indexing  let search engines list the published landing page
# The new revision is checked on a private address before it gets traffic, and the previous one is restored if the
# public check fails. Runs in the deployment's concurrency group. Never prints a key.
set -euo pipefail
: "${GCP_PROJECT:?}" "${GCP_REGION:?}" "${CLOUD_RUN_SERVICE:?}" "${GITHUB_RUN_ID:?}" "${GITHUB_RUN_ATTEMPT:?}"
[[ "${APP_URL:-}" =~ ^https://[a-z0-9.-]+$ && "${PUBLIC_URL:-}" =~ ^https://[a-z0-9.-]+\.run\.app$ ]] || { echo "Invalid address" >&2; exit 2; }
scope=(--project="$GCP_PROJECT" --region="$GCP_REGION")
tag="cand-settings-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
service() { gcloud run services describe "$CLOUD_RUN_SERVICE" "${scope[@]}" --format=json; }
serving() { jq -er '[.status.traffic[] | select(.percent > 0)] | select(length==1 and .[0].percent==100) | .[0].revisionName'; }
fail() { echo "::error::$1"; exit 1; }
sha() { curl --max-time 15 -fsS "$1/api/v1/health?ready=1" | jq -er 'select(.status=="ok" and .database=="ok") | .releaseSha'; }
# Signing out without a session changes nothing, and it goes through the same origin check as signing in.
probe() { curl --max-time 15 -sS -o /dev/null -w '%{http_code}' -X POST -H "Origin: $2" "$1/auth/signout" || true; }
works() {
  local origin
  [[ "$(sha "$1")" == "$release" ]] || { echo "Health check failed" >&2; return 1; }
  [[ "$(curl --max-time 15 -sS -o /dev/null -w '%{http_code}' "$1/login")" == 200 ]] || { echo "Sign-in page failed" >&2; return 1; }
  for origin in "$APP_URL" "$PUBLIC_URL"; do
    [[ "$(probe "$1" "$origin")" == 303 ]] || { echo "Requests from $origin are refused" >&2; return 1; }
  done
  [[ "$(probe "$1" https://foreign.example)" == 403 ]] || { echo "A foreign origin was not refused" >&2; return 1; }
  [[ "$action" != indexing ]] || listed "$1" || { echo "Search visibility is not as expected" >&2; return 1; }
}
# The landing page may be listed and names the application's own address. The sign-in page stays hidden.
listed() {
  local page login map
  page="$(curl --max-time 15 -fsSi "$1/")" && login="$(curl --max-time 15 -fsS "$1/login")" && map="$(curl --max-time 15 -fsS "$1/sitemap.xml")" || return 1
  ! grep -qiE '^x-robots-tag:|name="robots" content="noindex' <<<"$page" && grep -q "rel=\"canonical\" href=\"$APP_URL\"" <<<"$page" &&
    grep -q 'name="robots" content="noindex' <<<"$login" && grep -q "<loc>$APP_URL</loc>" <<<"$map"
}
version() {
  local n
  n="$(gcloud secrets versions list "$1" --project="$GCP_PROJECT" --filter=state=ENABLED --sort-by=~createTime --limit=1 --format='value(name.basename())' 2>/dev/null)" || n=
  [[ "$n" =~ ^[0-9]+$ ]] || { echo "Secret $1 has no enabled version." >&2; return 1; }
  echo "$n"
}

action="${1:-}"
initial="$(service)"
previous="$(serving <<<"$initial")" || fail "Expected one serving revision at 100%."
# The new revision copies the latest template, which after a failed release is not the one being served.
[[ "$(jq -r .status.latestCreatedRevisionName <<<"$initial")" == "$previous" ]] || fail "The latest revision is not the serving one. Deploy first."
release="$(sha "$PUBLIC_URL")" || fail "The live service is not ready."

case "$action" in
  address)
    [[ "$(sha "$APP_URL")" == "$release" ]] || fail "$APP_URL does not answer over HTTPS yet."
    settings=("--update-env-vars=APP_ORIGIN=$APP_URL,APP_ORIGIN_PREVIOUS=$PUBLIC_URL");;
  email)
    [[ "${EMAIL_FROM:-}" =~ ^[A-Za-z\ ]+\ \<[a-z0-9.-]+@${APP_URL#https://}\>$ ]] || fail "Invalid sender."
    jq -e --arg url "$APP_URL" 'any(.spec.template.spec.containers[0].env[]?; .name=="APP_ORIGIN" and .value==$url)' <<<"$initial" >/dev/null || fail "Run address first."
    key="$(version RESEND_API_KEY)" && hook="$(version RESEND_WEBHOOK_SECRET)" || fail "A mail secret is missing."
    settings=("--update-env-vars=EMAIL_PROVIDER=resend,EMAIL_FROM=$EMAIL_FROM"
      "--update-secrets=RESEND_API_KEY=RESEND_API_KEY:$key,RESEND_WEBHOOK_SECRET=RESEND_WEBHOOK_SECRET:$hook");;
  indexing)
    jq -e --arg url "$APP_URL" 'any(.spec.template.spec.containers[0].env[]?; .name=="APP_ORIGIN" and .value==$url)' <<<"$initial" >/dev/null || fail "Run address first."
    settings=("--update-env-vars=LANDING_INDEXING=on");;
  *) echo "Use address, email or indexing" >&2; exit 2;;
esac

gcloud run services update "$CLOUD_RUN_SERVICE" "${scope[@]}" "${settings[@]}" --no-traffic --tag="$tag" --quiet >/dev/null 2>&1 || fail "The new revision was not created."
candidate="$(service | jq -ec --arg tag "$tag" '[.status.traffic[] | select(.tag==$tag)] | select(length==1) | .[0]')" || fail "The new revision has no address."
revision="$(jq -r .revisionName <<<"$candidate")"; url="$(jq -r .url <<<"$candidate")"
[[ "$revision" != "$previous" && "$url" =~ ^https://[a-z0-9.-]+\.run\.app$ ]] || fail "Unexpected new revision."
route() { gcloud run services update-traffic "$CLOUD_RUN_SERVICE" "${scope[@]}" "$@" --quiet >/dev/null 2>&1; }
works "$url" || { route --remove-tags="$tag" || true; fail "The new revision failed its checks. Nothing changed for visitors."; }
[[ "$(service | serving)" == "$previous" ]] || fail "The traffic changed meanwhile. Nothing was switched."
route --to-revisions="$revision=100" --remove-tags="$tag" || true
for attempt in 1 2 3 4 5 6; do
  if [[ "$(service | serving)" == "$revision" ]] && works "$PUBLIC_URL" && works "$APP_URL"; then
    echo "Active: $action ($revision)"; exit 0
  fi
  sleep "${RETRY_WAIT:-5}"
done
route --to-revisions="$previous=100" || true
[[ "$(service | serving)" == "$previous" && "$(sha "$PUBLIC_URL")" == "$release" ]] || fail "Rollback unverified. Inspect immediately."
fail "The public check failed. Restored $previous."
