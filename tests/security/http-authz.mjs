// HTTP-level authorization regression suite (Q05/Q09/Q11, SEC03–SEC05).
// Runs against a locally built app on a disposable loopback cluster with synthetic accounts only:
//   OR_TEST_APP_URL=http://127.0.0.1:3100 node scripts/verify/with-app.mjs node --test tests/security/http-authz.mjs
// Complements tests/security/isolation-suite.mjs (page redirects, anon DB, cookie tamper, logout, headers).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { db, synthetic } from "../../scripts/verify/fixture.mjs";

const app = process.env.OR_TEST_APP_URL;
const origin = app && new URL(app).origin;
const sql = (statement) => execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", db, "-c", statement], { encoding: "utf8" }).trim();
const get = (path, token, init = {}) => fetch(`${app}${path}`, { redirect: "manual", ...init,
  headers: { ...(token ? { cookie: `or_session=${token}` } : {}), ...init.headers } });
const leaks = (text) => /(stack|at \w+ \(|postgres|relation "|syntax error|or_private\.|ECONN|SELECT |TypeError)/i.test(text);

test("HTTP authorization regression suite", { skip: !app && "OR_TEST_APP_URL not set" }, async (t) => {
  const pw = () => `Synthetic-1${randomUUID().slice(0, 8)}`;
  const coach = await synthetic(`authz-coach.${randomUUID()}@example.com`, pw(), true);
  const otherCoach = await synthetic(`authz-coach2.${randomUUID()}@example.com`, pw(), true);
  const a = await synthetic(`authz-a.${randomUUID()}@example.com`, pw());
  const b = await synthetic(`authz-b.${randomUUID()}@example.com`, pw());
  const relA = sql(`insert into public.coach_trainees(coach_id,trainee_id,active) values('${coach.id}','${a.id}',true) returning id`).split("\n")[0];
  sql(`insert into public.coach_trainees(coach_id,trainee_id,active) values('${coach.id}','${b.id}',true)`);
  // Synthetic private objects owned by trainee A: one shared with the coach, one private.
  const shared = randomUUID(), unshared = randomUUID();
  sql(`insert into public.private_media(id,relationship_id,owner_id,kind,state,share_with_coach,photo_angle,photo_month,uploaded_at) values
    ('${shared}','${relA}','${a.id}','progress_photo','ready',true,'front',date_trunc('month',now())::date,now()),
    ('${unshared}','${relA}','${a.id}','progress_photo','ready',false,'side',date_trunc('month',now())::date,now())`);

  await t.test("cross-site state-changing requests are refused before any work", async () => {
    const evil = { origin: "https://evil.example", "content-type": "text/plain" };
    const targets = [
      ["/api/v1/media", "x"], ["/api/v1/health/clearance", "x"], ["/api/v1/exports", "{}"], [`/api/v1/exports/${randomUUID()}/download`, "{}"],
      [`/api/v1/privacy-requests/${randomUUID()}/export`, "{}"], ["/auth/signout", ""], ["/auth/exchange", "x"],
      ["/auth/email/confirm", "x"], ["/auth/verify/confirm", "x"],
    ];
    for (const [path, body] of targets) {
      const res = await get(path, a.token, { method: "POST", headers: evil, body });
      assert.equal(res.status, 403, `${path} accepted a cross-site POST (${res.status})`);
    }
    // The session survived the forged sign-out attempt.
    assert.equal((await get("/app", a.token)).status === 200 || (await get("/app", a.token)).status === 307, true);
    assert.equal(sql(`select count(*) from auth.sessions where user_id='${a.id}' and revoked_at is null`), "1");
  });

  await t.test("private media links are issued only to the owner and the sharing coach", async () => {
    const link = async (id, token) => (await get(`/api/v1/media/${id}/download`, token)).status;
    // Only the explicitly preloaded local signing double can return 200.
    // Without a signer, approved requests stop at 503. Denials stay 404.
    const signed = process.execArgv.some(arg=>arg.endsWith("/storage-double.mjs")) &&
      process.env.GCS_PROGRESS_BUCKET==="synthetic-progress" ? 200 : 503;
    assert.equal(await link(unshared, null), 401, "anonymous");
    assert.equal(await link(unshared, a.token), signed, "owner reaches signing");
    assert.equal(await link(shared, a.token), signed, "owner reaches signing (shared)");
    assert.equal(await link(shared, coach.token), signed, "assigned coach reaches signing when shared");
    assert.equal(await link(unshared, coach.token), 404, "coach without sharing");
    assert.equal(await link(shared, b.token), 404, "peer trainee of the same coach");
    assert.equal(await link(shared, otherCoach.token), 404, "unrelated coach");
    assert.equal(await link(randomUUID(), a.token), 404, "unknown id");
    assert.equal(await link("not-a-uuid", a.token), 400, "malformed id");
    // Withdrawal of sharing takes effect for the next link request.
    sql(`update public.private_media set share_with_coach=false where id='${shared}'`);
    assert.equal(await link(shared, coach.token), 404, "coach after sharing withdrawn");
    // Closing the relationship removes coach access even if sharing is restored.
    sql(`update public.private_media set share_with_coach=true where id='${shared}'`);
    sql(`update public.coach_trainees set active=false, closed_at=now() where id='${relA}'`);
    assert.equal(await link(shared, coach.token), 404, "coach after relationship closed");
  });

  await t.test("uploads enforce role, kind and content checks server-side", async () => {
    const upload = (token, kind, type, bytes, extra = {}) => {
      const form = new FormData();
      form.set("kind", kind);
      for (const [k, v] of Object.entries(extra)) form.set(k, v);
      form.set("file", new Blob([bytes], { type }), "f.bin");
      return get("/api/v1/media", token, { method: "POST", headers: { origin }, body: form });
    };
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
    assert.equal((await upload(null, "progress_photo", "image/jpeg", jpeg, { angle: "front" })).status, 401);
    assert.equal((await upload(a.token, "landing-media", "image/jpeg", jpeg)).status, 403, "trainee to owner-only site media");
    assert.equal((await upload(coach.token, "landing-media", "image/jpeg", jpeg)).status, 403, "coach without owner grant");
    assert.equal((await upload(a.token, "professional", "video/mp4", Buffer.concat([Buffer.alloc(4), Buffer.from("ftyp"), Buffer.alloc(64)]))).status, 403);
    assert.equal((await upload(a.token, "progress_photo", "image/jpeg", Buffer.from("<script>alert(1)</script>".padEnd(64)), { angle: "front" })).status, 400, "HTML labelled as JPEG");
    assert.equal((await upload(a.token, "progress_photo", "image/svg+xml", Buffer.from("<svg onload=alert(1)>".padEnd(64)), { angle: "front" })).status, 400, "SVG");
    assert.equal((await upload(a.token, "medical_document", "image/jpeg", jpeg)).status, 403, "unsupported kind");
    assert.equal((await upload(coach.token, "progress_photo", "image/jpeg", jpeg, { angle: "front" })).status, 403, "coach cannot upload as trainee");
    assert.equal(sql(`select count(*) from public.private_media where owner_id in ('${a.id}','${coach.id}') and id not in ('${shared}','${unshared}')`), "0");
  });

  await t.test("revoked, expired and foreign-signed sessions grant nothing", async () => {
    const victim = await synthetic(`authz-rev.${randomUUID()}@example.com`, pw());
    const probe = (token) => get(`/api/v1/media/${randomUUID()}/download`, token).then((r) => r.status);
    assert.equal(await probe(victim.token), 404, "live session is authenticated (unknown object)");
    sql(`update auth.sessions set revoked_at=now() where user_id='${victim.id}'`);
    assert.equal(await probe(victim.token), 401, "revoked session");
    const [sid, exp, sig] = victim.token.split(".");
    assert.equal(await probe(`${sid}.${exp}.${"0".repeat(64)}`), 401, "forged signature");
    assert.equal(await probe(`${sid}.${Number(exp) + 86400000}.${sig}`), 401, "extended expiry");
  });

  await t.test("internal job runner and error bodies disclose nothing", async () => {
    assert.equal((await get("/api/internal/jobs", null, { headers: { authorization: "Bearer guess" } })).status, 401);
    for (const [path, init] of [
      [`/api/v1/exports/${randomUUID()}/download`, { method: "POST", headers: { origin, "content-type": "application/json" }, body: "{bad" }],
      ["/api/v1/exports", { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ id: randomUUID(), kind: "customers", columns: ["x;drop"] }) }],
      [`/api/v1/media/${randomUUID()}/download`, {}],
    ]) {
      const res = await get(path, a.token, init);
      const text = await res.text();
      assert.ok(res.status >= 400, `${path} ${res.status}`);
      assert.ok(!leaks(text), `${path} leaked internals: ${text.slice(0, 120)}`);
      assert.match(res.headers.get("cache-control") ?? "", /no-store/);
    }
  });
});
