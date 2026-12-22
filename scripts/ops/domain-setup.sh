#!/usr/bin/env bash
# Custom domain for the application and its email.
#   domain-setup.sh records   print the DNS records the domain owner has to add (these are public values)
#   domain-setup.sh connect   after the records exist: prove ownership, map the address, ask Resend to check
# Needs ROOT_DOMAIN, HOST (a subdomain of it), GCP_PROJECT, GCP_REGION, CLOUD_RUN_SERVICE and SITE_TOKEN (an access
# token with the siteverification scope). Never prints a key, a token or an API error body.
set -uo pipefail
: "${GCP_PROJECT:?}" "${GCP_REGION:?}" "${CLOUD_RUN_SERVICE:?}" "${SITE_TOKEN:?}"
action="${1:-}"
[[ "$action" == records || "$action" == connect ]] || { echo "Use records or connect" >&2; exit 2; }
label='[a-z0-9]([a-z0-9-]*[a-z0-9])?'
[[ "${ROOT_DOMAIN:-}" =~ ^$label(\.$label)+$ ]] || { echo "Invalid domain" >&2; exit 2; }
[[ "${HOST:-}" =~ ^$label(\.$label)+$ && "$HOST" == *".$ROOT_DOMAIN" ]] || { echo "HOST must be a subdomain of the domain" >&2; exit 2; }

work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT
failed=0
problem() { echo "::warning::$1"; failed=1; }

# method, url, bearer, [json]. The body goes to $work/body, the status to stdout. The bearer is not an argument of curl.
call() {
  local data=()
  [[ -z "${4:-}" ]] || data=(--data "$4")
  printf 'header = "Authorization: Bearer %s"\n' "$3" |
    curl --config - --max-time 30 -sS -o "$work/body" -w '%{http_code}' -X "$1" -H 'Content-Type: application/json' "${data[@]}" "$2" || echo 000
}
reason() { jq -r '(.error.details[]?.reason? // empty), (.error.status? // empty), (.name? // empty)' "$work/body" 2>/dev/null | grep -Em1 '^[A-Za-z_]+$' || echo "no reason given"; }

google=https://www.googleapis.com/siteVerification/v1
site="$(jq -nc --arg d "$ROOT_DOMAIN" '{site:{type:"INET_DOMAIN",identifier:$d}}')"
ownership_code() {
  local status
  status="$(call POST "$google/token" "$SITE_TOKEN" "$(jq -c '. + {verificationMethod:"DNS_TXT"}' <<<"$site")")"
  if [[ "$status" == 403 && "$(reason)" == SERVICE_DISABLED ]]; then
    gcloud services enable siteverification.googleapis.com --project="$GCP_PROJECT" --quiet >/dev/null 2>&1 || { problem "Google: the verification API is off and this account cannot turn it on."; return; }
    sleep "${ENABLE_WAIT:-45}"
    status="$(call POST "$google/token" "$SITE_TOKEN" "$(jq -c '. + {verificationMethod:"DNS_TXT"}' <<<"$site")")"
  fi
  [[ "$status" == 200 ]] || { problem "Google did not give a verification code ($status, $(reason))."; return; }
  jq -r '"TXT | @ | \(.token)"' "$work/body"
}

resend=https://api.resend.com
resend_domain() { # prints the id; creates the domain only for `records`
  local status id
  status="$(call GET "$resend/domains" "$RESEND_KEY")"
  [[ "$status" == 200 ]] || { echo "Resend refused the stored key ($status, $(reason))." >&2; return 1; }
  id="$(jq -r --arg h "$HOST" '[.data[]? | select(.name==$h) | .id][0] // empty' "$work/body")"
  if [[ -z "$id" && "$action" == records ]]; then
    status="$(call POST "$resend/domains" "$RESEND_KEY" "$(jq -nc --arg h "$HOST" '{name:$h,region:"eu-west-1"}')")"
    [[ "$status" == 200 || "$status" == 201 ]] || { echo "Resend did not add the domain ($status, $(reason))." >&2; return 1; }
    id="$(jq -r '.id // empty' "$work/body")"
  fi
  [[ "$id" =~ ^[0-9a-f-]{36}$ ]] || { echo "The domain is not in Resend." >&2; return 1; }
  echo "$id"
}
key() { gcloud secrets versions access latest --secret=RESEND_API_KEY --project="$GCP_PROJECT" 2>/dev/null; }
mail() {
  local id status
  RESEND_KEY="$(key)" || { problem "The stored Resend key cannot be read."; return; }
  [[ "$RESEND_KEY" =~ ^re_[A-Za-z0-9_]+$ ]] || { problem "The stored Resend key is not valid."; return; }
  id="$(resend_domain 2>"$work/why")" || { problem "$(cat "$work/why")"; return; }
  if [[ "$action" == connect ]]; then
    status="$(call POST "$resend/domains/$id/verify" "$RESEND_KEY")"
    [[ "$status" == 200 ]] || { problem "Resend did not start the check ($status, $(reason))."; return; }
    sleep "${VERIFY_WAIT:-20}"
  fi
  status="$(call GET "$resend/domains/$id" "$RESEND_KEY")"
  [[ "$status" == 200 ]] || { problem "Resend did not return the records ($status, $(reason))."; return; }
  if [[ "$action" == connect ]]; then
    jq -r '"Resend: \(.status)", (.records[]? | "  \(.type) \(.name): \(.status)")' "$work/body"
  else
    # Resend names records relative to the registered root domain or in full. Print them relative to the root.
    jq -r --arg root ".$ROOT_DOMAIN" '.records[]? | "\(.type) | \(.name | rtrimstr($root)) | \(.value)\(if .priority then " | priority \(.priority)" else "" end)"' "$work/body"
  fi
}

mapping() { gcloud beta run domain-mappings describe --domain="$HOST" --region="$GCP_REGION" --project="$GCP_PROJECT" --format=json 2>/dev/null; }
address() {
  local status target
  status="$(call POST "$google/webResource?verificationMethod=DNS_TXT" "$SITE_TOKEN" "$site")"
  [[ "$status" == 200 ]] || { problem "Google cannot see the ownership record yet ($status, $(reason))."; return; }
  echo "Google: ownership confirmed"
  target="$(mapping | jq -r '.spec.routeName // empty')"
  if [[ -z "$target" ]]; then
    gcloud beta run domain-mappings create --service="$CLOUD_RUN_SERVICE" --domain="$HOST" --region="$GCP_REGION" --project="$GCP_PROJECT" --quiet >/dev/null 2>&1 ||
      { problem "The address could not be mapped to the service."; return; }
  elif [[ "$target" != "$CLOUD_RUN_SERVICE" ]]; then problem "The address already points to another service."; return
  fi
  mapping | jq -r '(.status.resourceRecords[]? | "Expected DNS: \(.type) \(.name) \(.rrdata)"), (.status.conditions[]? | "Mapping \(.type): \(.status) \(.reason // "")")'
}

if [[ "$action" == records ]]; then
  echo "CNAME | ${HOST%".$ROOT_DOMAIN"} | ghs.googlehosted.com"
  ownership_code
else
  address
fi
mail
exit "$failed"
