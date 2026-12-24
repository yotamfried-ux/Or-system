import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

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
  *) reply 500 '{}';;
esac
`);
    fake("gcloud", `echo "GCLOUD $*" >>"$DIR/calls"
case "$*" in
  *"domain-mappings describe"*) if [[ -f "$DIR/mapped" ]]; then echo '{"spec":{"routeName":"or-system"},"status":{"resourceRecords":[{"type":"CNAME","name":"app","rrdata":"ghs.googlehosted.com."}],"conditions":[{"type":"Ready","status":"Unknown"}]}}'; elif [[ "$MODE" == taken ]]; then echo '{"spec":{"routeName":"other"}}'; else exit 1; fi;;
  *"domain-mappings create"*) if [[ "$MODE" == denied ]]; then echo "ERROR: PERMISSION_DENIED: SECRET-DETAIL" >&2; exit 1; fi; touch "$DIR/mapped";;
esac
`);
    const result = spawnSync("bash", ["scripts/ops/domain-setup.sh", action], { encoding: "utf8", timeout: 20_000, env: {
      ...process.env, PATH: dir + ":" + process.env.PATH, DIR: dir, MODE: mode, ENABLE_WAIT: "0", SITE_TOKEN: "fixture-token",
      ROOT_DOMAIN: "example.com", HOST: "app.example.com", GCP_PROJECT: "p", GCP_REGION: "r", CLOUD_RUN_SERVICE: "or-system", ...extra } });
    assert.doesNotMatch(result.stdout + result.stderr, /SECRET-DETAIL|fixture-token/);
    return { ...result, calls: readFileSync(join(dir, "calls"), "utf8") };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test("records prints the address records and changes nothing", () => {
  const { status, stdout, stderr, calls } = run("records", "new");
  assert.equal(status, 0, stderr);
  assert.deepEqual(stdout.trim().split("\n"), ["CNAME | app | ghs.googlehosted.com", "TXT | @ | google-site-verification=abc"]);
  assert.doesNotMatch(calls, /domain-mappings/);
});

test("the registered domain itself gets addresses instead of a CNAME, and can be mapped", () => {
  const bare = { HOST: "example.com" };
  const { status, stdout } = run("records", "new", bare);
  assert.equal(status, 0);
  assert.match(stdout, /^A \| @ \| 216\.239\.32\.21$/m);
  assert.match(stdout, /^AAAA \| @ \| 2001:4860:4802:32::15$/m);
  assert.doesNotMatch(stdout, /CNAME/);
  assert.match(run("connect", "new", bare).calls, /domain-mappings create --service=or-system --domain=example\.com/);
});

test("a refusal names its reason and fails the run", () => {
  const google = run("records", "no-api"), map = run("connect", "denied");
  assert.equal(google.status, 1);
  assert.match(google.stdout, /403, PERMISSION_DENIED/);
  assert.equal(map.status, 1);
  assert.match(map.stdout, /could not be mapped to the service \(PERMISSION_DENIED\)/);
});

test("connect maps the address only after ownership is proved, and never takes over another mapping", () => {
  const done = run("connect", "new");
  assert.equal(done.status, 0, done.stderr);
  assert.match(done.calls, /domain-mappings create --service=or-system --domain=app\.example\.com/);
  assert.match(done.stdout, /ownership confirmed[\s\S]*Expected DNS: CNAME app/);
  for (const mode of ["not-yet", "taken"]) {
    const refused = run("connect", mode);
    assert.equal(refused.status, 1);
    assert.doesNotMatch(refused.calls, /domain-mappings create/);
  }
});

test("a malformed or foreign address is refused before any request", () => {
  for (const extra of [{ HOST: "app.other.org" }, { HOST: "notexample.com" }, { ROOT_DOMAIN: "example.com; id" }, { HOST: "$(id).example.com" }]) {
    const { status, calls } = run("records", "new", extra);
    assert.equal(status, 2);
    assert.equal(calls, "");
  }
});
