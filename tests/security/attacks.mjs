// Break-in regression suite: a hostile visitor, a hostile trainee and a hostile second coach against seeded data.
// Runs on the disposable loopback cluster after `npm run review:seed`, against the built app:
//   OR_TEST_APP_URL=http://127.0.0.1:3100 node scripts/verify/with-app.mjs node --test tests/security/attacks.mjs
// Every server action in the build is called directly (as an attacker would, without going through its page).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { db, synthetic } from "../../scripts/verify/fixture.mjs";

const app = process.env.OR_TEST_APP_URL;
const origin = app && new URL(app).origin;
const sql = (statement) => execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", db], { input: statement, encoding: "utf8", maxBuffer: 1 << 28 }).trim();
const call = (path, token, init = {}) => fetch(`${app}${path}`, { redirect: "manual", ...init,
  headers: { ...(token ? { cookie: `or_session=${token}` } : {}), ...init.headers } });
const internals = /(\bat \w+ \(|relation "|syntax error at|or_private\.|ECONNREFUSED|TypeError|PostgresError)/;

/** A session for an existing seeded account, signed as the app signs it. */
function sessionFor(email) {
  const id = sql(`select id from auth.users where email='${email}'`), session = randomUUID(), expires = Date.now() + 3600000;
  assert.match(id, /^[0-9a-f-]{36}$/, `${email} is seeded`);
  sql(`insert into auth.sessions(id,user_id,aal,not_after) values('${session}','${id}','aal1',to_timestamp(${expires}/1000.0))`);
  const payload = `${session}.${expires}`;
  return { id, token: `${payload}.${createHmac("sha256", process.env.SESSION_SECRET).update(payload).digest("hex")}` };
}

async function pool(items, size, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => { while (queue.length) await work(queue.shift()); }));
}

