import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

function run(action, mode = "", extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), "runtime-settings-"));
  try {
    writeFileSync(join(dir, "calls"), "");
    const fake = (name, body) => writeFileSync(join(dir, name), "#!/usr/bin/env bash\n" + body, { mode: 0o755 });
    fake("curl", `url="\${@: -1}"; args="$*"; live=old; [[ -f "$DIR/live" ]] && live=new
at=$live; [[ "$url" == https://cand.run.app* ]] && at=new
[[ "$MODE" == no-https && "$url" == https://app.example.com* ]] && exit 35
case "$url" in
  */sitemap.xml) echo '<loc>https://app.example.com</loc>';;
  https://*.run.app/|https://app.example.com/)
    [[ "$MODE" == still-hidden ]] && echo 'x-robots-tag: noindex, nofollow'
    echo '<link rel="canonical" href="https://app.example.com"/>';;
  */health*) echo '{"status":"ok","database":"ok","releaseSha":"abc"}';;
  */login) if [[ "$args" == *http_code* ]]; then printf 200; else echo '<meta name="robots" content="noindex, nofollow"/>'; fi;;
  */auth/signout)
    code=303
    [[ "$args" == *foreign.example* ]] && code=403
    [[ "$MODE" == broken-candidate && "$at" == new ]] && code=500
    [[ "$MODE" == broken-live && "$url" != https://cand* && "$live" == new ]] && code=500
    printf %s "$code";;
esac
`);
    fake("gcloud", `echo "$*" >>"$DIR/calls"
case "$*" in
  "run services describe"*)
    active=svc-old; [[ -f "$DIR/live" ]] && active=svc-new
    latest=svc-old; [[ "$MODE" == failed-release ]] && latest=svc-failed
    jq -nc --arg active "$active" --arg latest "$latest" --arg tag "$(cat "$DIR/tag" 2>/dev/null)" --arg origin "$ORIGIN" '
      {spec:{template:{spec:{containers:[{env:[{name:"APP_ORIGIN",value:$origin}]}]}}},status:{latestCreatedRevisionName:$latest,
       traffic:([{revisionName:$active,percent:100}]+(if $tag=="" then [] else [{revisionName:"svc-new",tag:$tag,url:"https://cand.run.app"}] end))}}';;
  "run services update "*) [[ "$*" == *--no-traffic* ]] || exit 9; sed -E 's/.*--tag=([^ ]+).*/\\1/' <<<"$*" | tr -d '\\n' >"$DIR/tag";;
  "run services update-traffic"*)
    [[ "$*" == *--to-revisions=svc-new=100* ]] && touch "$DIR/live"
    [[ "$*" == *--to-revisions=svc-old=100* ]] && rm -f "$DIR/live"
    [[ "$*" == *--remove-tags* ]] && rm -f "$DIR/tag"; true;;
  "secrets versions list RESEND_WEBHOOK_SECRET"*) [[ "$MODE" == no-secret ]] || echo 2;;
  "secrets versions list RESEND_API_KEY"*) echo 7;;
esac
`);
    const result = spawnSync("bash", ["scripts/ops/runtime-settings.sh", action], { encoding: "utf8", timeout: 30_000, env: {
      ...process.env, PATH: dir + ":" + process.env.PATH, DIR: dir, MODE: mode, ORIGIN: "https://app.example.com", RETRY_WAIT: "0",
      GCP_PROJECT: "p", GCP_REGION: "r", CLOUD_RUN_SERVICE: "svc", GITHUB_RUN_ID: "1", GITHUB_RUN_ATTEMPT: "1",
      APP_URL: "https://app.example.com", PUBLIC_URL: "https://svc.run.app", EMAIL_FROM: "Fixture <no-reply@app.example.com>", ...extra } });
    return { ...result, calls: readFileSync(join(dir, "calls"), "utf8") };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test("the address moves only after the new revision passed, and keeps the old one working", () => {
  const { status, stdout, stderr, calls } = run("address");
  assert.equal(status, 0, stdout + stderr);
  assert.match(calls, /update-env-vars=APP_ORIGIN=https:\/\/app\.example\.com,APP_ORIGIN_PREVIOUS=https:\/\/svc\.run\.app --no-traffic/);
  assert.match(calls, /--to-revisions=svc-new=100 --remove-tags=cand-settings-1-1/);
});

test("mail uses fixed secret versions and the domain's sender", () => {
  const { status, stdout, stderr, calls } = run("email");
  assert.equal(status, 0, stdout + stderr);
  assert.match(calls, /EMAIL_PROVIDER=resend,EMAIL_FROM=Fixture <no-reply@app\.example\.com> --update-secrets=RESEND_API_KEY=RESEND_API_KEY:7,RESEND_WEBHOOK_SECRET=RESEND_WEBHOOK_SECRET:2/);
});

test("search visibility is turned on only when the landing page is really listed", () => {
  const done = run("indexing"), hidden = run("indexing", "still-hidden");
  assert.equal(done.status, 0, done.stdout + done.stderr);
  assert.match(done.calls, /update-env-vars=LANDING_INDEXING=on --no-traffic[\s\S]*--to-revisions=svc-new=100/);
  assert.equal(hidden.status, 1);
  assert.doesNotMatch(hidden.calls, /--to-revisions/);
});

test("a missing condition changes nothing", () => {
  for (const [action, mode, extra] of [["address", "no-https"], ["address", "failed-release"], ["indexing", "", { ORIGIN: "https://svc.run.app" }], ["email", "no-secret"],
    ["email", "", { ORIGIN: "https://svc.run.app" }], ["email", "", { EMAIL_FROM: "Fixture <a@other.example>" }]]) {
    const { status, calls } = run(action, mode, extra);
    assert.equal(status, 1, `${action} ${mode}`);
    assert.doesNotMatch(calls, /run services update/);
  }
});

test("a broken revision gets no traffic, and a broken public check is rolled back", () => {
  const candidate = run("address", "broken-candidate");
  assert.equal(candidate.status, 1);
  assert.doesNotMatch(candidate.calls, /--to-revisions/);
  assert.match(candidate.calls, /--remove-tags=cand-settings-1-1/);
  const live = run("address", "broken-live");
  assert.equal(live.status, 1);
  assert.match(live.calls, /--to-revisions=svc-new=100[\s\S]*--to-revisions=svc-old=100/);
  assert.match(live.stdout, /Restored svc-old/);
});
