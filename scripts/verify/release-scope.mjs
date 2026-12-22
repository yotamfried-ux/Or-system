// Decide which deep qualification a release needs, from the diff between the
// serving commit and the candidate, and refuse the release unless each of them
// passed in this same workflow run, and therefore on exactly this commit.
import {execFileSync} from "node:child_process";
import {appendFileSync} from "node:fs";
import {pathToFileURL} from "node:url";

const sha=/^[a-f0-9]{40}$/;
// Gate -> job in deploy.yml that proves it.
export const gateJobs={
  populatedMigration:"qualify-upgrade",
  mixedRelease:"qualify-compatibility",
  mixedLoad:"qualify-load",
  recovery:"qualify-recovery",
};
export const alwaysRequired=["preflight","release-scope","build-candidate","verify-static","verify-db",
  "verify-integration-gcs","verify-browser-e2e","verify-visual-and-a11y","verify-container-security"];

export function releaseScope(files) {
  const required=new Set();
  for(const file of files) {
    const migration=/^(supabase\/migrations\/|scripts\/db\/)/.test(file);
    if(migration) {
      required.add("populatedMigration");
      required.add("mixedRelease");
    }
    const dataRoute=/^src\/app\/.*\/(actions|route|page)\.(ts|tsx)$/.test(file) && /^src\/app\/\((coach|trainee)\)/.test(file);
    if(migration||dataRoute||/^((src\/(server|lib|app\/api)\/)|(tests\/load\/)|Dockerfile$|scripts\/ops\/(setup-cloud-scheduler|promote-candidate|platform-image)\.)/.test(file)) {
      required.add("mixedLoad");
      required.add("recovery");
    }
  }
  return Array.from(required).sort();
}

// needs is GitHub's own record of this run: {job:{result}}. An absent, skipped,
// cancelled or failed job never counts as a pass.
export function validateRelease({base,head,files,needs}) {
  if(!sha.test(base??"")||!sha.test(head??"")) throw Error("Missing release identity");
  const gates=releaseScope(files);
  for(const job of [...alwaysRequired,...gates.map(gate=>gateJobs[gate])]) {
    if(needs?.[job]?.result!=="success") throw Error("Release blocked: "+job+" did not pass");
  }
  return gates;
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {LIVE_SHA:base,GITHUB_SHA:head,NEEDS:input,GITHUB_OUTPUT:output}=process.env;
  if(!sha.test(base??"")||!sha.test(head??"")) throw Error("Missing release identity");
  const git=(...args)=>execFileSync("git",args,{encoding:"utf8",maxBuffer:16*1024*1024});
  if(git("rev-parse","HEAD").trim()!==head) throw Error("Checkout and candidate differ");
  git("merge-base","--is-ancestor",base,head);
  const files=git("diff","--no-renames","--name-only","-z",base,head,"--").split("\0").filter(Boolean);
  const plan=process.argv[2]==="--plan";
  const gates=plan?releaseScope(files):validateRelease({base,head,files,needs:JSON.parse(input??"null")});
  if(plan&&output) appendFileSync(output,"gates="+JSON.stringify(gates)+"\n");
  console.log(plan?"Release needs":"Release verified",base,head,files.length,"paths",gates.length?gates.join(", "):"routine");
}
