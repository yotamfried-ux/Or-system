#!/bin/bash
set -euo pipefail
case "${1:-}" in fast|full|database|integration) ;; *) exit 2;; esac
export DEBIAN_FRONTEND=noninteractive NEXT_TELEMETRY_DISABLED=1

if ! command -v psql >/dev/null 2>&1 || ! dpkg -s postgresql-15-pgtap python3-openpyxl jq >/dev/null 2>&1; then
  apt-get update -qq
  apt-get install -y -qq --no-install-recommends python3-openpyxl postgresql-15 postgresql-15-pgtap libtap-parser-sourcehandler-pgtap-perl openssl jq
fi

export SESSION_SECRET="${SESSION_SECRET:-$(openssl rand -hex 32)}"
export CRON_SECRET="${CRON_SECRET:-$(openssl rand -hex 32)}"
export LEAD_HASH_SECRET="${LEAD_HASH_SECRET:-$(openssl rand -hex 32)}"
export REVIEW_DEMO_PASSWORD="${REVIEW_DEMO_PASSWORD:-$(openssl rand -hex 24)}"
export REVIEW_DEPLOYMENT=on LEADS_ENABLED=on NEXT_PUBLIC_APP_URL=http://127.0.0.1:3100

npm ci --prefer-offline --no-audit
if [[ "${SKIP_STATIC_CHECKS:-0}" != "1" ]]; then
  npm audit --audit-level=high
  npm run test:review
  npm run check:inventory
  npm run lint
  npm run typecheck
  npm test
fi
npm run build

if [[ "$1" == "database" || "$1" == "full" ]]; then
  bash scripts/verify/cluster.sh schema
fi

if [[ "$1" == "integration" || "$1" == "full" ]]; then
  [[ "${GCS_PROGRESS_BUCKET:-}" =~ ^or-review-verify-[a-z0-9-]+$ ]] || { echo 'Set a dedicated disposable GCS_PROGRESS_BUCKET'; exit 2; }
  if [[ "$1" == "integration" ]]; then
    bash scripts/verify/cluster.sh integration
    bash scripts/verify/cluster.sh gcs-e2e
    exit 0
  fi
fi

if [[ "$1" == "full" ]]; then
  if [[ ! -d "${PLAYWRIGHT_BROWSERS_PATH:-/root/.cache/ms-playwright}" ]] || ! ls "${PLAYWRIGHT_BROWSERS_PATH:-/root/.cache/ms-playwright}"/chromium* >/dev/null 2>&1; then
    ./node_modules/.bin/playwright install --with-deps chromium
  fi
  failed=0
  for stage in integration browser visual; do
    echo "Starting $stage"
    bash scripts/verify/cluster.sh "$stage" || failed=1
  done
  exit "$failed"
fi
