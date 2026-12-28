#!/usr/bin/env bash
# Run only after the deployment workflow's verification and migration gates.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/platform-image.sh"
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
recorded_image="$(platform_image "$DEPLOY_IMAGE")"
initial="$(service)"
previous="$(serving <<<"$initial")" || { echo "Expected one serving revision at 100%" >&2; exit 1; }
[[ "$PUBLIC_URL" =~ ^https://[a-z0-9.-]+\.run\.app$ ]]
jq -e --arg tag "$tag" 'all(.status.traffic[]; .tag!=$tag)' <<<"$initial" >/dev/null
previous_sha="$(gcloud run revisions describe "$previous" "${scope[@]}" --format='value(metadata.labels.commit-sha)')"
[[ "$previous_sha" =~ ^[a-f0-9]{40}$ && "$previous_sha" == "$LIVE_SHA" ]]
health "$PUBLIC_URL" "$previous_sha"
# Connection budget (docs/evidence/cloud-gaps-findings.md, 2026-12-27): db-f1-micro allows 22 client
# connections. 2 revisions x 3 instances x 2 connections = 12 for production; keep both pinned here.
# Narrow runtime SA (2026-12-28): keep pinned here so deployments do not fall back to default compute.
gcloud run deploy "$CLOUD_RUN_SERVICE" "${scope[@]}" --image="$DEPLOY_IMAGE" --no-traffic \
  --service-account="${RUNTIME_SERVICE_ACCOUNT:-or-system-runtime@$GCP_PROJECT.iam.gserviceaccount.com}" \
  --max-instances="${RUNTIME_MAX_INSTANCES:-3}" \
  --tag="$tag" --update-env-vars="RELEASE_SHA=$GITHUB_SHA,PG_POOL_MAX=${RUNTIME_PG_POOL_MAX:-2}" \
  --labels="commit-sha=$GITHUB_SHA" --quiet

tagged() {
  jq -ec --arg tag "$tag" '[.status.traffic[] | select(.tag==$tag)] |
    select(length==1 and ((.[0].percent // 0)==0)) | .[0] | {revisionName,url}'
}
snapshot="$(service)"
[[ "$(serving <<<"$snapshot")" == "$previous" ]] || { echo "Serving revision is no longer $previous alone" >&2; exit 1; }
candidate="$(tagged <<<"$snapshot")" || { echo "Expected a unique zero-traffic candidate tag" >&2; exit 1; }
revision="$(jq -er '.revisionName' <<<"$candidate")"
url="$(jq -er '.url' <<<"$candidate")"
[[ "$revision" == "$CLOUD_RUN_SERVICE"-* && "$revision" != "$previous" && "$url" =~ ^https://[a-z0-9.-]+\.run\.app$ ]] ||
  { echo "Unexpected candidate revision or URL: $revision $url" >&2; exit 1; }
# Name each identity check, so a refusal says which value differed. These fields hold no secrets.
describe_revision() {
  gcloud run revisions describe "$revision" "${scope[@]}" --format=json |
    jq -c --arg sha "$GITHUB_SHA" --arg image "$recorded_image" --arg service "$CLOUD_RUN_SERVICE" '{
      checks:{commit:(.metadata.labels."commit-sha"==$sha),
        service:(.metadata.labels."serving.knative.dev/service"==$service),
        image:(.spec.containers[0].image==$image),
        ready:any(.status.conditions[]?; .type=="Ready" and .status=="True")},
      observed:{commit:.metadata.labels."commit-sha",service:.metadata.labels."serving.knative.dev/service",
        images:[.spec.containers[]?.image],digest:.status.imageDigest,
        conditions:[.status.conditions[]? | {type,status,reason}]}}'
}
for attempt in $(seq 1 "${READY_ATTEMPTS:-12}"); do
  identity="$(describe_revision)"
  if jq -e '.checks | all' <<<"$identity" >/dev/null; then break; fi
  # Only readiness can change after the revision exists.
  if ! jq -e '.checks | .commit and .service and .image' <<<"$identity" >/dev/null ||
     [[ "$attempt" == "${READY_ATTEMPTS:-12}" ]]; then
    echo "Candidate identity refused: $identity" >&2; exit 1
  fi
  sleep 5
done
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
# A candidate address left by a failed release keeps an old version of the application reachable, on the live
# database, by anyone who has the link. Close them all. The revisions stay, so a rollback still works.
stale() { service | jq -r '[.status.traffic[] | select((.percent // 0)==0) | .tag // empty | select(startswith("cand-"))] | join(",")'; }
leftover="$(stale)" || leftover=unknown
if [[ "$leftover" =~ ^cand-[a-z0-9,-]+$ ]]; then
  gcloud run services update-traffic "$CLOUD_RUN_SERVICE" "${scope[@]}" --remove-tags="$leftover" --quiet || true
  leftover="$(stale)" || leftover=unknown
fi
[[ -z "$leftover" ]] || echo "::warning::Old candidate addresses are still open: $leftover"
{
  echo "### Production Deployment Verified"
  printf -- '- Source SHA: `%s`\n- Image: `%s`\n- Revision: `%s`\n' "$GITHUB_SHA" "$DEPLOY_IMAGE" "$revision"
  printf -- '- Cloud Build Integration ID: `%s`\n- URL: %s\n' "$INTEGRATION_ID" "$PUBLIC_URL"
} >>"$GITHUB_STEP_SUMMARY"
