#!/usr/bin/env bash
set -euo pipefail
export GCP_PROJECT=example-tests GCP_REGION=us-central1 PUBLIC_URL=https://service-test.run.app
export CRON_SECRET_VALUE=testing-header-canary
gcloud() {
  [[ -z "${CRON_SECRET_VALUE:-}" && "$*" != *testing-header-canary* ]] || return 3
  case "$1 $2 $3" in
    "run services describe")
      if [[ "$CASE" == wrong-target ]]; then echo '{"status":{"url":"https://other.run.app"}}'
      else echo '{"status":{"url":"https://service-test.run.app"}}'; fi
      ;;
    "scheduler jobs list")
      [[ "$CASE" != denied ]] || return 1
      echo projects/example-tests/locations/us-central1/jobs/or-engagement
      ;;
    "scheduler jobs create"|"scheduler jobs update")
      local flag file option
      if [[ "$5" == or-engagement ]]; then [[ "$3" == update ]] || return 4; flag=--update-headers
      else [[ "$3" == create ]] || return 5; flag=--headers; fi
      for option in "$@"; do
        if [[ "$option" == --flags-file=* ]]; then file="${option#*=}"; fi
      done
      [[ "$(stat -c '%a' "$file")" == 600 ]] || return 6
      jq -e --arg flag "$flag" '.[$flag].Authorization=="Bearer testing-header-canary"' "$file" || return 7
      [[ " $* " == *" --http-method=POST "* && " $* " == *" --max-retry-attempts=3 "* &&
         " $* " == *" --min-backoff=10s "* && " $* " == *" --max-backoff=300s "* ]] || return 8
      echo testing-header-canary
      echo testing-header-canary >&2
      [[ "$CASE" != failed ]] || return 1
      ;;
    *) return 9;;
  esac
}
source scripts/ops/setup-cloud-scheduler.sh "$@"
