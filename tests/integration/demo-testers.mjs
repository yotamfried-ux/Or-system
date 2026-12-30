// The two accounts for whoever tests the demo: one coach, and one trainee connected to that coach.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { test } from "node:test";
import { isolatedDatabase } from "../../scripts/verify/guard.mjs";
import { passwordHash, verifyPassword } from "../../src/server/credentials.mjs";

const base = isolatedDatabase();
const psql = (url, sql) => execFileSync("psql", ["-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", url, "-c", sql], { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();

test("the demo gets a test coach with a connected test trainee, once", async () => {
  const spare = new URL(base); spare.pathname = "/or_demo_db";
  const admin = new URL(base); admin.pathname = "/postgres";
  psql(admin.href, "drop database if exists or_demo_db");
  psql(admin.href, "create database or_demo_db template or_verify");
  try {
    const ask = (sql) => psql(spare.href, sql), hash = (who) => ask(`select password_hash from auth.users where email='delivered+tester-${who}@resend.dev'`);
    const run = (coach, trainee) => spawnSync("psql", ["-X", "-q", "-v", `coach_hash=${coach}`, "-v", `trainee_hash=${trainee}`, spare.href, "-f", "scripts/ops/demo-testers.sql"], { encoding: "utf8" });
    const a = await passwordHash("first coach password"), b = await passwordHash("first trainee password"), c = await passwordHash("second password");
    assert.match(run(a, b).stderr, /demo coach is missing/, "any other database is refused");
    ask("update auth.users set email='delivered+coach@resend.dev' where id=(select profile_id from or_private.owner_grants order by granted_at limit 1)");
    assert.match(run("x", b).stderr, /Two password hashes are needed/);
    const others = ask("select md5(string_agg(u::text,',' order by id)) from auth.users u");

    const made = run(a, b);
    assert.equal(made.status, 0, made.stderr);
    assert.ok(await verifyPassword("first coach password", hash("coach")) && await verifyPassword("first trainee password", hash("trainee")));
    assert.equal(ask(`select c.email||' '||cp.role||' '||t.email||' '||tp.role||' '||r.active||' '||m.status||' '||(o.completed_at is not null)
      from public.coach_trainees r join auth.users c on c.id=r.coach_id join public.profiles cp on cp.id=c.id join auth.users t on t.id=r.trainee_id join public.profiles tp on tp.id=t.id
      join public.memberships m on m.relationship_id=r.id join public.onboarding o on o.relationship_id=r.id where t.email like '%tester%'`),
      "delivered+tester-coach@resend.dev coach delivered+tester-trainee@resend.dev trainee true active true");
    assert.ok(Number(ask("select count(*) from public.exercises e join auth.users u on u.id=e.coach_id where u.email like '%tester%'")) > 20, "the library to start with");
    assert.equal(ask("select count(*) from auth.sessions s join auth.users u on u.id=s.user_id where u.email like '%tester%'"), "0");

    // Again: new passwords, and still one pair.
    const again = run(c, c);
    assert.equal(again.status, 0, again.stderr);
    assert.ok(await verifyPassword("second password", hash("coach")) && !await verifyPassword("first trainee password", hash("trainee")));
    assert.equal(ask("select count(*) from auth.users where email like '%tester%'"), "2");
    assert.equal(ask("select md5(string_agg(u::text,',' order by id)) from auth.users u where email not like '%tester%'"), others, "nobody else is touched");
    // The clean-up leaves the two in place.
    const clean = spawnSync("psql", ["-X", "-q", spare.href, "-f", "scripts/ops/demo-clean.sql"], { encoding: "utf8" });
    assert.equal(clean.status, 0, clean.stderr);
    assert.equal(ask("select count(*) from auth.users where email like '%tester%'"), "2");
  } finally { psql(admin.href, "drop database if exists or_demo_db"); }
});
