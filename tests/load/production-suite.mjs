// Synthetic, disposable loopback PG15 and Next production build only.
// Start via scripts/verify/with-app.mjs on a fresh, isolated verification DB.
import { measure, percentiles } from "./stages.mjs";
import { observe } from "./resources.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { Client } from "pg";
import { db, synthetic } from "../../scripts/verify/fixture.mjs";
import { isolatedDatabase } from "../../scripts/verify/guard.mjs";

const app = process.env.OR_TEST_APP_URL;
assert.match(app ?? "", /^http:\/\/127\.0\.0\.1:\d+$/);
const runtime=new URL(isolatedDatabase(process.env.CLOUD_SQL_DATABASE_URL));
assert.equal(runtime.port,new URL(db).port);
assert.equal(runtime.username,"or_runtime");
assert.equal(process.env.LEADS_ENABLED,"on","requires the isolated intake fixture");
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
const report={sha:git("rev-parse","HEAD"),dirty:Boolean(git("status","--porcelain")),stages:[]};
const client=new Client({connectionString:db});
const monitor=new Client({connectionString:db});
const started=performance.now();
const ms=(n)=>Math.round(n*100)/100;
const query=(sql,params=[])=>client.query(sql,params);
const scalar=async(sql,params)=> (await query(sql,params)).rows[0].n;
let bodyBytes=0;
const request=async (path,init={})=>{
  const res=await fetch(app+path,{...init,redirect:"manual",signal:AbortSignal.timeout(30000)});
  const text=await res.text(); // Measure the full response, including streamed server components.
  bodyBytes+=Buffer.byteLength(text);
  return {status:res.status,text};
};

async function stage(...args) {
  const before=bodyBytes;
  const result=await measure(report,...args);
  if(result.name!=="coach_login") result.decodedBodyBytes=bodyBytes-before;
}

