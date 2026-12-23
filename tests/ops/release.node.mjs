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
  success:["fixture-new"],"stale-refused":["fixture-new"],"slow-ready":["fixture-new"],"never-ready":[],"single-image":["fixture-new"],
  "registry-denied":[],"tampered-index":[],"other-platform":[],"wrong-input":[],split:[],"wrong-image":[],"missing-tag":[],
  edited:["fixture-new"],withdrawn:["fixture-new"],"unexpected-publication":[],
  "unexpected-withdrawal":[],"stale-version":[],"missing-edit":[],"missing-snapshot":[],
  superseded:[],"candidate-sha":[],"stale-content":[],independent:["fixture-new"],
  "bad-public":["fixture-new","fixture-old"],"lost-response":["fixture-new","fixture-old"],
})) test("offline promotion control — "+scenario,()=>{
  const {status,stdout,stderr,signal}=run(["tests/ops/promotion-double.sh"],{CASE:scenario});
  assert.equal(signal,null);
  assert.equal(status,["success","stale-refused","slow-ready","single-image","edited","withdrawn"].includes(scenario)?0:1,stderr);
  assert.deepEqual([...stdout.matchAll(/^ROUTE (.+)$/gm)].map(m=>m[1]),expected);
  assert.equal(stdout.includes("DEPLOY"),!["wrong-input","split","missing-snapshot","registry-denied","tampered-index","other-platform"].includes(scenario));
  if(["wrong-image","never-ready"].includes(scenario)) assert.match(stderr,/Candidate identity refused: \{"checks"/);
  // Old candidate addresses close only after a verified release, and a refusal is reported.
  assert.equal(stdout.includes("CLOSED"),status===0&&scenario!=="stale-refused");
  assert.equal(stdout.includes("::warning::Old candidate addresses are still open: cand-0000001,cand-0000002-1-1"),scenario==="stale-refused");
  if(expected.length===2) assert.match(stderr,/Restored and verified fixture-old/);
});

test("scanner checks input before invoking the container and propagates a blocking exit",t=>{
  const dir=mkdtempSync(join(tmpdir(),"offline-scan-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  mkdirSync(join(dir,"scan"));
  const archive=join(dir,"scan","candidate.tar");
  const job=workflow.split("\n  verify-container-security:")[1].split("\n  release-scope:")[0];
  const script=job.split("        run: |\n").at(-1).replace(/^          /gm,"");
  assert.match(script,/sha256sum --check/);
  const command=`docker() {
    echo 'CALLED' >&2
    [[ "$*" == *"--input /candidate.tar"* && "$*" == *"dst=/candidate.tar,readonly"* ]] || return 3
    if [[ "$*" == *"--format cyclonedx"* ]]; then echo '{"components":[{}]}'; elif [[ "$*" == *"--exit-code 1"* ]]; then return "$SCAN_EXIT"; fi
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
    assert.equal((stderr.match(/CALLED/g)??[]).length,["ok","finding"].includes(mode)?3:0);
  }
});

import {alwaysRequired,gateJobs,releaseScope,validateRelease} from "../../scripts/verify/release-scope.mjs";

const jobBlock=name=>workflow.split("\n  "+name+":\n")[1].split(/\n  [a-z][a-z0-9-]+:\n/)[0];

test("routine changes skip deep qualification, risky ones fail closed on this run's own results",()=>{
  const base="a".repeat(40),head="b".repeat(40);
  const passed=Object.fromEntries(alwaysRequired.map(job=>[job,{result:"success"}]));
  const routine=["src/styles/ds.css","docs/status.md"];
  assert.deepEqual(validateRelease({base,head,files:routine,needs:passed}),[]);
  assert.deepEqual(releaseScope(["src/server/auth.ts"]),["mixedLoad","recovery"]);
  assert.deepEqual(releaseScope(["src/app/(coach)/coach/page.tsx"]),["mixedLoad","recovery"]);
  const files=["supabase/migrations/20260101000000_upgrade.sql"];
  const gates=["mixedLoad","mixedRelease","populatedMigration","recovery"];
  assert.deepEqual(releaseScope(files),gates);
  const deep={...passed,...Object.fromEntries(gates.map(gate=>[gateJobs[gate],{result:"success"}]))};
  assert.deepEqual(validateRelease({base,head,files,needs:deep}),gates);
  for(const job of Object.keys(deep)) for(const result of ["failure","cancelled","skipped",undefined])
    assert.throws(()=>validateRelease({base,head,files,needs:{...deep,[job]:{result}}}),new RegExp(job));
  assert.throws(()=>validateRelease({base,head,files,needs:null}));
  assert.throws(()=>validateRelease({base:"",head,files,needs:deep}),/identity/);
});

test("deployment wires each gate to a job of the same run and checks before cloud access",()=>{
  const job=jobBlock("migrate-and-promote");
  const needs=job.match(/needs: \[(.+)\]/)[1].split(", ");
  assert.deepEqual([...needs].sort(),[...alwaysRequired,...Object.values(gateJobs)].sort());
  for(const [gate,name] of Object.entries(gateJobs)) {
    assert.ok(jobBlock(name).includes("outputs.gates), '"+gate+"')"));
    assert.match(jobBlock(name),/uses: \.\/\.github\/workflows\/[a-z-]+\.yml/);
  }
  assert.match(job,/NEEDS: \$\{\{ toJSON\(needs\) \}\}/);
  const order=["node scripts/verify/release-scope.mjs","google-github-actions/auth@","gcloud sql backups create","bash scripts/db/migrate-live.sh","promote-candidate.sh"].map(x=>job.indexOf(x));
  assert.ok(order[0]>0);
  assert.deepEqual(order,[...order].sort((x,y)=>x-y));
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

test("a slow package mirror is abandoned for another one, and a second failure still blocks",t=>{
  const dir=mkdtempSync(join(tmpdir(),"browser-deps-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const mirrors=join(dir,"mirrors.txt"), calls=join(dir,"calls");
  const fake=(name,body)=>writeFileSync(join(dir,name),"#!/usr/bin/env bash\n"+body,{mode:0o755});
  fake("sudo",'exec "$@"\n');
  // The stopped installer keeps the package lock for two more looks, and dpkg refuses to run while it does.
  const held=join(dir,"held");
  fake("fuser",'n=$(cat "$HELD"); [ "$n" -gt 0 ] || exit 1; echo $((n-1)) >"$HELD"\n');
  fake("dpkg",'echo "dpkg $*" >>"$CALLS"; [ "$(cat "$HELD")" = 0 ] || exit 2\n');
  fake("sleep",'[ "$1" = 2 ] || exec /bin/sleep "$@"\n');
  const slow="http://azure.archive.ubuntu.com/ubuntu/\tpriority:1\n", other="http://archive.ubuntu.com/ubuntu/\tpriority:2\n";
  // Hangs while the slow mirror is listed (or always), exactly as the package manager did.
  fake("npx",`echo "$*" >>"$CALLS"
if [[ "$2" == install-deps ]] && { [[ "$MODE" == always ]] || { [[ "$MODE" == slow ]] && grep -q azure "$APT_MIRRORS"; }; }; then sleep 30; fi
`);
  for(const [mode,status,installs] of [["fast",0,1],["slow",0,2],["always",124,2]]) {
    writeFileSync(mirrors,slow+other);
    writeFileSync(calls,"");
    writeFileSync(held,"2");
    const result=spawnSync("bash",["scripts/verify/browser-deps.sh","chromium","webkit"],{encoding:"utf8",timeout:12000,
      env:{...process.env,PATH:dir+":"+process.env.PATH,MODE:mode,CALLS:calls,HELD:held,APT_MIRRORS:mirrors,FIRST_LIMIT:"1",SECOND_LIMIT:"1"}});
    const log=readFileSync(calls,"utf8");
    assert.equal(result.status,status,mode+result.stderr);
    assert.equal(log.match(/playwright install-deps chromium webkit/g).length,installs);
    assert.equal(log.includes("playwright install chromium webkit"),status===0);
    assert.equal(readFileSync(mirrors,"utf8"),mode==="fast"?slow+other:other);
  }
});