test("break-in attempts", { skip: !app && "OR_TEST_APP_URL not set" }, async (t) => {
  const pw = () => `Synthetic-1${randomUUID().slice(0, 8)}`;
  const victim = sessionFor("noa@review.or.test"), owner = sessionFor("or@review.or.test");
  const stranger = await synthetic(`attack-t.${randomUUID()}@example.com`, pw());
  const rival = await synthetic(`attack-c.${randomUUID()}@example.com`, pw(), true);
  const peer = sessionFor("dana@review.or.test");
  const one = (statement) => { const id = sql(statement).split("\n")[0]; assert.match(id, /^[0-9a-f-]{36}$/, statement); return id; };
  const rel = one(`select id from public.coach_trainees where trainee_id='${victim.id}' and active`);
  const ids = {
    relationship: rel,
    workout: one(`select id from public.calendar_workouts where relationship_id='${rel}' limit 1`),
    checkin: one(`select id from public.checkins where relationship_id='${rel}' limit 1`),
    pain: one(`select id from public.pain_reports where relationship_id='${rel}' limit 1`),
    membership: one(`select id from public.memberships where relationship_id='${rel}' limit 1`),
    program: one("select id from public.programs limit 1"),
    user: victim.id,
  };
  // Text only the victim and her coach may ever see.
  const secrets = [
    sql(`select body from public.chat_messages where relationship_id='${rel}' order by created_at limit 1`),
    sql(`select notes from public.pain_reports where id='${ids.pain}'`), "noa@review.or.test", "נועה לוי",
  ].filter(Boolean);
  const exposed = (text) => secrets.find((s) => text.includes(s) || text.includes(JSON.stringify(s).slice(1, -1)));

  await t.test("the markers are visible to the people entitled to them", async () => {
    const page = await (await call(`/coach/clients/${rel}`, owner.token)).text();
    assert.ok(exposed(page), "the coach sees the victim's page (otherwise the checks below prove nothing)");
  });

  await t.test("other people's pages stay closed, including router-data requests and middleware-bypass headers", async () => {
    const paths = [`/coach/clients/${rel}`, `/coach/clients/${rel}?tab=membership`, `/coach/clients/${rel}?tab=tracking`, `/coach/messages/${rel}`,
      `/coach/programs/${ids.program}`, `/app/workout/${ids.workout}`, `/app/checkin/${ids.checkin}`, "/coach", "/coach/clients", "/coach/reports",
      "/coach/settings", "/coach/settings/privacy", `/api/v1/owner/customers`, `/api/v1/owner/customers?mode=count`];
    const headers = [{}, { rsc: "1" }, { rsc: "1", "next-router-prefetch": "1" }, { "x-middleware-subrequest": "src/middleware:src/middleware:src/middleware:src/middleware:src/middleware" }];
    for (const [who, token] of [["visitor", null], ["stranger", stranger.token], ["second coach", rival.token], ["peer trainee", peer.token]])
      for (const path of paths) for (const extra of headers) {
        const res = await call(path, token, { headers: extra }), text = await res.text();
        assert.equal(exposed(text), undefined, `${who} read ${path} with ${JSON.stringify(extra)}`);
        assert.ok(res.status < 500, `${who} ${path} ${res.status}`);
      }
  });

  await t.test("hostile query strings and paths neither break, stall nor reveal the database", async () => {
    const payloads = ["' or '1'='1", "'; drop table public.profiles; --", "1) union select email,password_hash from auth.users--",
      "'||pg_sleep(5)||'", "\u0000", "%00", "${7*7}{{7*7}}", "../../../../etc/passwd", "\"'><img src=x onerror=__p=1>", "a".repeat(6000), "-1", "1e309", "9999999999999999999"];
    const people = sql("select count(*) from public.profiles");
    const targets = [];
    for (const v of payloads) {
      const e = encodeURIComponent(v);
      targets.push([owner.token, `/coach/clients?q=${e}&sort=${e}&status=${e}&tier=${e}&page=${e}&exp=${e}&f=${e}`],
        [owner.token, `/coach/reports?from=${e}&to=${e}&tier=${e}&payments=${e}&q=${e}&custSort=${e}&custExpiring=${e}`],
        [owner.token, `/coach/calendar?w=${e}&rel=${e}&q=${e}&roster=${e}`], [owner.token, `/coach/programs/exercises?area=${e}&q=${e}&missing=${e}`],
        [owner.token, `/coach/settings?leads=${e}&stage=${e}`], [owner.token, `/coach/messages?q=${e}`], [owner.token, `/coach/clients/${rel}?tab=${e}&pain=${e}&checkin=${e}`],
        [owner.token, `/api/v1/owner/customers?query=${e}`], [owner.token, `/api/v1/owner/customers?sort=${e}`],
        [victim.token, `/app/calendar?upcoming=${e}&history=${e}`], [victim.token, `/app/program?part=${e}&week=${e}&workout=${e}&upcoming=${e}&history=${e}`], [victim.token, `/app/program?part=history&history=${e}`], [victim.token, `/app/progress?page=${e}`],
        [null, `/login?next=${e}`], [null, `/api/v1/landing/media/${e}`], [null, `/api/v1/health?ready=${e}`]);
      if (v.length < 200) targets.push([victim.token, `/app/workout/${e}`], [victim.token, `/api/v1/media/${e}/download`], [victim.token, `/api/v1/demos/${e}`], [owner.token, `/coach/clients/${e}`]);
    }
    const broken = [];
    await pool(targets, 6, async ([token, path]) => {
      const started = Date.now(), res = await call(path, token), text = await res.text(), label = path.slice(0, 120);
      if (res.status >= 500) broken.push(`${res.status} ${label}`);
      assert.ok(Date.now() - started < 4500, `${label} stalled`);
      assert.ok(!internals.test(text), `${label} leaked internals`);
      assert.ok(!/<img src=x onerror/i.test(text), `${label} reflected markup`);
      assert.ok(!text.includes("scrypt") && !text.includes("password_hash,"), `${label} leaked credentials`);
    });
    assert.deepEqual(broken, [], "requests that broke the server");
    assert.equal(sql("select count(*) from public.profiles"), people);
  });

  await t.test("invented, altered and swapped session cookies are worthless", async () => {
    const [session, expires, mac] = victim.token.split(".");
    const forged = [`${session}.${expires}.${"0".repeat(64)}`, `${session}.${Number(expires) + 86400000}.${mac}`, `${owner.token.split(".")[0]}.${expires}.${mac}`,
      `${session}.${expires}.`, `${session}.${expires}`, victim.id, "null", `${session}.${expires}.${createHmac("sha256", randomUUID()).update(`${session}.${expires}`).digest("hex")}`];
    for (const token of forged) {
      const res = await call("/app", token);
      assert.ok([302, 303, 307].includes(res.status), `forged cookie opened /app: ${res.status}`);
      assert.equal((await call("/api/v1/owner/customers", token)).status, 401);
    }
  });

  await t.test("no redirect leaves the site and a spoofed host changes nothing", async () => {
    for (const next of ["https://evil.example", "//evil.example", "/\\evil.example", "/%2f%2fevil.example", "javascript:alert(1)", "/app/../../evil"]) {
      const res = await call(`/login?next=${encodeURIComponent(next)}`, victim.token);
      const to = res.headers.get("location");
      if (to) assert.equal(new URL(to, app).origin, origin, `${next} → ${to}`);
    }
    const res = await call("/", null, { headers: { "x-forwarded-host": "evil.example" } });
    assert.ok(!(await res.text()).includes("evil.example"));
  });

  await t.test("demo sign-in and review tools do not exist", async () => {
    if (process.env.REVIEW_DEPLOYMENT === "on") return;
    assert.equal((await call("/api/review/switch", null)).status, 404);
    assert.equal((await call("/review/shot/a.jpg", null)).status, 404);
    assert.ok([404, 302, 303, 307].includes((await call("/review", null)).status));
  });

  await t.test("the browser is told to run only our own scripts", async () => {
    const seen = new Set();
    for (const [path, token] of [["/", null], ["/login", null], ["/app", victim.token], ["/coach", owner.token]]) {
      const csp = (await call(path, token)).headers.get("content-security-policy") ?? "";
      const script = csp.split(";").find((d) => d.trim().startsWith("script-src")) ?? "";
      assert.match(script, /'nonce-[^']+'/); assert.ok(!/unsafe-inline|unsafe-eval|\*/.test(script), script);
      for (const rule of ["frame-ancestors 'none'", "base-uri 'none'", "object-src 'none'", "form-action 'self'"]) assert.ok(csp.includes(rule), `${path} ${rule}`);
      seen.add(script);
    }
    assert.equal(seen.size, 4, "a fresh nonce per response");
  });

  await t.test("every server action refuses strangers: nothing changes and nothing is revealed", async () => {
    const manifest = JSON.parse(readFileSync(new URL("../../.next/server/server-reference-manifest.json", import.meta.url), "utf8")).node;
    const actions = Object.entries(manifest).map(([id, entry]) => ({ id, name: entry.exportedName ?? id,
      path: Object.keys(entry.workers)[0].replace(/^app/, "").replace(/\/page$/, "").replace(/\/\([^)]+\)/g, "").replace(/\[[^\]]+\]/g, rel) || "/" }));
    assert.ok(actions.length > 40, `found ${actions.length} actions`);
    // Tables holding customer or business data. Counters and logs of the attempts themselves are expected to grow.
    const tables = sql(`select table_schema||'.'||table_name from information_schema.tables where table_type='BASE TABLE' and
      (table_schema='public' or (table_schema='or_private' and table_name not in ('audit_events','rate_windows','pi_events')) or table_name in ('users','totp_factors'))`).split("\n");
    const mine = [stranger.id, rival.id];
    const snapshot = () => new Set(sql(tables.map((x) => `select '${x}|'||to_jsonb(r)::text from ${x} r;`).join("\n")).split("\n").filter((row) => !mine.some((id) => row.includes(id))));
    const before = snapshot();
    const attackers = [["visitor", null], ["stranger", stranger.token], ["second coach", rival.token]];
    const bodies = Object.values(ids).flatMap((id) => [
      JSON.stringify([id, 1, randomUUID(), "x", "x"]), JSON.stringify([randomUUID(), id, 1, "x"]),
      JSON.stringify([{ id, relationshipId: id, relationship_id: id, trainee_id: id, revision: 1, body: "x", name: "x" }])]);
    const jobs = actions.flatMap((action) => attackers.flatMap(([who, token]) => bodies.map((body) => ({ action, who, token, body }))));
    let reached = 0;
    await pool(jobs, 12, async ({ action, who, token, body }) => {
      const res = await call(action.path, token, { method: "POST", body,
        headers: { origin, "next-action": action.id, "content-type": "text/plain;charset=UTF-8", accept: "text/x-component" } });
      const text = await res.text();
      if (!res.headers.get("x-nextjs-action-not-found")) reached++;
      assert.equal(exposed(text), undefined, `${who} read private data through ${action.name}`);
      assert.ok(!internals.test(text), `${who} ${action.name} leaked internals: ${text.match(internals)?.[0]}`);
    });
    assert.equal(reached, jobs.length, "every call reached its action");
    const after = snapshot();
    const lost = [...before].filter((row) => !after.has(row)), added = [...after].filter((row) => !before.has(row));
    assert.deepEqual([lost.map((r) => r.slice(0, 300)), added.map((r) => r.slice(0, 300))], [[], []], "data changed by an attacker");
    // The same call from another site is refused even with the victim's own cookie.
    const forged = await call(actions[0].path, victim.token, { method: "POST", body: "[]", headers: { origin: "https://evil.example", "next-action": actions[0].id, "content-type": "text/plain" } });
    assert.ok(forged.status >= 400, `cross-site action answered ${forged.status}`);
  });
});
