import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {isDeepStrictEqual} from "node:util";
import {pathToFileURL} from "node:url";

const sha=/^[a-f0-9]{40}$/;
const digest=/^[a-f0-9]{64}$/;

export function releaseScope(files) {
  const required=new Set();
  for(const file of files) {
    const migration=/^(supabase\/migrations\/|scripts\/db\/)/.test(file);
    const controls=/^(\.github\/workflows\/|scripts\/(ops|gcp)\/|scripts\/verify\/release-scope\.mjs$|cloudbuild.*\.ya?ml$)|\.(tf|tfvars)$/.test(file);
    const sensitive=/^src\/(server\/(account-actions|credentials|auth|factor|registration|gcs|exports|eos-export|pg-data)\.|app\/api\/internal\/)/.test(file);
    if(migration||controls||sensitive||/^src\/(lib\/(db\/|auth\/|session\.)|app\/.*\/(delete|privacy)\/)/.test(file)) required.add("review");
    if(migration) required.add("populatedMigration");
    const dataRoute=/^src\/app\/.*\/(actions|route|page)\.(ts|tsx)$/.test(file) && /^src\/app\/\((coach|trainee)\)/.test(file);
    if(migration||dataRoute||/^((src\/(server|lib|app\/api)\/)|(tests\/load\/)|Dockerfile$|scripts\/ops\/(setup-cloud-scheduler|promote-candidate)\.)/.test(file)) {
      required.add("mixedS0");
      required.add("largeData");
      required.add("recovery");
    }
  }
  return Array.from(required).sort();
}

export function validateRelease({base,head,files,record}) {
  if(!sha.test(base)||!sha.test(head)) throw Error("Missing release identity");
  const required=releaseScope(files);
  if(!required.length) return required;
  if(!record || record.base!==base || record.head!==head) throw Error("Missing or stale qualification for "+required.join(", "));
  for(const key of required) {
    const result=record[key];
    if(result?.status!=="PASS" || !digest.test(result.sha256??"") ||
      !/^gs:\/\/[a-z0-9._-]+\/[a-zA-Z0-9._/-]+$/.test(result.artifact??"")) throw Error("Missing evidence for "+key);
    if(key==="review") {
      if(result.approved!==true) throw Error("Missing sensitive change approval");
      continue;
    }
    if(!Number.isSafeInteger(result.passed)||result.passed<=0||result.failed!==0||result.skipped!==0) throw Error("Incomplete gate "+key);
    if(key==="mixedS0" && !["seconds","users","trainees","persisted","historyDays"].every((field,i)=>
      Number.isFinite(result[field]) && result[field]>=[1800,25,500,100000,365][i])) throw Error("Incomplete mixed baseline");
    if(key==="largeData" && !(Number.isSafeInteger(result.persisted)&&result.persisted>=100000&&result.reconciled===true))
      throw Error("Missing persisted data reconciliation");
    if(key==="recovery" && result.acknowledgedWritesMatched!==true) throw Error("Unverified recovery");
  }
  return required;
}

// Only bounded, aggregate JSON summaries are read. Never echo cloud data or
// attach gcloud stdout to a thrown exception. The repository variable pins
// the digest, so subsequent changes to the object invalidate the release.
export function verifyEvidence(gates,record,bucket,read) {
  for(const gate of gates) {
    const {artifact,sha256,...result}=record[gate];
    if(!/^[a-z0-9][a-z0-9._-]+$/.test(bucket??"") || !artifact.startsWith("gs://"+bucket+"/qualification/") ||
       !artifact.endsWith(".json") || artifact.split("/").includes("..")) throw Error("Invalid evidence location for "+gate);
    let data;
    try {
      const bytes=read(artifact);
      if(bytes.length>1024*1024 || createHash("sha256").update(bytes).digest("hex")!==sha256) throw Error();
      data=JSON.parse(bytes.toString("utf8"));
    } catch {throw Error("Missing or altered evidence for "+gate);}
    if(data?.gate!==gate||data.base!==record.base||data.head!==record.head||!isDeepStrictEqual(data.result,result))
      throw Error("Evidence does not match release gate "+gate);
  }
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {LIVE_SHA:base,GITHUB_SHA:head,RELEASE_QUALIFICATION:input}=process.env;
  if(!sha.test(base)||!sha.test(head)) throw Error("Missing release identity");
  const git=(...args)=>execFileSync("git",args,{encoding:"utf8",maxBuffer:16*1024*1024});
  if(git("rev-parse","HEAD").trim()!==head) throw Error("Checkout and candidate differ");
  git("merge-base","--is-ancestor",base,head);
  const files=git("diff","--no-renames","--name-only","-z",base,head,"--").split("\0").filter(Boolean);
  let record;
  if(input && releaseScope(files).length) {
    try {record=JSON.parse(input);} catch {throw Error("Invalid release qualification metadata");}
  }
  const gates=validateRelease({base,head,files,record});
  if(process.argv[2]==="--verify-artifacts") {
    verifyEvidence(gates,record,process.env.QUALIFICATION_BUCKET,location=>
      execFileSync("gcloud",["storage","cat",location],{stdio:["ignore","pipe","ignore"],maxBuffer:1024*1024,timeout:30000}));
  }
  console.log("Release scope",base,head,files.length,"paths",gates.length?gates.join(", "):"routine");
}
