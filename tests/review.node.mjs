import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync as read,readdirSync} from "node:fs";
import {createHash, randomUUID} from "node:crypto";
import {responseWindow,terminationDeadline,freezeAllowed,timelyCancellation,responseSlaHours} from "../src/lib/policy.ts";
import {baseline,recommend,prescribed,reducedVolume} from "../src/lib/programs/training.ts";
import {passwordHash,verifyPassword,signed,verified} from "../src/server/credentials.mjs";
import {pgData} from "../src/server/pg-data.mjs";
import {validUpload} from "../src/server/file-validation.mjs";

test("strict notice and approval boundaries",()=>{
  const start=new Date("2026-03-28T13:00:00+03:00");
  for(const ms of [-1,0,1]) assert.equal(timelyCancellation(start,new Date(+start-48*3600000-ms)),ms>0);
  for(const [months,max] of [[3,7],[6,14]]) {
    for(const days of [-1,0,1,max,max+1]) {
      assert.equal(freezeAllowed(months,days,false),false);
      assert.equal(freezeAllowed(months,days,true),days>0&&days<=max);
    }
  }
  assert.equal(freezeAllowed(4,1,true),false);
});
test("local response window, holidays, 14 business days",()=>{
  const h=new Set(["2026-12-13"]);
  const status=s=>responseWindow(new Date("2026-12-"+s+"+02:00"),h);
  assert.equal(status("10T09:59"),"closed");
  assert.equal(status("10T10:00"),"open");
  assert.equal(status("10T21:59"),"open");
  assert.equal(status("10T22:00"),"closed");
  assert.equal(status("11T13:59"),"friday-start-unspecified");
  assert.equal(status("11T14:00"),"closed");
  assert.equal(status("12T12:00"),"closed");
  assert.equal(status("13T12:00"),"closed");
  assert.equal(responseSlaHours,48);
  const days=new Set([0,1,2,3,4]);
  assert.equal(terminationDeadline("2026-12-31",days,new Set()),"2026-12-13");
  assert.equal(terminationDeadline("2026-12-31",days,h),"2026-12-10");
});
test("exercise overrides and draft never mutate defaults or source, drop sets keep two",()=>{
  const prefs={...baseline,rep_max:12,rir:2,accessory:60};
  const sets=prescribed(prefs,true);
  assert.equal(sets[0].rest_seconds,60);
  sets[0].reps=4;
  assert.equal(sets[1].reps,10);
  assert.equal(prefs.rep_min,10);
  const draft=reducedVolume([{groups:[{type:"regular",exercises:[{sets}]},{type:"drop_set",exercises:[{sets:sets.slice(1)}]}]}]);
  assert.deepEqual(draft[0].groups.map(g=>g.exercises[0].sets.length),[2,2]);
  assert.equal(sets.length,3);
  assert.equal(recommend(5,34,{load:3,recovery:3}).length,0);
  assert.equal(recommend(5,35,{load:4,recovery:2}).length,3);
});
test("password and recovery tamper resistance",async()=>{
  process.env.SESSION_SECRET=randomUUID();
  const id=randomUUID(), token=signed("recovery",id);
  assert.equal(verified("recovery",token),id);
  assert.equal(verified("session",token),null);
  assert.equal(verified("recovery",randomUUID()+token.slice(36)),null);
  const hash=await passwordHash(id);
  assert.equal(await verifyPassword(id,hash),true);
  assert.equal(await verifyPassword("other",hash),false);
});
test("bound parameters, projection allowlist, typed RPC arguments",async()=>{
  const calls=[];
  const db=pgData(fn=>fn({query:async(sql,args)=>{
    calls.push([sql,args]);
    return sql.includes("pg_proc")?{rowCount:1,rows:[{proretset:false,types:[3802],proargnames:["p_obj"]}]}:{rows:[{result:[{id:1}]}]};
  }}));
  const hostile="a' or true --";
  assert.deepEqual((await db.from("profiles").select("id").eq("id",hostile).single()).data,{id:1});
  assert.ok(!calls[0][0].includes(hostile));
  assert.deepEqual(calls[0][1],[hostile]);
  assert.throws(()=>db.from("profiles").select("id;drop"));
  await db.rpc("save",{p_obj:[1,2]});
  assert.deepEqual(calls.at(-1)[1],["[1,2]"]);
});
test("original logo and upload type checks",async()=>{
  const png=read("public/or/logo.png");
  assert.equal(createHash("sha256").update(png).digest("hex"),"bea9b8c0a07b24182fea749d770a0d4702791d78ed0300e0d090897a5dc82ee9");
  assert.ok(await validUpload(new File([png],"logo.png",{type:"image/png"}),false));
  assert.ok(!await validUpload(new File([png],"video.mp4",{type:"video/mp4"}),true));
  const iso=Buffer.concat([Buffer.alloc(4),Buffer.from("ftypqt  "),Buffer.alloc(16)]);
  assert.ok(await validUpload(new File([iso],"clip.mov",{type:"video/quicktime"}),true));
  assert.ok(!await validUpload(new File([png],"clip.mov",{type:"video/quicktime"}),true));
  assert.ok(!await validUpload(new File([iso],"clip.mov",{type:"video/quicktime"}),false));
  assert.ok(!await validUpload(new File(["<script>alert(1)</script>"],"img.png",{type:"image/png"}),false));
});

