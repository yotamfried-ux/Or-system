#!/usr/bin/env bash
# Parameterized Cloud Monitoring notification channel & alert policies for Momentus (free tier).
set -euo pipefail

GCP_PROJECT="${GCP_PROJECT:-or-review-client}"
ALERT_EMAIL="${ALERT_EMAIL:-yotam.fried@gmail.com}"
CLOUD_RUN_SERVICE="${CLOUD_RUN_SERVICE:-or-system}"

CHANNEL_ID="$(gcloud beta monitoring channels list --project="$GCP_PROJECT" --filter="displayName='Momentus Ops Email'" --format='value(name)' | head -n 1 || true)"
if [ -z "$CHANNEL_ID" ]; then
  CHANNEL_ID="$(gcloud beta monitoring channels create \
    --project="$GCP_PROJECT" \
    --display-name="Momentus Ops Email" \
    --type=email \
    --channel-labels="email_address=${ALERT_EMAIL}" \
    --format='value(name)')"
fi
echo "Notification channel: $CHANNEL_ID"

create_policy() {
  local display="$1" filter="$2" threshold="$3" duration="$4" comparison="$5"
  local existing
  existing="$(gcloud monitoring policies list --project="$GCP_PROJECT" --filter="displayName='${display}'" --format='value(name)' | head -n 1 || true)"
  if [ -n "$existing" ]; then
    echo "Policy already exists: $display ($existing)"
    return 0
  fi
  local tmp
  tmp="$(mktemp)"
  cat > "$tmp" <<JSON
{
  "displayName": "${display}",
  "combiner": "OR",
  "conditions": [{
    "displayName": "${display}",
    "conditionThreshold": {
      "filter": "${filter}",
      "comparison": "${comparison}",
      "thresholdValue": ${threshold},
      "duration": "${duration}",
      "aggregations": [{
        "alignmentPeriod": "60s",
        "perSeriesAligner": "ALIGN_RATE"
      }]
    }
  }],
  "notificationChannels": ["${CHANNEL_ID}"],
  "enabled": true
}
JSON
  gcloud monitoring policies create --project="$GCP_PROJECT" --policy-from-file="$tmp" --quiet
  rm -f "$tmp"
}

create_policy "Momentus Cloud Run 5xx Errors" "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"${CLOUD_RUN_SERVICE}\" AND metric.type=\"run.googleapis.com/request_count\" AND metric.labels.response_code_class=\"5xx\"" 0.05 "120s" "COMPARISON_GT"
create_policy "Momentus Uptime Check Failed" "resource.type=\"uptime_url\" AND metric.type=\"monitoring.googleapis.com/uptime_check/check_passed\"" 1 "120s" "COMPARISON_LT"
