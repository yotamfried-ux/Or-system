// ADR 0001, B13–B15 (owner decision 2026-12-03: exports need a live owner session, no TOTP step-up — migration 20261203000000): server-side XLSX generation,
// one-time download and independent workbook readback against local Supabase.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";

const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key, SUPABASE_SECRET_KEY: secret,
  OR_TEST_DB_URL: db, OR_TEST_APP_URL: app } = process.env;
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const admin = createClient(url, secret, options);
const ok = (r, what) => { assert.equal(r.error, null, `${what}: ${r.error?.code ?? r.error?.message}`); return r.data; };
const sql = (s) => execFileSync(process.env.OR_TEST_PSQL ?? "psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", db, "-c", s],
  { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

function totp(base32) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of base32.replace(/=+$/, "")) bits += alphabet.indexOf(ch).toString(2).padStart(5, "0");
  const keyBytes = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = createHmac("sha1", keyBytes).update(counter).digest();
  const o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, "0");
}

async function account(label, coach = false) {
  const email = `${label}.${randomUUID()}@example.com`;
  const password = `Synthetic-${randomUUID()}-Only!`;
  const { user } = ok(await admin.auth.admin.createUser({ email, password, email_confirm: true }), "create user");
  if (coach) sql(`update public.profiles set role='coach' where id='${user.id}'`);
  const client = createClient(url, key, options);
  const { session } = ok(await client.auth.signInWithPassword({ email, password }), "sign in");
  return { email, user, client, token: session.access_token };
}

const call = (path, token, body, method = "POST") => fetch(`${app}${path}`, {
  method, headers: { ...(token && { authorization: `Bearer ${token}` }), "content-type": "application/json" },
  ...(body && { body: JSON.stringify(body) }),
});

function readBook(bytes) {
  const dir = mkdtempSync(join(tmpdir(), "or-int-"));
  const file = join(dir, "book.xlsx");
  writeFileSync(file, bytes);
  return JSON.parse(execFileSync(process.env.OR_TEST_PYTHON ?? "python3", ["-I", "tests/tools/read_xlsx.py", file], { encoding: "utf8" }));
}

test("owner exports need an owner (no step-up) and download exactly once", async (t) => {
  const owner = await account("owner", true);
  const trainee = await account("trainee");
  ok(await admin.rpc("grant_owner_v1", { p_profile_id: owner.user.id }), "grant owner");
  const invite = ok(await owner.client.rpc("create_invitation_v1", { p_email: trainee.email }), "invite");
  ok(await trainee.client.rpc("accept_invitation_v1", { p_token: invite.token }), "accept");
  const exportBody = { id: randomUUID(), kind: "customers", filters: {}, columns: ["name", "status", "remaining_sessions"] };

  await t.test("aal1 owner may export without step-up; non-owners are refused", async () => {
    const r1 = await call("/api/v1/exports", owner.token, { ...exportBody, id: randomUUID() });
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

  const factor = ok(await owner.client.auth.mfa.enroll({ factorType: "totp", friendlyName: `t-${randomUUID()}` }), "enroll");
  ok(await owner.client.auth.mfa.challengeAndVerify({ factorId: factor.id, code: totp(factor.totp.secret) }), "verify");
  const stepped = ok(await owner.client.auth.getSession(), "session").session.access_token;

  await t.test("customer export is generated server-side and downloads once", async () => {
    const created = await call("/api/v1/exports", stepped, exportBody);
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
    const created = await call("/api/v1/exports", stepped, {
      id: randomUUID(), kind: "financial", filters: { from: "2026-01-01", to: today }, columns: ["summary", "payments"],
    });
    assert.equal(created.status, 201);
    const job = await created.json();
    const download = await call(`/api/v1/exports/${job.id}/download`, stepped, { token: job.downloadToken });
    assert.deepEqual(Object.keys(readBook(Buffer.from(await download.arrayBuffer()))), ["סיכום", "תשלומים"]);
  });

  await t.test("approved access request is delivered only to the requester", async () => {
    const requestId = randomUUID();
    ok(await trainee.client.rpc("submit_privacy_request_v1", { p_id: requestId, p_kind: "access" }), "submit");
    const early = await call(`/api/v1/privacy-requests/${requestId}/export`, trainee.token, { id: randomUUID() });
    assert.equal(early.status, 404, "not deliverable before approval");
    ok(await owner.client.rpc("decide_privacy_request_v1", { p_id: requestId, p_decision: "approved", p_reason: "identity verified (synthetic)" }), "approve");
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
    const r = await call("/api/v1/exports", stepped, { ...exportBody, id: randomUUID() });
    assert.equal(r.status, 403);
    assert.equal((await r.json()).error.code, "owner_required");
  });
});
