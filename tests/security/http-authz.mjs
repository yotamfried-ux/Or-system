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
function pgEnv(connectionUrl) {
  const u = new URL(connectionUrl);
  const env = {
    ...process.env,
    PGHOST: u.searchParams.get("host") || u.hostname,
    PGPORT: u.port || "5432",
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: decodeURIComponent(u.pathname.replace(/^\//, "")),
  };
  const sslmode = u.searchParams.get("sslmode");
  if (sslmode) env.PGSSLMODE = sslmode;
  return env;
}
function redactDsn(text) {
  return String(text).replace(/postgres(?:ql)?:\/\/[^@\s'"]+@/gi, "postgresql://[REDACTED]@");
}
const sql = (statement) => {
  try {
    return execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", "-c", statement], { encoding: "utf8", env: pgEnv(db) }).trim();
  } catch (err) {
    const detail = redactDsn(err?.stderr || (err instanceof Error ? err.message : String(err)));
    const status = err?.status ?? err?.code ?? "unknown";
    throw new Error(`psql failed (${status}): ${detail}`.trim());
  }
};
const get = (path, token, init = {}) => fetch(`${app}${path}`, { redirect: "manual", ...init,
  headers: { ...(token ? { cookie: `or_session=${token}` } : {}), ...(init.headers ?? {}) } });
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
      ["/api/v1/media", "x"], ["/api/v1/exports", "{}"], [`/api/v1/exports/${randomUUID()}/download`, "{}"],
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
    const linkRes = async (id, token) => get(`/api/v1/media/${id}/download`, token);
    const link = async (id, token) => (await linkRes(id, token)).status;
    // 200 = authorized and storage signer configured (e.g. Cloud Build _VERIFY_BUCKET);
    // 503 = authorized but no storage signer in this isolated environment; 404 = authorization refused.
    const assertAuthorizedSigning = async (id, token, label) => {
      const res = await linkRes(id, token);
      if (process.env.GCS_PROGRESS_BUCKET && res.status === 200) {
        const body = await res.json();
        assert.equal(typeof body.url, "string", `${label}: signed url`);
        assert.match(body.url, /^https:\/\/storage\.googleapis\.com\//, `${label}: gcs host`);
        assert.equal(body.expiresInSeconds, 60, `${label}: expiry`);
        return;
      }
      assert.equal(res.status, 503, label);
    };
    assert.equal(await link(unshared, null), 401, "anonymous");
    await assertAuthorizedSigning(unshared, a.token, "owner reaches signing");
    await assertAuthorizedSigning(shared, a.token, "owner reaches signing (shared)");
    await assertAuthorizedSigning(shared, coach.token, "assigned coach reaches signing when shared");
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

  await t.test("id-param routes and owner/coach-only endpoints enforce tenant and role isolation", async () => {
    const fakeJobId = randomUUID();
    const fakeReqId = randomUUID();
    const reqA = randomUUID();
    sql(`insert into public.privacy_requests(id, requester_id, kind, details, state) values('${reqA}','${a.id}','access','synthetic','submitted')`);
    const badOrigin = "https://evil.example";

    // GET /api/v1/exports/[jobId]
    assert.equal((await get(`/api/v1/exports/${fakeJobId}`, null)).status, 401, "exports status anon");
    assert.equal((await get("/api/v1/exports/not-a-uuid", a.token)).status, 404, "exports status malformed");
    for (const [label, tok] of [["trainee", a.token], ["otherCoach", otherCoach.token]]) {
      const r = await get(`/api/v1/exports/${fakeJobId}`, tok);
      assert.ok([403, 404].includes(r.status), `exports status ${label} got ${r.status}`);
      assert.ok(!leaks(await r.text()), `exports status ${label} leaked internals`);
    }

    // POST /api/v1/exports/[jobId]/download
    const dlBody = JSON.stringify({ token: "a".repeat(64) });
    assert.equal((await get(`/api/v1/exports/${fakeJobId}/download`, null, { method: "POST", headers: { origin, "content-type": "application/json" }, body: dlBody })).status, 401, "exports dl anon");
    assert.equal((await get(`/api/v1/exports/${fakeJobId}/download`, a.token, { method: "POST", headers: { origin: badOrigin, "content-type": "application/json" }, body: dlBody })).status, 403, "exports dl cross-origin");
    assert.equal((await get(`/api/v1/exports/${fakeJobId}/download`, a.token, { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ token: "bad" }) })).status, 404, "exports dl bad token");
    for (const [label, tok] of [["trainee", a.token], ["otherCoach", otherCoach.token]]) {
      const r = await get(`/api/v1/exports/${fakeJobId}/download`, tok, { method: "POST", headers: { origin, "content-type": "application/json" }, body: dlBody });
      assert.ok([403, 404, 410].includes(r.status), `exports dl ${label} got ${r.status}`);
      assert.ok(!leaks(await r.text()), `exports dl ${label} leaked internals`);
    }

    // POST /api/v1/privacy-requests/[requestId]/export
    const prBody = JSON.stringify({ id: randomUUID() });
    assert.equal((await get(`/api/v1/privacy-requests/${fakeReqId}/export`, null, { method: "POST", headers: { origin, "content-type": "application/json" }, body: prBody })).status, 401, "privacy export anon");
    assert.equal((await get(`/api/v1/privacy-requests/${reqA}/export`, b.token, { method: "POST", headers: { origin: badOrigin, "content-type": "application/json" }, body: prBody })).status, 403, "privacy export cross-origin");
    assert.equal((await get("/api/v1/privacy-requests/not-a-uuid/export", a.token, { method: "POST", headers: { origin, "content-type": "application/json" }, body: prBody })).status, 404, "privacy export malformed");
    for (const [label, tok] of [["peer traineeB", b.token], ["unrelated coach", otherCoach.token]]) {
      const r = await get(`/api/v1/privacy-requests/${reqA}/export`, tok, { method: "POST", headers: { origin, "content-type": "application/json" }, body: prBody });
      assert.ok([403, 404].includes(r.status), `privacy export ${label} on A got ${r.status}`);
      assert.ok(!leaks(await r.text()), `privacy export ${label} leaked internals`);
    }

    // GET /api/v1/owner/customers (owner-only)
    assert.equal((await get("/api/v1/owner/customers", null)).status, 401, "owner customers anon");
    assert.equal((await get("/api/v1/owner/customers", a.token)).status, 403, "owner customers trainee");
    assert.equal((await get("/api/v1/owner/customers", coach.token)).status, 403, "owner customers non-owner coach");

    // GET /api/v1/demos/[name] (traversal + auth)
    assert.equal((await get(`/api/v1/demos/${randomUUID()}.mp4`, null)).status, 401, "demos anon");
    assert.equal((await get("/api/v1/demos/not-a-uuid.mp4", a.token)).status, 404, "demos malformed");
    assert.equal((await get("/api/v1/demos/..%2Fsecret.mp4", a.token)).status, 404, "demos traversal");
    assert.equal((await get(`/api/v1/demos/${randomUUID()}.mp4`, a.token)).status, 404, "demos unknown");

    // GET /api/v1/leads (no unauthenticated read)
    const leadsGet = await get("/api/v1/leads", null);
    assert.ok([401, 403, 404, 405].includes(leadsGet.status), `GET /api/v1/leads anon returned ${leadsGet.status}`);

    // Trainee blocked from coach-only routes
    for (const path of ["/coach", "/coach/clients", "/coach/reports"]) {
      const r = await get(path, a.token);
      assert.ok([302, 303, 307, 403].includes(r.status), `trainee on ${path} got ${r.status}`);
    }
  });
});
