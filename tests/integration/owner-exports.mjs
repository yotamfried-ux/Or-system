// ADR 0001, B13–B15 (owner decision 2026-12-03: exports need a live owner session, no TOTP step-up — migration 20261203000000): server-side XLSX generation,
// one-time download and independent workbook readback against isolated PostgreSQL.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {admin,synthetic,db} from "../../scripts/verify/fixture.mjs";
const {OR_TEST_APP_URL:app}=process.env;
assert.match(app ?? "", /^http:\/\/127\.0\.0\.1:\d+$/, "isolated app required");
const ok = (r, what) => { assert.equal(r.error, null, `${what}: ${r.error?.code ?? r.error?.message}`); return r.data; };
const sql = (s) => execFileSync(process.env.OR_TEST_PSQL ?? "psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", db, "-c", s],
  { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

async function account(label, coach = false, stepUp = false) {
  const email = `${label}.${randomUUID()}@example.com`;
  const password = `Synthetic-${randomUUID()}-Only!`;
  return synthetic(email,password,coach,stepUp);
}

const call = (path, token, body, method = "POST") => fetch(`${app}${path}`, {
  method, headers: { origin:app,...(token && { cookie: `or_session=${token}` }), "content-type": "application/json" },
  ...(body && { body: JSON.stringify(body) }),
});

async function confirm(token,body) {
  const scope={...body,filters:{...body.filters,part:1}};
  const check=await call("/api/v1/exports",token,{...scope,preview:true});
  if(!check.ok) return check;
  const {preview,rowCount}=await check.json();
  const r=await call("/api/v1/exports",token,{...scope,preview});
  if(r.ok) assert.equal((await r.clone().json()).rowCount,rowCount);
  return r;
}

function readBook(bytes) {
  const dir = mkdtempSync(join(tmpdir(), "or-int-"));
  const file = join(dir, "book.xlsx");
  try {
    writeFileSync(file, bytes);
    return JSON.parse(execFileSync(process.env.OR_TEST_PYTHON ?? "python3", ["-I", "tests/tools/read_xlsx.py", file], { encoding: "utf8" }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("owner exports need an owner (no step-up) and download exactly once", async (t) => {
  const owner = await account("owner", true);
  const trainee = await account("trainee");
  ok(await admin.rpc("grant_owner_v1", { p_profile_id: owner.user.id }), "grant owner");
  const invite = ok(await owner.client.rpc("create_invitation_v1", { p_email: trainee.email }), "invite");
  const relationship = ok(await trainee.client.rpc("accept_invitation_v1", { p_token: invite.token }), "accept");
  const customers = (actor, mode) => call(`/api/v1/owner/customers?mode=${mode}&status=onboarding&sort=expiry`,
    actor?.token, undefined, "GET");
  await t.test("owner list and count keep contacts and totals private across roles", async () => {
    const coach = await account("other-coach", true);
    for (const mode of ["list", "count"]) {
      for (const [actor, status] of [[null, 401], [trainee, 403], [coach, 403]]) {
        const response = await customers(actor, mode);
        assert.equal(response.status, status);
        assert.equal(response.headers.get("cache-control"), "private, no-store");
        assert.deepEqual(Object.keys(await response.json()), ["error"]);
      }
    }
    const allowed = await customers(owner, "list");
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get("cache-control"), "private, no-store");
    const page = await allowed.json();
    const count = await customers(owner, "count");
    assert.equal(count.status, 200);
    assert.deepEqual(await count.json(), { total: page.total });
    assert(page.total >= 1);
    // Stable pagination also works on an already-populated review database.
    let offset = 0;
    let current = page;
    while (!current.rows.some(row => row.relationship_id === relationship) && offset + page.limit < page.total) {
      offset += page.limit;
      const next = await call(`/api/v1/owner/customers?status=onboarding&sort=expiry&offset=${offset}`,owner.token,undefined,"GET");
      assert.equal(next.status, 200);
      current = await next.json();
    }
    const own = current.rows.find(row => row.relationship_id === relationship);
    assert.equal(own?.status, "onboarding");
    for (const key of ["coach_id","trainee_id","motivation","health","password_hash"]) assert(!(key in own));
  });
  const exportBody = { id: randomUUID(), kind: "customers", filters: {}, columns: ["name", "status", "remaining_sessions"] };

  await t.test("aal1 owner may export without step-up; non-owners are refused", async () => {
    const r1 = await confirm(owner.token, { ...exportBody, id: randomUUID() });
    assert.equal(r1.status, 201);
    const j1 = await r1.json();
    assert.equal(j1.state, "ready");
    const d1 = await call(`/api/v1/exports/${j1.id}/download`, owner.token, { token: j1.downloadToken });
    assert.equal(d1.status, 200);
    const r2 = await call("/api/v1/exports", trainee.token, { ...exportBody, id: randomUUID() });
    assert.equal(r2.status, 403);
    assert.equal((await r2.json()).error.code, "owner_required");
    assert.equal((await call("/api/v1/exports", null, exportBody)).status, 401);
  });

  const stepped = owner.token;
  await t.test("customer export is generated server-side and downloads once", async () => {
    const created = await confirm(stepped, exportBody);
    assert.equal(created.status, 201);
    const job = await created.json();
    assert.equal(job.state, "ready");
    assert.match(job.downloadToken, /^[0-9a-f]{64}$/);

    assert.equal((await call(`/api/v1/exports/${job.id}/download`, trainee.token, { token: job.downloadToken })).status, 403);
    const download = await call(`/api/v1/exports/${job.id}/download`, stepped, { token: job.downloadToken });
    assert.equal(download.status, 200);
    assert.equal(download.headers.get("content-type"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    assert.equal(download.headers.get("cache-control"), "private, no-store");
    assert.match(download.headers.get("content-disposition"), /^attachment; filename="or-customers-\d{4}-\d{2}-\d{2}\.xlsx"$/);
    const book = readBook(Buffer.from(await download.arrayBuffer()));
    assert.equal(book["לקוחות"].rtl, true);
    assert.equal(book["לקוחות"].language, "he-IL");
    assert.deepEqual(book["לקוחות"].tables, [{range:"A1:C"+(job.rowCount+1),
      headers:["שם","סטטוס","אימונים שנותרו"],headerRows:1}]);
    assert.equal(book["לקוחות"].rows.length, job.rowCount + 1);
    assert.deepEqual(book["לקוחות"].rows[0].map((c) => c.v), ["שם", "סטטוס", "אימונים שנותרו"]);
    assert.ok(!JSON.stringify(book).includes(trainee.email), "no contact data in workbook");

    const again = await call(`/api/v1/exports/${job.id}/download`, stepped, { token: job.downloadToken });
    assert.equal(again.status, 410);
    const status = await call(`/api/v1/exports/${job.id}`, stepped, null, "GET");
    assert.equal((await status.json()).state, "downloaded");
    assert.equal(sql(`select count(*) from or_private.export_jobs where id='${job.id}' and file is not null`), "0");
  });

  await t.test("financial export reads back with the summary sheet", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const created = await confirm(stepped, {
      id: randomUUID(), kind: "financial", filters: { from: today.slice(0,4)+"-01-01", to: today }, columns: ["summary", "payments"],
    });
    assert.equal(created.status, 201);
    const job = await created.json();
    const download = await call(`/api/v1/exports/${job.id}/download`, stepped, { token: job.downloadToken });
    assert.deepEqual(Object.keys(readBook(Buffer.from(await download.arrayBuffer()))), ["סיכום", "תשלומים"]);
  });

  await t.test("approved access request is delivered only to the requester", async () => {
    const steppedOwner = await account("owner-stepped", true, true);
    ok(await admin.rpc("grant_owner_v1", { p_profile_id: steppedOwner.user.id }), "grant stepped owner");
    const requestId = randomUUID();
    ok(await trainee.client.rpc("submit_privacy_request_v1", { p_id: requestId, p_kind: "access" }), "submit");
    const early = await call(`/api/v1/privacy-requests/${requestId}/export`, trainee.token, { id: randomUUID() });
    assert.equal(early.status, 404, "not deliverable before approval");
    ok(await steppedOwner.client.rpc("decide_privacy_request_v1", { p_id: requestId, p_decision: "approved", p_reason: "identity verified (synthetic)" }), "approve");
    const ownerTry = await call(`/api/v1/privacy-requests/${requestId}/export`, stepped, { id: randomUUID() });
    assert.equal(ownerTry.status, 404, "owner cannot generate the subject's file");
    const created = await call(`/api/v1/privacy-requests/${requestId}/export`, trainee.token, { id: randomUUID() });
    assert.equal(created.status, 201);
    const job = await created.json();
    assert.notEqual((await call(`/api/v1/exports/${job.id}/download`, stepped, { token: job.downloadToken })).status, 200, "owner cannot download it");
    const download = await call(`/api/v1/exports/${job.id}/download`, trainee.token, { token: job.downloadToken });
    assert.equal(download.status, 200);
    assert.match(download.headers.get("content-disposition"), /or-my-data-/);
    const book = readBook(Buffer.from(await download.arrayBuffer()));
    assert.ok(book["פרופיל"] && book["בקשות פרטיות"], "subject sections present");
    assert.equal(book["בקשות פרטיות"].rows[1][0].v, "access");
  });

  await t.test("revoked owner grant is refused on the next call", async () => {
    ok(await admin.rpc("revoke_owner_v1", { p_profile_id: owner.user.id }), "revoke");
    for (const mode of ["list","count"]) {
      const denied = await customers(owner, mode);
      assert.equal(denied.status,403);
      assert.deepEqual(await denied.json(),{error:"owner_required"});
    }
    const r = await confirm(stepped, { ...exportBody, id: randomUUID() });
    assert.equal(r.status, 403);
    assert.equal((await r.json()).error.code, "owner_required");
  });
});


test("confirmed owner scopes, stale preview, response loss, expiry and consumption",async()=>{
  const owner=await account("recovery",true);
  ok(await admin.rpc("grant_owner_v1",{p_profile_id:owner.id}),"grant");
  const endpoint="/api/v1/exports";
  const scope={id:randomUUID(),kind:"customers",filters:{part:1,query:owner.id},columns:["name"]};
  const post=body=>call(endpoint,owner.token,body);
  assert.equal((await post(scope)).status,409);
  const preview=async body=>{
    const response=await post({...body,preview:true});
    assert.equal(response.status,200);
    return {...body,preview:(await response.json()).preview};
  };
  const prior=await preview(scope);
  assert.equal((await post({...prior,columns:["status"]})).status,409);
  assert.equal(sql(`select state from or_private.export_jobs where id='${scope.id}'`),"failed");
  const first=await preview({...scope,id:randomUUID()});
  const ready=await post(first);
  assert.equal(ready.status,201);
  const old=await ready.json();
  const retry=await post(first);
  const latest=await retry.json();
  assert.equal(latest.state,"ready");
  assert.ok(latest.downloadToken && old.downloadToken!==latest.downloadToken);
  const download=token=>call(endpoint+"/"+first.id+"/download",owner.token,{token});
  assert.equal((await download(old.downloadToken)).status,404);
  assert.equal((await download(latest.downloadToken)).status,200);
  assert.equal((await (await post(first)).json()).state,"downloaded");
  const exp=await preview({...scope,id:randomUUID()});
  assert.equal((await post(exp)).status,201);
  sql(`update or_private.export_jobs set expires_at=clock_timestamp()-interval '1 second' where id='${exp.id}'`);
  assert.equal((await (await post(exp)).json()).state,"expired");
  assert.equal(sql(`select count(*) from or_private.export_jobs where id in ('${first.id}','${exp.id}') and file is not null`),"0");
});
