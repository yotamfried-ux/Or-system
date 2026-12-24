#!/usr/bin/env bash
# Resumes the scheduled mail delivery, runs it once and waits for its success. Pauses it again if that run fails.
# Prints states only, never a header or an address.
set -euo pipefail
: "${GCP_PROJECT:?}" "${GCP_REGION:?}" "${CLOUD_RUN_SERVICE:?}"
job=or-email-delivery
scope=(--project="$GCP_PROJECT" --location="$GCP_REGION")
fail() { echo "::error::$1"; exit 1; }
gcloud run services describe "$CLOUD_RUN_SERVICE" --project="$GCP_PROJECT" --region="$GCP_REGION" --format=json |
  jq -e 'any(.spec.template.spec.containers[0].env[]?; .name=="EMAIL_PROVIDER" and .value=="resend")' >/dev/null || fail "The application does not send mail yet. Run email first."
# The description also holds the authorization header, so only these fields are kept.
state() { gcloud scheduler jobs describe "$job" "${scope[@]}" --format=json 2>/dev/null | jq -ec '{state,last:(.lastAttemptTime//""),code:(.status.code//0)}'; }
before="$(state)" || fail "The job cannot be read."
# Only the refusal's status and permission name are printed: the full text can name an account.
reason() { grep -oE '\b(PERMISSION_DENIED|NOT_FOUND|FAILED_PRECONDITION|INVALID_ARGUMENT|UNAVAILABLE)\b|cloudscheduler\.[a-z]+\.[a-zA-Z]+' <<<"$1" | grep -v 'googleapis' | sort -u | paste -sd' ' || true; }
if ! refusal="$(gcloud scheduler jobs resume "$job" "${scope[@]}" --quiet 2>&1 >/dev/null)"; then
  fail "The job was not resumed. $(reason "$refusal")"
fi
gcloud scheduler jobs run "$job" "${scope[@]}" --quiet >/dev/null 2>&1 || true
for _ in $(seq 1 "${ATTEMPTS:-24}"); do
  sleep "${RETRY_WAIT:-5}"
  now="$(state)" || continue
  if jq -e --argjson before "$before" '.state=="ENABLED" and .last!="" and .last!=$before.last and .code==0' <<<"$now" >/dev/null; then
    echo "Active: $job"; exit 0
  fi
done
gcloud scheduler jobs pause "$job" "${scope[@]}" --quiet >/dev/null 2>&1 || fail "The run failed and the job could not be paused. Inspect immediately."
fail "The run did not succeed. The job is paused again."