test("session signature, expiry, legacy scrypt and secure production attributes",async()=>{
  const {registerHooks}=await import("node:module");
  const hooks=registerHooks({resolve(specifier,context,next){
    if(specifier==="server-only") return {url:"data:text/javascript,export{}",shortCircuit:true};
    return next(specifier,context);
  }});
  try {
    const {signSessionCookie,verifySessionCookie,sessionCookieOptions}=await import("../src/lib/auth/session.ts");
    const legacy=await import("../src/lib/auth/password.ts");
    process.env.SESSION_SECRET=randomUUID();
    const id=randomUUID(), expiry=new Date(Date.now()+60000);
    const raw=signSessionCookie(id,expiry);
    assert.equal(verifySessionCookie(raw).sessionId,id);
    assert.equal(verifySessionCookie(signSessionCookie(id,new Date(Date.now()-1))),null);
    assert.equal(verifySessionCookie(raw.replace(id,randomUUID())),null);
    process.env.NODE_ENV="production";
    const opts=sessionCookieOptions(expiry);
    assert.ok(opts.httpOnly&&opts.secure&&opts.sameSite==="lax");
    process.env.SESSION_SECRET="weak";
    assert.throws(()=>verifySessionCookie(raw));
    const password=randomUUID();
    const hash=await legacy.hashPassword(password);
    assert.equal(await legacy.verifyPassword(password,hash),true);
    assert.equal(await legacy.verifyPassword(password+"x",hash),false);
  } finally {hooks.deregister();}
});

test("verification guard refuses staging, remote hosts and connection overrides",async()=>{
  const {isolatedDatabase}=await import("../scripts/verify/guard.mjs");
  const safe="postgresql://postgres@127.0.0.1:5439/or_verify";
  delete process.env.OR_EPHEMERAL;
  assert.throws(()=>isolatedDatabase(safe));
  process.env.OR_EPHEMERAL="1";
  assert.equal(isolatedDatabase(safe),safe);
  for(const url of [safe+"?host=remote",safe.replace("or_verify","or_review_db"),safe.replace("127.0.0.1","example.com")]) assert.throws(()=>isolatedDatabase(url));
});

test("template structures are independent and require actual prescriptions",async()=>{
  const {outline,categories}=await import("../src/lib/programs/training.ts");
  const {validate}=await import("../src/lib/programs/model.ts");
  assert.equal(categories.length,10);
  assert.ok(categories.includes("נשים") && categories.includes("גברים"));
  for(const category of categories) {
    const base=outline(category);
    assert.ok(base.length);
    assert.ok(validate(category,base).length);
    base[0].name="edited";
    assert.notEqual(outline(category)[0].name,"edited");
  }
  assert.deepEqual(outline("Push/Pull/Legs").map(w=>w.classification),["push","pull","legs"]);
  assert.deepEqual(outline("unknown"),[]);
});

