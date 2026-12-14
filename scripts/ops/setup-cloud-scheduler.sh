#!/usr/bin/env bash
# Parameterized Cloud Scheduler provisioning for Momentus (/api/internal/jobs).
# Requires explicit approval before enabling cloudscheduler.googleapis.com (~$0.10/mo per job beyond 3 free jobs).
set -euo pipefail

GCP_PROJECT="${GCP_PROJECT:-or-review-client}"
GCP_REGION="${GCP_REGION:-us-central1}"
PUBLIC_URL="${PUBLIC_URL:-https://or-system-127461815212.us-central1.run.app}"
TIMEZONE="${TIMEZONE:-Asia/Jerusalem}"
CRON_SECRET_VALUE="${CRON_SECRET_VALUE:-$(gcloud secrets versions access latest --secret=CRON_SECRET --project="$GCP_PROJECT")}"

# Enable API only when explicitly authorized:
# gcloud services enable cloudscheduler.googleapis.com --project="$GCP_PROJECT"

create_or_update_job() {
  local name="$1" schedule="$2" job="$3"
  local uri="${PUBLIC_URL}/api/internal/jobs?job=${job}"
  if gcloud scheduler jobs describe "$name" --project="$GCP_PROJECT" --location="$GCP_REGION" >/dev/null 2>&1; then
    gcloud scheduler jobs update http "$name" \
      --project="$GCP_PROJECT" \
      --location="$GCP_REGION" \
      --schedule="$schedule" \
      --time-zone="$TIMEZONE" \
      --uri="$uri" \
      --http-method=POST \
      --update-headers="Authorization=Bearer ${CRON_SECRET_VALUE}" \
      --attempt-deadline=120s \
      --max-retry-attempts=3 \
      --min-backoff=10s \
      --max-backoff=300s \
      --quiet
  else
    gcloud scheduler jobs create http "$name" \
      --project="$GCP_PROJECT" \
      --location="$GCP_REGION" \
      --schedule="$schedule" \
      --time-zone="$TIMEZONE" \
      --uri="$uri" \
      --http-method=POST \
      --headers="Authorization=Bearer ${CRON_SECRET_VALUE}" \
      --attempt-deadline=120s \
      --max-retry-attempts=3 \
      --min-backoff=10s \
      --max-backoff=300s \
      --quiet
  fi
}

create_or_update_job "or-email-delivery" "*/5 * * * *" "email_delivery"
create_or_update_job "or-engagement" "0 7 * * *" "engagement"
create_or_update_job "or-membership" "15 2 * * *" "membership"
create_or_update_job "or-retention" "30 3 * * *" "retention"
create_or_update_job "or-media-deletion" "0 * * * *" "media_deletion"
create_or_update_job "or-export-purge" "45 * * * *" "export_purge"
