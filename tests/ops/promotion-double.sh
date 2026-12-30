#!/usr/bin/env bash
# No network, authentication, container runtime, or cloud API. Bash functions
# replace the clients in the same interpreter as the release script.
set -euo pipefail
export GITHUB_REF=refs/heads/main GITHUB_REPOSITORY=synthetic/fixture GITHUB_RUN_ID=7 GITHUB_RUN_ATTEMPT=1
export GITHUB_SHA=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
old=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
export LIVE_SHA="$old"
export GCP_PROJECT=fixture GCP_REGION=test CLOUD_RUN_SERVICE=fixture AR_REPO=example.invalid/synthetic
amd64="sha256:$(printf '%064d' 1)"
arch=amd64
if [[ "$CASE" == other-platform ]]; then arch=arm64; fi
index="$(jq -nc --arg amd64 "$amd64" --arg arch "$arch" '{manifests:[{digest:$amd64,platform:{os:"linux",architecture:$arch}},
  {digest:("sha256:"+"2"*64),platform:{os:"unknown",architecture:"unknown"}}]}')"
if [[ "$CASE" == single-image ]]; then index='{"config":{}}'; fi
export DIGEST="sha256:$(printf '%s' "$index" | sha256sum | cut -d' ' -f1)" PUBLIC_URL=https://fixture.run.app INTEGRATION_ID=synthetic
export DEPLOY_IMAGE="$AR_REPO/or-system@$DIGEST"
if [[ "$CASE" == wrong-input ]]; then DEPLOY_IMAGE="$AR_REPO/or-system:latest"; fi
projection='{"published":true,"version":5,"title":"אימונים שמתאימים לחיים שלך"}'
if [[ "$CASE" == withdrawn || "$CASE" == unexpected-publication ]]; then projection='{"published":false}'; fi
if [[ "$CASE" == edited || "$CASE" == missing-edit ]]; then projection='{"published":true,"version":5,"title":"A & B <C>"}'; fi
EXPECTED_LANDING="$(python3 scripts/ops/landing-smoke.py --expected <<< "$projection")"
if [[ "$CASE" == missing-snapshot ]]; then unset EXPECTED_LANDING; fi
active=fixture-old
deployed=false
tagged_new=false
stale_tags=true
sleep() { :; }
gh() {
  if [[ "$CASE" == superseded && "$deployed" == true ]]; then echo "$old"; else echo "$GITHUB_SHA"; fi
}
gcloud() {
  case "$1 $2 $3" in
    "run services describe")
      if [[ "$CASE" == split ]]; then
        echo '{"status":{"traffic":[{"percent":80,"revisionName":"fixture-old"},{"percent":20,"revisionName":"fixture-other"}]}}'
        return
      fi
      local target="$active" seen="${tag:-none}"
      if [[ "$CASE" == independent && "$active" == fixture-new ]]; then target=fixture-other; fi
      if [[ "$CASE" == missing-tag ]]; then seen=other; fi
      jq -nc --arg target "$target" --arg tag "$seen" --argjson deployed "$tagged_new" --argjson stale "$stale_tags" '
        {status:{traffic:([{tag:"unrelated",revisionName:"fixture-unrelated"},{revisionName:$target,percent:100}]+
        (if $stale then [{tag:"cand-0000001",revisionName:"fixture-older"},{tag:"cand-0000002-1-1",revisionName:"fixture-oldest"}] else [] end)+
        (if $deployed then [{tag:$tag,revisionName:"fixture-new",url:"https://candidate.run.app"}] else [] end))}}'
      ;;
    "run revisions describe")
      if [[ "$4" == fixture-old ]]; then echo "$old"; return; fi
      [[ "$4" == fixture-new ]] || return 2
      local image="$AR_REPO/or-system@$amd64"
      if [[ "$CASE" == single-image ]]; then image="$DEPLOY_IMAGE"; fi
      if [[ "$CASE" == wrong-image ]]; then image="other"; fi
      local ready=True
      if [[ "$CASE" == never-ready || ( "$CASE" == slow-ready && "$attempt" -lt 3 ) ]]; then ready=Unknown; fi
      jq -nc --arg image "$image" --arg sha "$GITHUB_SHA" --arg ready "$ready" '
        {metadata:{labels:{"commit-sha":$sha,"serving.knative.dev/service":"fixture"}},
        spec:{containers:[{image:$image}]},status:{conditions:[{type:"Ready",status:$ready}]}}'
      ;;
    "auth print-access-token --quiet") echo synthetic-token;;
    "run deploy fixture")
      [[ " $* " == *" --no-traffic "* && " $* " == *" --tag=$tag "* && " $* " == *" --image=$DEPLOY_IMAGE "* ]] || return 2
      deployed=true
      tagged_new=true
      echo DEPLOY
      ;;
    "run services update-traffic")
      local option
      for option in "$@"; do
        case "$option" in
          --to-revisions=fixture-new=100) active=fixture-new;;
          --to-revisions=fixture-old=100) active=fixture-old;;
          --remove-tags="$tag") tagged_new=false;;
          --remove-tags=cand-0000001,cand-0000002-1-1)
            if [[ "$CASE" == stale-refused ]]; then return 1; fi
            stale_tags=false; echo CLOSED; return;;
          --remove-tags=*) return 2;;
        esac
      done
      echo "ROUTE $active"
      if [[ "$CASE" == lost-response && "$active" == fixture-new ]]; then return 1; fi
      ;;
    *) return 2;;
  esac
}
curl() {
  local endpoint="${!#}" sha="$GITHUB_SHA"
  if [[ "$endpoint" == "https://example.invalid/v2/synthetic/or-system/manifests/$DIGEST" ]]; then
    [[ "$(cat)" == "Authorization: Bearer synthetic-token" && "$CASE" != registry-denied ]] || return 22
    [[ "$*" != *synthetic-token* ]] || return 2
    local content="$index"
    if [[ "$CASE" == tampered-index ]]; then content+=' '; fi
    while [[ "$1" != -o ]]; do shift; done
    printf '%s' "$content" >"$2"
    return
  fi
  if [[ "$endpoint" == "$PUBLIC_URL/"* ]]; then
    if [[ "$active" == fixture-old || "$CASE" == bad-public ]]; then sha="$old"; fi
  elif [[ "$endpoint" != https://candidate.run.app/* ]]; then return 2
  elif [[ "$CASE" == candidate-sha ]]; then sha="$old"; fi
  if [[ " $* " == *" -w "* ]]; then
    case "$endpoint" in
      */coach) echo 307;;
      */review) echo 404;;
      */api/internal/jobs) echo 401;;
      *) echo 200;;
    esac
  elif [[ "$endpoint" == */api/v1/health* ]]; then
    printf '{"status":"ok","database":"ok","releaseSha":"%s"}\n' "$sha"
  elif [[ "$endpoint" == */login ]]; then echo "כניסה לחשבון"
  elif [[ "$CASE" == stale-content ]]; then echo 'old content'
  elif [[ "$CASE" == withdrawn || "$CASE" == unexpected-withdrawal ]]; then
    echo '<main id="main" data-landing-version="withdrawn" class="lp-unpub"><h1>הדף עוד לא פורסם</h1></main>'
  else
    local version=5 title='תוכנית שמתאימה את עצמה אלייך ובונה לך <span>הרגלים שנשארים.</span>'
    if [[ "$CASE" == edited ]]; then title='A &amp; B &lt;C&gt;'; fi
    if [[ "$CASE" == stale-version ]]; then version=4; fi
    printf '<main id="main" data-landing-version="%s"><section id="sec-hero"><h1 id="txt-hero-title">%s</h1></section></main>' "$version" "$title"
  fi
}
source scripts/ops/promote-candidate.sh
