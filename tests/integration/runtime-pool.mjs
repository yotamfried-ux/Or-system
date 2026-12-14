// Q05: exercise the real application pool on a disposable PostgreSQL cluster.
// Run with node --conditions=react-server --test tests/integration/runtime-pool.mjs
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Client } from "pg";
import { isolatedDatabase } from "../../scripts/verify/guard.mjs";

test("Q05 transaction identity stays scoped when the same runtime connection is reused", async (t) => {
  const fixtures = new URL(isolatedDatabase());
  const runtime = new URL(isolatedDatabase(process.env.CLOUD_SQL_DATABASE_URL));
  assert.equal(runtime.username, "or_runtime");
  assert.equal(runtime.port, fixtures.port);
  process.env.PG_POOL_MAX = "1";
  const { pool, withRequestContext } = await import("../../src/lib/cloudsql-client.ts");
  t.after(() => pool.end());

  // Use the fixture connection only to prepare two unconnected synthetic trainees.
  const setup = new Client({ connectionString: fixtures.href });
  const trainees = Array.from({ length: 2 }, () => {
    const uid = randomUUID();
    return { role: "authenticated", uid, claims: { sub: uid, session_id: randomUUID(), role: "authenticated" } };
  });
  await setup.connect();
  try {
    for (const { uid, claims } of trainees) {
      await setup.query("insert into auth.users(id, email, email_confirmed_at) values($1, $2, now())",
        [uid, uid + "@example.test"]);
      await setup.query("insert into auth.sessions(id, user_id) values($1, $2)", [claims.session_id, uid]);
    }
  } finally {
    await setup.end();
  }

  const backend = (await pool.query("select pg_backend_pid() as pid")).rows[0].pid;
  async function checkReset() {
    const { rows } = await pool.query(`
      select pg_backend_pid() as pid, session_user as login, current_user as effective,
             nullif(current_setting('request.jwt.claim.sub', true), '') as subject,
             nullif(current_setting('request.jwt.claim.role', true), '') as role,
             nullif(current_setting('request.jwt.claims', true), '') as claims`);
    assert.deepEqual(rows, [{ pid: backend, login: "or_runtime", effective: "or_runtime",
      subject: null, role: null, claims: null }]);
  }

  async function checkContext(client, ctx) {
    const { rows } = await client.query(`
      select pg_backend_pid() as pid, current_user as effective, auth.uid() as subject,
             auth.role() as role, auth.jwt() as claims`);
    assert.deepEqual(rows, [{ pid: backend, effective: ctx.role, subject: ctx.uid,
      role: ctx.role, claims: ctx.claims ?? {} }]);
    if (ctx.uid) {
      const result = await client.query("select id from public.profiles where id = any($1::uuid[])",
        [trainees.map(user => user.uid)]);
      assert.deepEqual(result.rows, [{ id: ctx.uid }], "each trainee sees exactly their own profile");
    }
  }

  const [a, b] = trainees;
  await t.test("commit clears all role and claim settings", async () => {
    await withRequestContext(a, client => checkContext(client, a));
    await checkReset();
  });
  await t.test("rollback clears settings before the next account", async () => {
    const rollback = new Error("synthetic transaction rollback");
    await assert.rejects(withRequestContext(b, async client => {
      await checkContext(client, b);
      throw rollback;
    }), err => err === rollback);
    await checkReset();
    await withRequestContext(a, client => checkContext(client, a));
    await checkReset();
  });
  await t.test("queued requests from both accounts and anonymous and worker contexts remain isolated", async () => {
    const contexts = [a, { uid: null, role: "service_role" }, { uid: null, role: "anon" }, b, a];
    await Promise.all(contexts.map(ctx => withRequestContext(ctx, client => checkContext(client, ctx))));
    await checkReset();
  });
});
