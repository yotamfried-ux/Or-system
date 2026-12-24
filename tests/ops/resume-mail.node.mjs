import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

function run({ provider = "resend", code = 0, denied = false }) {
  const dir = mkdtempSync(join(tmpdir(), "resume-mail-"));
  try {
    writeFileSync(join(dir, "calls"), "");
    writeFileSync(join(dir, "gcloud"), `#!/usr/bin/env bash
echo "$1 $2 $3" >> "${dir}/calls"
case "$1 $2 $3" in
  "run services describe") echo '{"spec":{"template":{"spec":{"containers":[{"env":[{"name":"EMAIL_PROVIDER","value":"${provider}"}]}]}}}}';;
  "scheduler jobs resume") if ${denied}; then echo 'ERROR: PERMISSION_DENIED: The principal canary@example.com lacks IAM permission "cloudscheduler.jobs.enable"' >&2; exit 1; fi;;
  "scheduler jobs describe")
    if grep -q "jobs run" "${dir}/calls"; then echo '{"state":"ENABLED","lastAttemptTime":"2","status":{"code":${code}},"httpTarget":{"headers":{"Authorization":"canary"}}}'
    else echo '{"state":"PAUSED","lastAttemptTime":"1","status":{"code":-1}}'; fi;;
esac
`, { mode: 0o755 });
    const result = spawnSync("bash", ["scripts/ops/resume-mail.sh"], { encoding: "utf8", timeout: 30_000, env: {
      PATH: `${dir}:${process.env.PATH}`, GCP_PROJECT: "p", GCP_REGION: "r", CLOUD_RUN_SERVICE: "s", RETRY_WAIT: "0", ATTEMPTS: "3" } });
    assert.doesNotMatch(result.stdout + result.stderr, /canary/);
    return { status: result.status, out: result.stdout, calls: readFileSync(join(dir, "calls"), "utf8") };
  } finally { rmSync(dir, { recursive: true }); }
}

test("mail delivery resumes only after a successful run", () => {
  const ok = run({});
  assert.equal(ok.status, 0);
  assert.match(ok.out, /Active: or-email-delivery/);
  assert.doesNotMatch(ok.calls, /jobs pause/);
});
test("a failing run pauses the job again", () => {
  const bad = run({ code: 13 });
  assert.equal(bad.status, 1);
  assert.match(bad.calls, /jobs pause/);
});
test("nothing changes while the application does not send", () => {
  const off = run({ provider: "disabled" });
  assert.equal(off.status, 1);
  assert.doesNotMatch(off.calls, /scheduler/);
});
test("a refused resume names the missing permission and nothing else", () => {
  const refused = run({ denied: true });
  assert.equal(refused.status, 1);
  assert.match(refused.out, /not resumed\. PERMISSION_DENIED cloudscheduler\.jobs\.enable/);
  assert.doesNotMatch(refused.calls, /jobs run/);
});
