// The demo clean-up removes every invented person and leaves a real trainee's record exactly as it was.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isolatedDatabase } from "../../scripts/verify/guard.mjs";

const base = isolatedDatabase();
const psql = (url, args, input) => execFileSync("psql", ["-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", url, ...args], { encoding: "utf8", input, stdio: ["pipe", "pipe", "pipe"] }).trim();
const link = "22222222-2222-4222-8222-222222222222", person = "11111111-1111-4111-8111-111111111111";

test("only the invented people leave the demo", () => {
  // The seeded database is copied, so the other suites keep theirs. The clean-up accepts these two names only.
  const spare = new URL(base); spare.pathname = "/or_demo_db";
  const admin = new URL(base); admin.pathname = "/postgres";
  psql(admin.href, ["-c", "drop database if exists or_demo_db"]);
  psql(admin.href, ["-c", "create database or_demo_db template or_verify"]);
  try {
    psql(spare.href, [], readFileSync("scripts/ops/demo-data.sql", "utf8").replace("<> 'or_verify'", "<> 'or_demo_db'"));
    psql(spare.href, [], `
      insert into auth.users(id,email,password_hash,email_confirmed_at) values('${person}','someone@example.com','x',now());
      insert into public.coach_trainees(id,coach_id,trainee_id,active) select '${link}',id,'${person}',true from public.profiles where role='coach';
      insert into public.program_assignments select (jsonb_populate_record(a,jsonb_build_object('id',gen_random_uuid(),'relationship_id','${link}'))).*
        from public.program_assignments a limit 1;
      insert into public.notifications(recipient_id,relationship_id,kind,dedupe_key,urgency)
        select coach_id,id,'chat_message','m','normal' from public.coach_trainees where id='${link}';`);
    const count = (what) => Number(psql(spare.href, ["-c", `select count(*) from ${what}`]));
    const starters = count("public.exercises where instructions not like 'לדוגמה: %'"), documents = count("public.content_versions");
    assert.ok(count("auth.users where email like 'delivered+%'") > 5);
    const clean = () => psql(spare.href, ["-f", "scripts/ops/demo-clean.sql"]);
    assert.match(clean(), /Accounts left: 2 \(1 trainees\)/);
    assert.equal(psql(spare.href, ["-c", "select string_agg(email,',' order by email) from auth.users"]), "delivered+coach@resend.dev,someone@example.com");
    assert.equal(count(`public.program_assignments where relationship_id='${link}'`), 1);
    assert.equal(count("public.programs"), 1, "a program the real trainee uses stays");
    for (const table of ["public.chat_messages", "public.workout_sessions", "public.memberships", "public.health_declarations", "public.pain_reports", "public.group_sessions", "public.landing_leads", "or_private.invitations"])
      assert.equal(count(table), 0, table);
    assert.equal(count("public.notifications"), 1);
    assert.equal(count("public.exercises where instructions not like 'לדוגמה: %'"), starters);
    assert.equal(count("public.content_versions"), documents);
    assert.ok(count("public.plans") > 0);
    assert.equal(count("pg_trigger where tgenabled='D'"), 0, "append-only history is protected again");
    clean(); // a second run changes nothing
    psql(spare.href, ["-c", `delete from public.program_assignments where relationship_id='${link}'`]);
    clean();
    assert.equal(count("public.programs"), 0);
    assert.equal(count("public.exercises where instructions like 'לדוגמה: %'"), 0);
    // Without the coach this is some other database, and nothing is touched.
    psql(spare.href, ["-c", "update auth.users set email='delivered+new2@resend.dev' where email='someone@example.com'; update auth.users set email='boss@example.com' where email='delivered+coach@resend.dev'"]);
    const refused = spawnSync("psql", ["-X", "-q", spare.href, "-f", "scripts/ops/demo-clean.sql"], { encoding: "utf8" });
    assert.notEqual(refused.status, 0);
    assert.equal(count("auth.users"), 2);
  } finally {
    psql(admin.href, ["-c", "drop database if exists or_demo_db"]);
  }
});
