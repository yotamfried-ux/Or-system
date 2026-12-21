#!/usr/bin/env bash
# Print a plan without authenticating. Apply only under an approved change.
set -euo pipefail
set +x
umask 077
mode="${1:---plan}"
[[ $# -le 1 && ( "$mode" == --plan || "$mode" == --apply ) ]] || exit 2
GCP_PROJECT="${GCP_PROJECT:-or-review-client}"
GCP_REGION="${GCP_REGION:-us-central1}"
PUBLIC_URL="${PUBLIC_URL:-https://or-system-127461815212.us-central1.run.app}"
TIMEZONE="${TIMEZONE:-Asia/Jerusalem}"
[[ "$PUBLIC_URL" =~ ^https://[a-z0-9-]+(\.[a-z0-9-]+)*\.run\.app$ ]] || exit 2
[[ "$GCP_PROJECT" =~ ^[a-z][a-z0-9-]+$ && "$GCP_REGION" =~ ^[a-z0-9-]+$ ]] || exit 2
scope=(--project="$GCP_PROJECT" --location="$GCP_REGION")
if [[ "$mode" == --apply ]]; then
  # Do not forward a caller-provided secret to child processes or include it in argv.
  credential="${CRON_SECRET_VALUE:-}"
  unset CRON_SECRET_VALUE
  configured="$(gcloud run services describe "${CLOUD_RUN_SERVICE:-or-system}" --project="$GCP_PROJECT" \
    --region="$GCP_REGION" --format=json | jq -e --arg url "$PUBLIC_URL" '
      .status.url==$url or ((.metadata.annotations["run.googleapis.com/urls"] // "[]") | fromjson | index($url)!=null)')"
  [[ "$configured" == true ]] || exit 1
  # A listing failure must never be mistaken for an empty project.
  inventory="$(gcloud scheduler jobs list "${scope[@]}" --format='value(name)')"
  if [[ -z "$credential" ]]; then
    credential="$(gcloud secrets versions access latest --secret=CRON_SECRET --project="$GCP_PROJECT")"
  fi
  [[ -n "$credential" && "$credential" != *[[:space:]]* ]] || exit 2
  flags="$(mktemp)"
  trap 'rm -f -- "$flags"' EXIT
fi

schedule_job() {
  local name="$1" schedule="$2" job="$3" operation=create header_flag=--headers
  local uri="${PUBLIC_URL}/api/internal/jobs?job=${job}"
  if [[ "$mode" == --plan ]]; then
    printf '%s\t%s\t%s\t%s\tPOST\t%s\n' "$GCP_PROJECT" "$name" "$TIMEZONE" "$schedule" "$uri"
    return
  fi
  if grep -Fxq "projects/$GCP_PROJECT/locations/$GCP_REGION/jobs/$name" <<<"$inventory" ||
     grep -Fxq "$name" <<<"$inventory"; then
    operation=update
    header_flag=--update-headers
  fi
  printf '%s' "$credential" | jq -Rs --arg flag "$header_flag" '{($flag):{"Authorization":("Bearer "+.)}}' >"$flags"
  # The service can echo configured headers. Suppress both streams and use a
  # static error message so a parser failure cannot disclose header contents.
  if ! gcloud scheduler jobs "$operation" http "$name" "${scope[@]}" \
    --schedule="$schedule" --time-zone="$TIMEZONE" --uri="$uri" --http-method=POST \
    --flags-file="$flags" --attempt-deadline=120s --max-retry-attempts=3 \
    --min-backoff=10s --max-backoff=300s --quiet >/dev/null 2>&1; then
    echo "Scheduler $operation failed for $name" >&2
    exit 1
  fi
  echo "Scheduler $operation succeeded for $name"
}

schedule_job "or-email-delivery" "*/5 * * * *" "email_delivery"
schedule_job "or-engagement" "*/10 * * * *" "engagement"
# Several bounded batches per day also recover from DST and missed invocations.
schedule_job "or-membership" "15 * * * *" "membership"
schedule_job "or-retention" "30 3 * * *" "retention"
schedule_job "or-media-deletion" "0 * * * *" "media_deletion"
schedule_job "or-export-purge" "*/10 * * * *" "export_purge"
