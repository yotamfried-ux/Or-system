import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,writeFileSync,readFileSync,rmSync,mkdirSync,readdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";

const workflow=readFileSync(".github/workflows/deploy.yml","utf8");
const env={PATH:"/usr/bin:/bin",GITHUB_STEP_SUMMARY:"/dev/null"};
function run(args,parameters) {
  return spawnSync("bash",args,{env:{...env,...parameters},encoding:"utf8",timeout:12000});
}

test("promotion takes the immutable image from this build and enforces both static checks",()=>{
  const mutation=workflow.split("\n  migrate-and-promote:")[1].split("\n  deploy-summary:")[0];
  assert.match(mutation,/DIGEST: \$\{\{ needs\.build-candidate\.outputs\.digest \}\}/);
  assert.match(mutation,/DEPLOY_IMAGE: \$\{\{ needs\.build-candidate\.outputs\.deploy_image \}\}/);
  assert.doesNotMatch(mutation,/release-landing|release_landing/);
  assert.match(mutation,/landing-expectation\.sql/);
  assert.match(mutation,/EXPECTED_LANDING=/);
  assert.match(mutation,/bash scripts\/ops\/promote-candidate\.sh/);
  assert.match(workflow.split("\n  verify-static:")[1].split("\n  verify-db:")[0],/semgrep scan .*--error/);
  assert.match(readFileSync(".github/workflows/codeql.yml","utf8"),/if: vars.CODEQL_LICENSE_CONFIRMED == 'true'/);
});

for(const [scenario,expected] of Object.entries({
  success:["fixture-new"],"wrong-input":[],split:[],"wrong-image":[],"missing-tag":[],
  edited:["fixture-new"],withdrawn:["fixture-new"],"unexpected-publication":[],
  "unexpected-withdrawal":[],"stale-version":[],"missing-edit":[],"missing-snapshot":[],
  superseded:[],"candidate-sha":[],"stale-content":[],independent:["fixture-new"],
  "bad-public":["fixture-new","fixture-old"],"lost-response":["fixture-new","fixture-old"],
})) test("offline promotion control — "+scenario,()=>{
  const {status,stdout,stderr,signal}=run(["tests/ops/promotion-double.sh"],{CASE:scenario});
  assert.equal(signal,null);
  assert.equal(status,["success","edited","withdrawn"].includes(scenario)?0:1,stderr);
  assert.deepEqual([...stdout.matchAll(/^ROUTE (.+)$/gm)].map(m=>m[1]),expected);
  assert.equal(stdout.includes("DEPLOY"),!["wrong-input","split","missing-snapshot"].includes(scenario));
  if(expected.length===2) assert.match(stderr,/Restored and verified fixture-old/);
});

