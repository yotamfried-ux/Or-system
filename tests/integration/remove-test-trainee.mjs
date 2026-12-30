// Removing the live site's test trainee: the whole account goes, the coach keeps everything, and any other state is refused.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { test } from "node:test";
import { isolatedDatabase } from "../../scripts/verify/guard.mjs";

const base = isolatedDatabase();
const psql = (url, sql) => execFileSync("psql", ["-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", url, "-c", sql], { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();

test("only the one test trainee leaves the live site", () => {
  const spare = new URL(base); spare.pathname = "/or_one_trainee";
  const admin = new URL(base); admin.pathname = "/postgres";
  psql(admin.href, "drop database if exists or_one_trainee");
  psql(admin.href, "create database or_one_trainee template or_verify");
  try {
    const run = () => spawnSync("psql", ["-X", "-q", spare.href, "-f", "scripts/ops/remove-test-trainee.sql"], { encoding: "utf8" });
    const ask = (sql) => psql(spare.href, sql), count = (what) => Number(ask(`select count(*) from ${what}`));
    // With several trainees nothing is touched.
    const before = count("auth.users"), refused = run();
    assert.notEqual(refused.status, 0); assert.match(refused.stderr, /exactly one trainee/); assert.equal(count("auth.users"), before);
    // The seeded person with the richest record stays alone, as on the live site.
    const link = ask("select relationship_id from public.workout_sessions s join public.coach_trainees r on r.id=s.relationship_id where r.active and not exists(select from public.private_media m where m.relationship_id=r.id) group by 1 order by count(*) desc limit 1");
    const person = ask(`select trainee_id from public.coach_trainees where id='${link}'`), email = ask(`select email from auth.users where id='${person}'`);
    ask(`set session_replication_role=replica;
      delete from public.coach_trainees where id<>'${link}'; delete from public.profiles where role='trainee' and id<>'${person}'; delete from auth.users u where not exists(select from public.profiles p where p.id=u.id);
      do $$ declare t record; begin for t in select c.oid::regclass r from pg_class c join pg_attribute a on a.attrelid=c.oid and a.attname='relationship_id' and not a.attisdropped where c.relkind='r' and c.relnamespace::regnamespace::text in ('public','or_private')
        loop execute format('delete from %s where relationship_id is not null and relationship_id<>%L',t.r,'${link}'); end loop; end $$;`);
    const other = run(); // the only trainee, but not the one that was meant
    assert.notEqual(other.status, 0); assert.match(other.stderr, /not the test trainee/); assert.equal(count("public.coach_trainees"), 1);
    ask(`insert into auth.email_outbox(idempotency_key,kind,recipient_email,subject,body_text,created_at) values('a','activation','${email}','s','b','2026-12-24 07:59:15+00'),('i','invite','${email}','s','b',now()),('o','invite','other@example.com','s','b',now());
      insert into or_private.invitations(coach_id,email_digest,token_digest,expires_at) select id,extensions.digest(lower('${email}'),'sha256'),extensions.digest('x','sha256'),now()+interval '1 day' from public.profiles where role='coach' limit 1;
      insert into or_private.invitations(coach_id,email_digest,token_digest,expires_at) select id,extensions.digest('other@example.com','sha256'),extensions.digest('y','sha256'),now()+interval '1 day' from public.profiles where role='coach' limit 1;`);
    const kept = ["public.programs", "public.exercises", "public.plans", "public.content_versions", "public.group_sessions"], had = kept.map(count);
    assert.ok(count(`public.workout_sessions where relationship_id='${link}'`) > 0);
    const done = run();
    assert.equal(done.status, 0, done.stderr); assert.match(done.stdout, /\(0 trainees\)/);
    assert.ok(!done.stderr.includes(email) && !done.stdout.includes(email), "no address in a public log");
    assert.deepEqual(kept.map(count), had, "what the coach made stays");
    for (const table of ["public.coach_trainees", "public.workout_sessions", "public.progress_metrics", "public.chat_messages", "public.onboarding", "public.memberships"]) assert.equal(count(table), 0, table);
    assert.equal(count(`or_private.invitations where email_digest=extensions.digest(lower('${email}'),'sha256')`), 0);
    assert.equal(count("or_private.invitations where email_digest=extensions.digest('other@example.com','sha256')"), 1);
    assert.equal(count("auth.email_outbox where recipient_email='other@example.com'"), 1);
    assert.equal(count("pg_trigger where tgenabled='D'"), 0, "append-only history is protected again");
    assert.notEqual(run().status, 0, "a second run is refused");
  } finally { psql(admin.href, "drop database if exists or_one_trainee"); }
});
