#!/usr/bin/env bash
# Custom domain for the application.
#   domain-setup.sh records   print the DNS records the domain owner has to add (these are public values)
#   domain-setup.sh connect   after the records exist: prove ownership and map the address
# Needs ROOT_DOMAIN, HOST (the domain itself or a subdomain of it), GCP_PROJECT, GCP_REGION, CLOUD_RUN_SERVICE and SITE_TOKEN (an access
# token with the siteverification scope). The mail records are shown in the owner's Resend account: the stored key can
# only send. Never prints a key, a token or an API error body.
set -uo pipefail
: "${GCP_PROJECT:?}" "${GCP_REGION:?}" "${CLOUD_RUN_SERVICE:?}" "${SITE_TOKEN:?}"
action="${1:-}"
[[ "$action" == records || "$action" == connect ]] || { echo "Use records or connect" >&2; exit 2; }
label='[a-z0-9]([a-z0-9-]*[a-z0-9])?'
[[ "${ROOT_DOMAIN:-}" =~ ^$label(\.$label)+$ ]] || { echo "Invalid domain" >&2; exit 2; }
[[ "${HOST:-}" =~ ^$label(\.$label)+$ && ( "$HOST" == "$ROOT_DOMAIN" || "$HOST" == *".$ROOT_DOMAIN" ) ]] || { echo "HOST must be the domain or a subdomain of it" >&2; exit 2; }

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
reason() { jq -r '(.error.details[]?.reason? // empty), (.error.status? // empty)' "$work/body" 2>/dev/null | grep -Em1 '^[A-Za-z_]+$' || echo "no reason given"; }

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

mapping() { gcloud beta run domain-mappings describe --domain="$HOST" --region="$GCP_REGION" --project="$GCP_PROJECT" --format=json 2>/dev/null; }
address() {
  local status target
  status="$(call POST "$google/webResource?verificationMethod=DNS_TXT" "$SITE_TOKEN" "$site")"
  [[ "$status" == 200 ]] || { problem "Google cannot see the ownership record yet ($status, $(reason))."; return; }
  echo "Google: ownership confirmed"
  target="$(mapping | jq -r '.spec.routeName // empty')"
  if [[ -z "$target" ]]; then
    gcloud beta run domain-mappings create --service="$CLOUD_RUN_SERVICE" --domain="$HOST" --region="$GCP_REGION" --project="$GCP_PROJECT" --quiet >/dev/null 2>"$work/why" ||
      { problem "The address could not be mapped to the service ($(grep -oEm1 '[A-Z]+_[A-Z_]+' "$work/why" || echo "no reason given"))."; return; }
  elif [[ "$target" != "$CLOUD_RUN_SERVICE" ]]; then problem "The address already points to another service."; return
  fi
  mapping | jq -r '(.status.resourceRecords[]? | "Expected DNS: \(.type) \(.name) \(.rrdata)"), (.status.conditions[]? | "Mapping \(.type): \(.status) \(.reason // "")")'
}

if [[ "$action" == records ]]; then
  if [[ "$HOST" == "$ROOT_DOMAIN" ]]; then
    # A registered domain cannot be a CNAME: these are the fixed Cloud Run addresses, and "connect" prints them again.
    for n in 32 34 36 38; do echo "A | @ | 216.239.$n.21"; done
    for n in 32 34 36 38; do echo "AAAA | @ | 2001:4860:4802:$n::15"; done
  else
    echo "CNAME | ${HOST%".$ROOT_DOMAIN"} | ghs.googlehosted.com"
  fi
  ownership_code
else
  address
fi
exit "$failed"
