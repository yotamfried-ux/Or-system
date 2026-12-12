#!/bin/bash
set -euo pipefail
case "${1:-}" in fast|full|database) ;; *) exit 2;; esac
export DEBIAN_FRONTEND=noninteractive NEXT_TELEMETRY_DISABLED=1
apt-get update -qq
apt-get install -y -qq python3-openpyxl postgresql-15 postgresql-15-pgtap libtap-parser-sourcehandler-pgtap-perl openssl
export SESSION_SECRET="$(openssl rand -hex 32)" CRON_SECRET="$(openssl rand -hex 32)" LEAD_HASH_SECRET="$(openssl rand -hex 32)"
export REVIEW_DEMO_PASSWORD="$(openssl rand -hex 24)" REVIEW_DEPLOYMENT=on LEADS_ENABLED=on NEXT_PUBLIC_APP_URL=http://127.0.0.1:3100
npm ci
npm audit --audit-level=high
npm run test:review
npm run check:inventory
npm run typecheck
npm test
npm run build
if [[ "$1" != fast ]]; then bash scripts/verify/cluster.sh schema; fi
if [[ "$1" = full ]]; then
  [[ "${GCS_PROGRESS_BUCKET:-}" =~ ^or-review-verify-[a-z0-9-]+$ ]] || { echo 'Set a dedicated disposable GCS_PROGRESS_BUCKET'; exit 2; }
  ./node_modules/.bin/playwright install --with-deps chromium
  failed=0
  for stage in integration browser visual; do
    echo "Starting $stage"
    bash scripts/verify/cluster.sh "$stage" || failed=1
  done
  exit "$failed"
fi