async function run() {
  await client.connect();
  await monitor.connect();
  stopObserving=await observe(monitor);
  assert.equal(await scalar("select count(*)::int n from coach_trainees"),0,"use a fresh fixture");
  assert.equal(await scalar("select count(*)::int n from or_private.owner_grants"),0);
  const account=await synthetic(randomUUID()+"@e2e.or.test",randomUUID(),true,true);
  await query("insert into or_private.owner_grants(profile_id) values($1)",[account.id]);
  const password=randomUUID();
  const actor=await synthetic(randomUUID()+"@e2e.or.test",password,true);
  // Separate non-owner coach browser sign-ins. No production credentials or MFA changes.
  const signIn=[];
  const browser=await chromium.launch({executablePath:process.env.TEST_CHROMIUM||undefined});
  try {
    await stage("coach_login",2,4,async()=>{
      const page=await browser.newPage();
      try {
        await page.goto(app+"/login");
        await page.getByLabel("אימייל").fill(actor.email);
        await page.getByLabel("סיסמה").fill(password);
        const submitted=performance.now();
        await page.getByRole("button",{name:"כניסה"}).click();
        await page.waitForURL(app+"/coach");
        await page.getByRole("navigation",{name:"תמונת מצב"}).waitFor();
        signIn.push(performance.now()-submitted);
        return true;
      } finally { await page.close(); }
    });
    if(signIn.length) report.submitToAgenda={count:signIn.length,...percentiles(signIn)};
  } finally { await browser.close(); }

  const cookie={cookie:"or_session="+account.token};
  async function page(path,marker,headers=cookie) {
    const result=await request(path,{headers});
    return result.status===200 ? result.text.includes(marker) && !result.text.includes('id="__next_error__"') : result.status;
  }
  const dashboard=()=>page("/coach",'id="agenda"');
  const customers=()=>page("/coach/clients","רשימת מתאמנים ומתאמנות");
  const lookup=async (query,total)=>{
    const res=await request("/api/v1/owner/customers?query="+encodeURIComponent(query),{headers:cookie});
    if(res.status!==200) return res.status;
    const data=JSON.parse(res.text);
    return data.total===total && data.rows.length===Math.min(25,total) && data.rows.every(r=>r.name.includes(query));
  };
  await stage("unauthenticated_session",1,1,async()=> (await request("/api/v1/owner/customers")).status===401);
  let previous=0;
  for(const target of [25,100,500]) {
    // Independent IDs and exact deltas. Other fixture data must never join a load stage.
    const rows=Array.from({length:target-previous},(_,i)=>({id:randomUUID(),name:"מתאמן "+String(previous+i+1).padStart(3,"0")}));
    const ids=rows.map(r=>r.id);
    await query("begin");
    try {
      await query("insert into auth.users(id,email) select x,x::text||'@e2e.or.test' from unnest($1::uuid[]) x",[ids]);
      await query("insert into coach_trainees(coach_id,trainee_id) select $1,x from unnest($2::uuid[]) x",[account.id,ids]);
      await query(`insert into onboarding(relationship_id,full_name) select r.id,t.name
        from unnest($1::uuid[],$2::text[]) t(id,name) join coach_trainees r on r.trainee_id=t.id`,[ids,rows.map(r=>r.name)]);
      await query(`insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months,remaining_sessions,initial_sessions)
        select id,'premium',current_date-5,current_date+60,3,12,12 from coach_trainees where trainee_id=any($1)`,[ids]);
      assert.equal(await scalar("select count(*)::int n from coach_trainees where coach_id=$1",[account.id]),target);
      await query("commit");
    } catch(err) { await query("rollback"); throw err; }
    previous=target;
    await stage("owner_dashboard_"+target,1,20,dashboard);
    await stage("owner_clients_"+target,1,20,customers);
    await stage("filtered_api_"+target,3,12,()=>lookup("מתאמן 0",Math.min(target,99)));
  }
  const scoped="/api/v1/owner/customers?quick=all&tier=premium&status=active&expiring_within_days=90&sort=expiry";
  await stage("combined_count",3,12,async()=>{
    const res=await request(scoped+"&mode=count",{headers:cookie});
    return res.status===200 && JSON.parse(res.text).total===500;
  });
  await stage("combined_tail",3,12,async()=>{
    const res=await request(scoped+"&offset=499",{headers:cookie});
    if(res.status!==200) return res.status;
    const data=JSON.parse(res.text);
    return data.total===500 && data.rows.length===1 && data.rows[0].tier==="premium";
  });
  await stage("invalid_filter",1,1,async()=> (await request(scoped+"&tier=basic",{headers:cookie})).status===400);
  await stage("owner_search_500",1,20,()=>page("/coach/clients?q="+encodeURIComponent("מתאמן 500"),"מתאמן 500"));
  await stage("owner_dashboard_burst",15,75,dashboard);
  await stage("owner_clients_burst",15,75,()=>page("/coach/clients?page=2","מתאמן 026"));
  await stage("owner_dashboard_recovery",1,10,dashboard);

  const landing=JSON.parse(readFileSync("src/content/landing-cms-2026-12-12.json","utf8"));
  const draft=await account.client.rpc("save_landing_draft_v1",{p_expected_revision:0,p_content:landing});
  assert.ifError(draft.error);
  const live=await account.client.rpc("publish_landing_v1",{p_request_id:randomUUID(),p_expected_revision:draft.data.revision});
  assert.ifError(live.error);
  await stage("liveness",5,100,()=>page("/api/v1/health",'"status":"ok"',{}));
  await stage("readiness",10,100,()=>page("/api/v1/health?ready=1",'"database":"ok"',{}));
  const landingPage=()=>page("/",'id="sec-closing"',{});
  await stage("landing_burst",25,150,landingPage);
  const leads=Array.from({length:50},()=>randomUUID());
  const submit=async i=>{
    const id=leads[i];
    const res=await request("/api/v1/leads",{method:"POST",
      headers:{"content-type":"application/json",origin:app,"x-forwarded-for":"198.51.100."+(i+1)},
      body:JSON.stringify({id,name:"Load Lead "+i,contactKind:"phone",contact:"0500000001",message:"synthetic",noticeVersion:1,website:""})});
    return res.status===201 ? JSON.parse(res.text).id===id : res.status;
  };
  await stage("lead_intake",10,50,submit);
  await stage("lead_retry",5,50,submit);
  report.distinctLeads=await scalar("select count(distinct id)::int n from landing_leads where id=any($1)",[leads]);
  await stage("landing_spike",50,200,landingPage);
  await stage("recovery_readiness",5,50,()=>page("/api/v1/health?ready=1",'"database":"ok"',{}));
}

let stopObserving;
try { await run(); }
finally {
  try { if(stopObserving) report.resources=await stopObserving(); }
  finally { await Promise.all([client.end(),monitor.end()]); }
  report.elapsedMs=ms(performance.now()-started);
  console.log(JSON.stringify(report));
}
assert.equal(report.distinctLeads,50);
assert(report.stages.every(s=>Object.keys(s.errors).length===0),"see failed HTTP stages");
