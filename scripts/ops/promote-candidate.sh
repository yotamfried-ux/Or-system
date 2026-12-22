#!/usr/bin/env bash
# Run only after the deployment workflow's verification and migration gates.
set -euo pipefail
[[ "$GITHUB_REF" == refs/heads/main && "$GITHUB_SHA" =~ ^[a-f0-9]{40}$ ]]
[[ "$DIGEST" =~ ^sha256:[0-9a-f]{64}$ && "$DEPLOY_IMAGE" == "$AR_REPO/or-system@$DIGEST" ]]
[[ "$GITHUB_RUN_ID" =~ ^[0-9]+$ && "$GITHUB_RUN_ATTEMPT" =~ ^[0-9]+$ ]]
[[ "${EXPECTED_LANDING:-}" =~ ^(withdrawn|[1-9][0-9]*)-[a-f0-9]{64}$ ]]
tag="cand-${GITHUB_SHA:0:12}-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
scope=(--project="$GCP_PROJECT" --region="$GCP_REGION")
service() {
  gcloud run services describe "$CLOUD_RUN_SERVICE" "${scope[@]}" --format=json
}
serving() {
  jq -er '[.status.traffic[] | select(.percent > 0)] |
    select(length==1 and .[0].percent==100) | .[0].revisionName | select(length>0)'
}
assert_current() {
  local latest
  latest="$(gh api "repos/$GITHUB_REPOSITORY/commits/main" --jq .sha)"
  [[ "$latest" == "$GITHUB_SHA" ]] || { echo 'Release superseded' >&2; exit 1; }
}
health() {
  local response
  response="$(curl --connect-timeout 5 --max-time 12 -fsS "$1/api/v1/health?ready=1")" &&
    jq -e --arg sha "$2" '.releaseSha==$sha and .status=="ok" and .database=="ok"' <<<"$response" >/dev/null
}
assert_current
initial="$(service)"
previous="$(serving <<<"$initial")" || { echo "Expected one serving revision at 100%" >&2; exit 1; }
[[ "$PUBLIC_URL" =~ ^https://[a-z0-9.-]+\.run\.app$ ]]
jq -e --arg tag "$tag" 'all(.status.traffic[]; .tag!=$tag)' <<<"$initial" >/dev/null
previous_sha="$(gcloud run revisions describe "$previous" "${scope[@]}" --format='value(metadata.labels.commit-sha)')"
[[ "$previous_sha" =~ ^[a-f0-9]{40}$ && "$previous_sha" == "$LIVE_SHA" ]]
health "$PUBLIC_URL" "$previous_sha"
gcloud run deploy "$CLOUD_RUN_SERVICE" "${scope[@]}" --image="$DEPLOY_IMAGE" --no-traffic \
  --tag="$tag" --update-env-vars="RELEASE_SHA=$GITHUB_SHA" --labels="commit-sha=$GITHUB_SHA" --quiet

tagged() {
  jq -ec --arg tag "$tag" '[.status.traffic[] | select(.tag==$tag)] |
    select(length==1 and ((.[0].percent // 0)==0)) | .[0] | {revisionName,url}'
}
snapshot="$(service)"
[[ "$(serving <<<"$snapshot")" == "$previous" ]]
candidate="$(tagged <<<"$snapshot")" || { echo "Expected a unique zero-traffic candidate tag" >&2; exit 1; }
revision="$(jq -er '.revisionName' <<<"$candidate")"
url="$(jq -er '.url' <<<"$candidate")"
[[ "$revision" == "$CLOUD_RUN_SERVICE"-* && "$revision" != "$previous" && "$url" =~ ^https://[a-z0-9.-]+\.run\.app$ ]]
# Cloud Run resolves an OCI image index (e.g. BuildKit + attestation manifest)
# to its linux/amd64 child manifest digest in spec.containers[0].image.
repo_ref="${DEPLOY_IMAGE%@*}"
expected_images=("$DEPLOY_IMAGE")
if command -v docker >/dev/null 2>&1; then
  amd64_digest="$(docker buildx imagetools inspect "$DEPLOY_IMAGE" --raw 2>/dev/null |
    jq -r '(.manifests // [])[] | select(.platform.os=="linux" and .platform.architecture=="amd64") | .digest' 2>/dev/null |
    head -n 1 || true)"
  if [[ "$amd64_digest" =~ ^sha256:[a-f0-9]{64}$ ]]; then
    expected_images+=("${repo_ref}@${amd64_digest}")
  fi
fi
expected_json="$(printf '%s\n' "${expected_images[@]}" | jq -R . | jq -s .)"
gcloud run revisions describe "$revision" "${scope[@]}" --format=json |
  jq -e --arg sha "$GITHUB_SHA" --argjson images "$expected_json" --arg service "$CLOUD_RUN_SERVICE" '
    .metadata.labels."commit-sha"==$sha and .metadata.labels."serving.knative.dev/service"==$service and
    (.spec.containers[0].image as $img | any($images[]; . == $img)) and any(.status.conditions[]; .type=="Ready" and .status=="True")' >/dev/null
check_code() {
  local code
  code="$(curl --connect-timeout 5 --max-time 12 -sS -o /dev/null -w '%{http_code}' "$url$1")"
  echo "Candidate $1 returned $code (expected $2)"
  [[ "$code" == "$2" ]]
}
check_text() {
  local html
  html="$(curl --connect-timeout 5 --max-time 12 -fsS "$url$1")"
  [[ -n "$2" && "$html" == *"$2"* ]]
}
check_code /api/v1/health 200
check_code '/api/v1/health?ready=1' 200
check_code / 200
check_code /login 200
check_code /coach 307
check_code /review 404
check_code /api/internal/jobs 401
curl --connect-timeout 5 --max-time 12 -fsS "$url/api/v1/health" |
  jq -e --arg sha "$GITHUB_SHA" '.releaseSha==$sha' >/dev/null
health "$url" "$GITHUB_SHA"
curl --connect-timeout 5 --max-time 12 -fsS "$url/" |
  python3 scripts/ops/landing-smoke.py --check "$EXPECTED_LANDING"
check_text /login "כניסה לחשבון"
assert_current
snapshot="$(service)"
[[ "$(serving <<<"$snapshot")" == "$previous" && "$(tagged <<<"$snapshot")" == "$candidate" ]]
route_to() {
  gcloud run services update-traffic "$CLOUD_RUN_SERVICE" "${scope[@]}" --to-revisions="$1=100" "${@:2}" --quiet
}
verify_live() {
  local current attempt
  for attempt in 1 2 3; do
    current="$(service | serving)" && [[ "$current" == "$1" ]] && health "$PUBLIC_URL" "$2" && return 0
    if [[ "$attempt" != 3 ]]; then sleep 3; fi
  done
  return 1
}
# A lost update response can mean the traffic change was already applied.
if ! route_to "$revision" --remove-tags="$tag" || ! verify_live "$revision" "$GITHUB_SHA"; then
  current="$(service | serving)" || { echo 'Unknown traffic distribution. Inspect immediately.' >&2; exit 1; }
  if [[ "$current" == "$revision" ]]; then
    echo "Public verification failed. Restoring $previous." >&2
    route_to "$previous"
    verify_live "$previous" "$previous_sha" || { echo 'Rollback unverified. Inspect immediately.' >&2; exit 1; }
    echo "Restored and verified $previous." >&2
  elif [[ "$current" != "$previous" ]]; then
    echo 'Traffic changed independently. Inspect immediately.' >&2
  fi
  exit 1
fi
{
  echo "### Production Deployment Verified"
  printf -- '- Source SHA: `%s`\n- Image: `%s`\n- Revision: `%s`\n' "$GITHUB_SHA" "$DEPLOY_IMAGE" "$revision"
  printf -- '- Cloud Build Integration ID: `%s`\n- URL: %s\n' "$INTEGRATION_ID" "$PUBLIC_URL"
} >>"$GITHUB_STEP_SUMMARY"