test("scanner checks input before invoking the container and propagates a blocking exit",t=>{
  const dir=mkdtempSync(join(tmpdir(),"offline-scan-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  mkdirSync(join(dir,"scan"));
  const archive=join(dir,"scan","candidate.tar");
  const job=workflow.split("\n  verify-container-security:")[1].split("\n  migrate-and-promote:")[0];
  const script=job.split("        run: |\n").at(-1).replace(/^          /gm,"");
  assert.match(script,/sha256sum --check/);
  const command=`docker() {
    echo 'CALLED' >&2
    [[ "$*" == *"--input /candidate.tar"* && "$*" == *"dst=/candidate.tar,readonly"* ]] || return 3
    if [[ "$*" == *"--format cyclonedx"* ]]; then echo '{"components":[{}]}'; else return "$SCAN_EXIT"; fi
  }
`+script;
  for(const mode of ["ok","tamper","credential","finding"]) {
    writeFileSync(archive,mode==="tamper"?"changed":"fixture");
    const {status,stderr}=run(["-c",command],{
      RUNNER_TEMP:dir,IMAGE:"example.invalid@sha256:"+"a".repeat(64),
      ARCHIVE_SHA:createHash("sha256").update("fixture").digest("hex"),
      SCAN_EXIT:mode==="finding"?"1":"0",GOOGLE_APPLICATION_CREDENTIALS:mode==="credential"?"unexpected":"",
    });
    assert.equal(status,mode==="ok"?0:1,stderr);
    assert.equal((stderr.match(/CALLED/g)??[]).length,["ok","finding"].includes(mode)?2:0);
  }
});

import {releaseScope,validateRelease,verifyEvidence} from "../../scripts/verify/release-scope.mjs";

test("routine changes remain autonomous and deep qualification fails closed before cloud mutation",()=>{
  const base="a".repeat(40),head="b".repeat(40);
  assert.deepEqual(validateRelease({base,head,files:["src/styles/ds.css","docs/status.md"]}),[]);
  assert.deepEqual(releaseScope(["infra/roles.tf",".github/workflows/ci.yml"]),["review"]);
  const files=["supabase/migrations/20260101000000_upgrade.sql"];
  const expected=["largeData","mixedS0","populatedMigration","recovery","review"];
  assert.deepEqual(releaseScope(files),expected);
  const item={status:"PASS",artifact:"gs://synthetic.invalid/run.json",sha256:"a".repeat(64),passed:1,failed:0,skipped:0};
  const record={base,head,review:{...item,approved:true},populatedMigration:item,
    recovery:{...item,acknowledgedWritesMatched:true},largeData:{...item,persisted:100000,reconciled:true},
    mixedS0:{...item,seconds:1800,users:25,trainees:500,persisted:100000,historyDays:365}};
  const validate=record=>validateRelease({base,head,files,record});
  assert.deepEqual(validate(record),expected);
  assert.throws(()=>validate(undefined));
  for(const key of expected) assert.throws(()=>validate({...record,[key]:undefined}));
  for(const update of [{base:head},{head:base},{review:item},{mixedS0:{...record.mixedS0,seconds:1799}},
    {largeData:{...record.largeData,reconciled:false}},{recovery:item},{populatedMigration:{...item,skipped:1}}]) {
    assert.throws(()=>validate({...record,...update}));
  }
  const job=workflow.split("\n  migrate-and-promote:")[1];
  const gate=job.indexOf("node scripts/verify/release-scope.mjs");
  assert.ok(gate>0 && gate<job.indexOf("google-github-actions/auth@") && gate<job.indexOf("bash scripts/db/migrate-live.sh"));
});

test("qualification objects are bucket-bound, content-addressed and tied to the evaluated source",()=>{
  const base="a".repeat(40),head="b".repeat(40);
  const result={status:"PASS",approved:true};
  const bytes=Buffer.from(JSON.stringify({base,head,gate:"review",result}));
  const artifact="gs://example.invalid/qualification/approval.json";
  const record={base,head,review:{...result,artifact,sha256:createHash("sha256").update(bytes).digest("hex")}};
  const check=(r,read)=>verifyEvidence(["review"],r,"example.invalid",read);
  check(record,()=>bytes);
  assert.throws(()=>check(record,()=>Buffer.from("changed")),/altered/);
  assert.throws(()=>check({...record,head:base},()=>bytes),/does not match/);
  assert.throws(()=>check({...record,review:{...record.review,approved:false}},()=>bytes),/does not match/);
  assert.throws(()=>check({...record,review:{...record.review,artifact:artifact.replace("example","other")}},()=>bytes),/location/);
  assert.throws(()=>check(record,()=>{throw Error("private content");}),/^Error: Missing or altered evidence for review$/);
  const job=workflow.split("\n  migrate-and-promote:")[1];
  const gate=job.indexOf("node scripts/verify/release-scope.mjs --verify-artifacts");
  assert.ok(gate>job.indexOf("google-github-actions/auth@") && gate<job.indexOf("/tmp/cloud-sql-proxy"));
});

test("scheduler plans are offline, apply distinguishes missing jobs from failed inventory and hides credentials",t=>{
  const dir=mkdtempSync(join(tmpdir(),"scheduler-double-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  for(const scenario of ["plan","success","failed","denied","wrong-target"]) {
    const {stdout,stderr,status}=run(["tests/ops/scheduler-double.sh",...(scenario==="plan"?[]:["--apply"])],{CASE:scenario,TMPDIR:dir});
    assert.doesNotMatch(stdout+stderr,/testing-header-canary|Authorization|Bearer/);
    assert.deepEqual(readdirSync(dir),[]);
    if(scenario==="plan") {
      assert.equal(status,0);
      const lines=stdout.trim().split("\n");
      assert.equal(lines.length,6);
      for(const line of lines) assert.match(line,/Asia\/Jerusalem\t.*\tPOST\thttps:\/\/service-test\.run\.app\/api\/internal\/jobs\?job=[a-z_]+$/);
      assert.doesNotMatch(stdout,/eos_export/);
    } else if(scenario==="success") {
      assert.equal(status,0);
      assert.equal((stdout.match(/create succeeded/g)??[]).length,5);
      assert.equal((stdout.match(/update succeeded for or-engagement/g)??[]).length,1);
    } else {
      assert.notEqual(status,0);
      assert.doesNotMatch(stdout,/succeeded/);
    }
  }
});
