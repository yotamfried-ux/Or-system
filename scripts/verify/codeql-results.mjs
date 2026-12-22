// CodeQL security severity and SARIF result level are independent.
// Read only a local report. Never print messages, snippets or source paths.
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";

// The or_mfa cookie holds a random session id. session.ts signs it with HMAC-SHA-256.
// CodeQL takes the name for a password. Accept that one data flow only: any other
// source reaching the same line still blocks.
function reviewed(id,item) {
  const uri=location=>location?.physicalLocation?.artifactLocation?.uri;
  return id==="js/insufficient-password-hash" && item.locations?.length===1 &&
    uri(item.locations[0])==="src/lib/auth/session.ts" && item.codeFlows?.length>0 &&
    item.codeFlows.every(flow=>flow.threadFlows?.length>0 && flow.threadFlows.every(thread=>{
      const source=thread.locations?.[0]?.location;
      return uri(source)==="src/server/auth.ts" && source.message?.text==='store.get("or_mfa")';
    }));
}

export function summarizeCodeql(report) {
  const invalid=()=>{throw new Error("Invalid or incomplete CodeQL report");};
  if(!Array.isArray(report?.runs)||!report.runs.length) invalid();
  const counts={findings:0,errors:0,highOrCritical:0,reviewed:0,blocking:0};
  for(const run of report.runs) {
    const driver=run?.tool?.driver;
    if(driver?.name!=="CodeQL"||!Array.isArray(run.results)||
       run.invocations?.some(inv=>inv.executionSuccessful===false)) invalid();
    const sources=[driver,...(run.tool.extensions??[])];
    const rules=new Map();
    for(const source of sources) for(const rule of source.rules??[]) {
      if(!rule?.id) invalid();
      if(!rules.has(rule.id)) rules.set(rule.id,[]);
      rules.get(rule.id).push(rule);
    }
    if(!rules.size) invalid();
    for(const item of run.results) {
      const id=item?.ruleId??item?.rule?.id??driver.rules?.[item?.ruleIndex]?.id;
      const candidates=rules.get(id);
      if(!candidates) invalid();
      const levels=candidates.map(rule=>item.level??rule.defaultConfiguration?.level??"warning");
      if(levels.some(level=>!["error","warning","note","none"].includes(level))) invalid();
      const scores=[item,...candidates].map(r=>r.properties?.["security-severity"]).filter(x=>x!==undefined);
      if(scores.some(s=>!/^\d+(\.\d+)?$/.test(String(s))||Number(s)>10)) invalid();
      const error=levels.includes("error");
      const high=scores.some(score=>Number(score)>=7);
      counts.findings++;
      if(error) counts.errors++;
      if(high) counts.highOrCritical++;
      if(error||high) counts[reviewed(id,item)?"reviewed":"blocking"]++;
    }
  }
  return counts;
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const counts=summarizeCodeql(JSON.parse(readFileSync(process.argv[2],"utf8")));
    console.log("### CodeQL security-extended");
    console.log(`- Findings ${counts.findings}`);
    console.log(`- Error level ${counts.errors}`);
    console.log(`- Security score 7.0 or higher ${counts.highOrCritical}`);
    console.log(`- Reviewed false positives ${counts.reviewed}`);
    console.log(`- Blocking results ${counts.blocking}`);
    if(counts.blocking) process.exitCode=1;
  } catch {
    console.error("CodeQL analysis is missing, invalid or incomplete.");
    process.exitCode=2;
  }
}