test("client copy retains each source line and table row across the content modules",()=>{
  // DOCX extraction and Markdown differ in list, checkbox, whitespace and table markup.
  const normalize=s=>s.normalize("NFC").replace(/[^א-תa-zA-Z0-9]/gu,"");
  const flatten=node=>typeof node==="object"?Object.values(node).map(flatten).join(""):normalize(String(node));
  function check(source,target,ranges,adaptations={}) {
    const lines=read("docs/specification/client-source/"+source+".md","utf8").split(/\r?\n/);
    const content=flatten(JSON.parse(read("src/content/"+target+".json","utf8")));
    for(const [first,last] of ranges) for(let i=first;i<=last;i++){
      assert.ok(lines[i-1],source+" missing line "+i);
      const line=lines[i-1].replace(/^כן \/ \[ \] לא — /,"");
      const adaptation=adaptations[i];
      if(adaptation) {
        assert.match(line,adaptation.original);
        assert.ok(!content.includes(normalize(line)),source+" outdated line "+i);
      }
      assert.ok(content.includes(normalize(adaptation?.current??line)),source+" line "+i);
    }
  }
  check("plans-and-packages-v2","plans",[[4,10],[12,12],[14,17],[19,24],[26,26],[28,31],[33,36],[38,42]]);
  check("welcome-messages-v2","welcome",[[9,13],[15,19]]);
  check("updated-terms","terms-v2",[[2,16]]);
  check("measurement-guide","measurements",[[2,28]]);
  // Part E uses the updated terms above. Check each source substitution
  // explicitly, in agreement with the full paragraph test in intake-source.test.ts.
  const {hours}=JSON.parse(read("src/content/welcome.json","utf8"));
  // Line 82, the request to attach a medical certificate, was taken out by the owner on 24.12.2026: Or reads the declaration.
  assert.match(read("docs/specification/client-source/onboarding-questionnaire.md","utf8").split(/\r?\n/)[81],/^אם סומנה תשובה.*יש לצרף אישור רפואי/);
  check("onboarding-questionnaire","intake",[[3,58],[78,81],[83,107]],{
    93:{original:/^## 5\. הורדת האפליקציה והתחברות$/,current:"5. כניסה לאפליקציה"},
    94:{original:/יישלח אליך קישור להורדת האפליקציה/,current:"אפשר להיכנס לאפליקציה מהדפדפן עם פרטי החשבון שלך. כדאי לשמור את עמוד הכניסה במועדפים כדי לחזור ולעדכן את הנתונים."},
    103:{original:/שעות מענה בוואטסאפ.*09:00/,current:hours+" אין מענה בשבתות ובחגים. הודעות שנשלחות מחוץ לשעות אלה ייענו ביום הפעילות הבא."}
  });
});

test("owner factor uses RFC 6238 counters and refuses stale or invalid codes",async()=>{
  const {matchedCounter}=await import("../src/server/otp.mjs");
  const seed="GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  assert.equal(matchedCounter(seed,"287082",59000),1);
  assert.equal(matchedCounter(seed,"081804",1111111109000),37037036);
  assert.equal(matchedCounter(seed,"287082",91000),null);
  assert.equal(matchedCounter(undefined,"287082",59000),null);
  assert.equal(matchedCounter(seed,"287082x",59000),null);
});

import {summarizeCodeql} from "../scripts/verify/codeql-results.mjs";

test("SARIF security severity blocks high findings even at warning level",()=>{
  const rules=[{id:"high",properties:{"security-severity":"7.0"}},
    {id:"low",properties:{"security-severity":"6.9"}},
    {id:"problem",defaultConfiguration:{level:"error"}}];
  const run={tool:{driver:{name:"CodeQL",rules}},results:[
    {ruleId:"high",level:"warning"},{ruleIndex:1},{ruleId:"problem"},{ruleId:"low",properties:{"security-severity":"9.0"}}
  ]};
  assert.deepEqual(summarizeCodeql({runs:[run]}),{findings:4,errors:1,highOrCritical:2,reviewed:0,blocking:3});
  assert.equal(summarizeCodeql({runs:[{...run,results:[]}]}).blocking,0);
  const at=(uri,text)=>({physicalLocation:{artifactLocation:{uri}},message:{text}});
  const flow=(uri,text)=>({threadFlows:[{locations:[{location:at(uri,text)}]}]});
  const cookie=flow("src/server/auth.ts",'store.get("or_mfa")');
  const hash=codeFlows=>summarizeCodeql({runs:[{tool:{driver:{name:"CodeQL",
    rules:[{id:"js/insufficient-password-hash",properties:{"security-severity":"8.1"}}]}},
    results:[{ruleId:"js/insufficient-password-hash",locations:[at("src/lib/auth/session.ts")],codeFlows}]}]});
  assert.equal(hash([cookie]).blocking,0);
  assert.equal(hash([cookie]).reviewed,1);
  for(const flows of [undefined,[],[cookie,flow("src/server/auth.ts","input.password")],[flow("src/app/x.ts",'store.get("or_mfa")')]]) assert.equal(hash(flows).blocking,1);
  assert.throws(()=>summarizeCodeql({runs:[]}));
  assert.throws(()=>summarizeCodeql({runs:[{...run,results:[{ruleId:"unknown"}]}]}));
  assert.throws(()=>summarizeCodeql({runs:[{...run,invocations:[{executionSuccessful:false}]}]}));
});

test("Docker and Actions references are immutable and scans receive no deploy authority",()=>{
  for(const file of ["Dockerfile","docker/verify.Dockerfile"]) for(const line of read(file,"utf8").split("\n").filter(s=>/^FROM /i.test(s))) {
    assert.match(line,/@sha256:[a-f0-9]{64}(?:\s|$)/);
  }
  for(const file of readdirSync(".github/workflows").filter(name=>/\.ya?ml$/.test(name))) {
    const workflow=read(".github/workflows/"+file,"utf8");
    for(const [,action] of workflow.matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)/gm)) {
      assert.match(action,/^(?:\.\/|[^@]+@[a-f0-9]{40}$)/,file);
    }
  }
  const deploy=read(".github/workflows/deploy.yml","utf8");
  const scan=deploy.split("  verify-container-security:\n")[1].split("  release-scope:\n")[0];
  assert.match(scan,/permissions: \{\}/);
  assert.doesNotMatch(scan,/id-token:|google-github-actions|checkout@|docker\.sock|secrets\./);
  assert.match(scan,/sha256sum --check --strict/);
  assert.match(scan,/aquasec\/trivy@sha256:[a-f0-9]{64}/);
  assert.match(scan,/--exit-code 1 --ignore-unfixed --severity HIGH,CRITICAL/);
  assert.match(deploy,/  migrate-and-promote:\n(?:    .*\n)*?    needs: \[.*verify-container-security/);
  for(const path of [".dockerignore",".gcloudignore",".gitignore"]) {
    const lines=read(path,"utf8").split("\n");
    assert.ok(lines.includes("gha-creds-*.json"));
    assert.ok(lines.some(line=>line.startsWith(".review-credentials")));
  }
});
