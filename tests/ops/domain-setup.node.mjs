import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const id = "11111111-1111-4111-8111-111111111111";
const records = [
  { type: "MX", name: "send.app", value: "feedback-smtp.eu-west-1.amazonses.com", priority: 10, status: "not_started" },
  { type: "TXT", name: "resend._domainkey.app.example.com", value: "p=PUBLIC", status: "not_started" },
];

function run(action, mode, extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), "domain-setup-"));
  try {
    writeFileSync(join(dir, "calls"), "");
    const fake = (name, body) => writeFileSync(join(dir, name), "#!/usr/bin/env bash\n" + body, { mode: 0o755 });
    fake("curl", `cat >/dev/null
out=; method=; url="\${@: -1}"
while (($#)); do case "$1" in -o) out="$2"; shift;; -X) method="$2"; shift;; esac; shift; done
echo "CALL $method $url" >>"$DIR/calls"
reply() { printf '%s' "$2" >"$out"; printf '%s' "$1"; }
case "$method $url" in
  *siteVerification/v1/token) if [[ "$MODE" == no-api ]]; then reply 403 '{"error":{"status":"PERMISSION_DENIED","message":"SECRET-DETAIL"}}'; else reply 200 '{"token":"google-site-verification=abc"}'; fi;;
  *siteVerification/v1/webResource*) if [[ "$MODE" == not-yet ]]; then reply 400 '{"error":{"message":"SECRET-DETAIL"}}'; else reply 200 '{}'; fi;;
  "GET https://api.resend.com/domains") if [[ "$MODE" == send-only ]]; then reply 401 '{"name":"restricted_api_key","message":"SECRET-DETAIL"}'; elif [[ "$MODE" != new ]]; then reply 200 '{"data":[{"id":"${id}","name":"app.example.com"}]}'; else reply 200 '{"data":[]}'; fi;;
  "POST https://api.resend.com/domains/${id}/verify") reply 200 '{}';;
  "GET https://api.resend.com/domains/${id}") reply 200 '${JSON.stringify({ status: "pending", records })}';;
  *) reply 500 '{}';;
esac
`);
    fake("gcloud", `echo "GCLOUD $*" >>"$DIR/calls"
case "$*" in
  "secrets versions access"*) printf re_fixturekey;;
  *"domain-mappings describe"*) if [[ -f "$DIR/mapped" ]]; then echo '{"spec":{"routeName":"or-system"},"status":{"resourceRecords":[{"type":"CNAME","name":"app","rrdata":"ghs.googlehosted.com."}],"conditions":[{"type":"Ready","status":"Unknown"}]}}'; elif [[ "$MODE" == taken ]]; then echo '{"spec":{"routeName":"other"}}'; else exit 1; fi;;
  *"domain-mappings create"*) touch "$DIR/mapped";;
esac
`);
    const result = spawnSync("bash", ["scripts/ops/domain-setup.sh", action], { encoding: "utf8", timeout: 20_000, env: {
      ...process.env, PATH: dir + ":" + process.env.PATH, DIR: dir, MODE: mode, VERIFY_WAIT: "0", ENABLE_WAIT: "0", SITE_TOKEN: "fixture-token",
      ROOT_DOMAIN: "example.com", HOST: "app.example.com", GCP_PROJECT: "p", GCP_REGION: "r", CLOUD_RUN_SERVICE: "or-system", ...extra } });
    assert.doesNotMatch(result.stdout + result.stderr, /SECRET-DETAIL|re_fixturekey|fixture-token/);
    return { ...result, calls: readFileSync(join(dir, "calls"), "utf8") };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test("records prints every DNS value and changes nothing", () => {
  const { status, stdout, stderr, calls } = run("records", "existing");
  assert.equal(status, 0, stderr);
  assert.deepEqual(stdout.trim().split("\n"), [
    "CNAME | app | ghs.googlehosted.com", "TXT | @ | google-site-verification=abc",
    "MX | send.app | feedback-smtp.eu-west-1.amazonses.com | priority 10", "TXT | resend._domainkey.app | p=PUBLIC",
  ]);
  assert.doesNotMatch(calls, /domain-mappings/);
  const absent = run("records", "new");
  assert.equal(absent.status, 1);
  assert.match(absent.stdout, /google-site-verification=abc[\s\S]*not in the Resend account/);
  for (const each of [calls, absent.calls]) assert.doesNotMatch(each, /POST https:\/\/api\.resend/);
});

test("a refused source is named, the other one is still printed, and the run fails", () => {
  const google = run("records", "no-api"), mail = run("records", "send-only");
  assert.equal(google.status, 1);
  assert.match(google.stdout, /403, PERMISSION_DENIED/);
  assert.match(google.stdout, /p=PUBLIC/);
  assert.equal(mail.status, 1);
  assert.match(mail.stdout, /401, restricted_api_key/);
  assert.match(mail.stdout, /google-site-verification=abc/);
});

test("connect maps the address only after ownership is proved, and never takes over another mapping", () => {
  const done = run("connect", "existing");
  assert.equal(done.status, 0, done.stderr);
  assert.match(done.calls, /domain-mappings create --service=or-system --domain=app\.example\.com/);
  assert.match(done.stdout, /ownership confirmed[\s\S]*Expected DNS: CNAME app[\s\S]*Resend: pending/);
  for (const mode of ["not-yet", "taken"]) {
    const refused = run("connect", mode);
    assert.equal(refused.status, 1);
    assert.doesNotMatch(refused.calls, /domain-mappings create|POST https:\/\/api\.resend\.com\/domains\n/);
  }
});

test("a malformed or foreign address is refused before any request", () => {
  for (const extra of [{ HOST: "app.other.org" }, { HOST: "example.com" }, { ROOT_DOMAIN: "example.com; id" }, { HOST: "$(id).example.com" }]) {
    const { status, calls } = run("records", "new", extra);
    assert.equal(status, 2);
    assert.equal(calls, "");
  }
});
