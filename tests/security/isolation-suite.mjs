// Comprehensive Security & Isolation Verification Suite (Q05 / Q11)
// Adapted from Tori scripts/security/01..10 for Momentus Cloud SQL + Cloud Run.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Client } from "pg";
import { anonymous, db, synthetic } from "../../scripts/verify/fixture.mjs";

const app = process.env.OR_TEST_APP_URL;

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

function runPsql(args, stmt) {
  try {
    return execFileSync("psql", [...args, "-c", stmt], { encoding: "utf8", env: pgEnv(db) }).trim();
  } catch (err) {
    const detail = redactDsn(err?.stderr || (err instanceof Error ? err.message : String(err)));
    const status = err?.status ?? err?.code ?? "unknown";
    throw new Error(`psql failed (${status}): ${detail}`.trim());
  }
}

async function asRole(user, fn) {
  const client = new Client({ connectionString: db });
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query("set local role authenticated");
    const sessionId = user.token.split(".")[0];
    const claims = { role: "authenticated", sub: user.user.id, session_id: sessionId, aal: "aal1", amr: [] };
    await client.query(
      "select set_config('request.jwt.claims',$1,true),set_config('request.jwt.claim.sub',$2,true),set_config('request.jwt.claim.role','authenticated',true)",
      [JSON.stringify(claims), user.user.id],
    );
    return await fn(client);
  } finally {
    await client.query("ROLLBACK").catch(() => {});
    await client.end();
  }
}

async function assertDeniedOrEmpty(client, sqlText, params, label) {
  await client.query("SAVEPOINT sp_probe");
  try {
    const res = await client.query(sqlText, params);
    await client.query("RELEASE SAVEPOINT sp_probe");
    assert.equal(res.rowCount ?? 0, 0, `${label}: expected 0 rows, got ${res.rowCount}`);
  } catch (err) {
    await client.query("ROLLBACK TO SAVEPOINT sp_probe").catch(() => {});
    await client.query("RELEASE SAVEPOINT sp_probe").catch(() => {});
    if (err instanceof assert.AssertionError) throw err;
    assert.equal(err?.code, "42501", `${label}: unexpected SQL error ${err?.code}: ${err?.message}`);
  }
}

test("Q05/Q11 security & isolation suite", async (t) => {
  const coach = await synthetic(`sec-coach.${randomUUID()}@example.com`, `SecCoach-1${randomUUID().slice(0, 6)}`, true);
  const traineeA = await synthetic(`sec-a.${randomUUID()}@example.com`, `SecTrainee-1${randomUUID().slice(0, 6)}`, false);
  const traineeB = await synthetic(`sec-b.${randomUUID()}@example.com`, `SecTrainee-1${randomUUID().slice(0, 6)}`, false);
  runPsql(["-X", "-v", "ON_ERROR_STOP=1"],
    `insert into coach_trainees (coach_id, trainee_id, active) values ('${coach.user.id}', '${traineeA.user.id}', true);`);

  await t.test("01 unauthenticated pages and internal jobs denied", async () => {
    for (const path of ["/coach", "/coach/clients", "/coach/reports", "/app", "/app/account"]) {
      const res = await fetch(`${app}${path}`, { redirect: "manual" });
      assert.ok([302, 303, 307].includes(res.status), `${path} returned ${res.status}`);
    }
    const jobRes = await fetch(`${app}/api/internal/jobs`);
    assert.equal(jobRes.status, 401);
  });

  await t.test("02 cross-role and IDOR isolation enforced", async () => {
    const traineeToCoach = await fetch(`${app}/coach`, { headers: { cookie: `or_session=${traineeA.token}` }, redirect: "manual" });
    assert.ok([302, 303, 307, 403].includes(traineeToCoach.status));

    const coachToApp = await fetch(`${app}/app`, { headers: { cookie: `or_session=${coach.token}` }, redirect: "manual" });
    assert.ok([302, 303, 307, 403].includes(coachToApp.status));

    const crossTrainee = await traineeB.client.from("coach_trainees").select("id").eq("trainee_id", traineeA.user.id);
    assert.deepEqual(crossTrainee.data ?? [], []);
  });

  await t.test("03 anonymous direct DB access blocked", async () => {
    const profiles = await anonymous.from("profiles").select("id");
    assert.ok((profiles.data ?? []).length === 0 || profiles.error !== null);
  });

  await t.test("04 tampered session cookie rejected", async () => {
    const res = await fetch(`${app}/coach`, {
      headers: { cookie: `or_session=${traineeA.token}tampered` },
      redirect: "manual",
    });
    assert.ok([302, 303, 307, 401].includes(res.status));
  });

  await t.test("05 logout revokes session", async () => {
    const out = await fetch(`${app}/auth/signout`, {
      method: "POST",
      headers: { origin: app, cookie: `or_session=${traineeB.token}` },
      redirect: "manual",
    });
    assert.equal(out.status, 303);
    const after = await fetch(`${app}/app`, { headers: { cookie: `or_session=${traineeB.token}` }, redirect: "manual" });
    assert.ok([302, 303, 307].includes(after.status));
  });

  await t.test("06 security headers present", async () => {
    const res = await fetch(`${app}/`);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.ok(res.headers.get("referrer-policy"));
  });

  await t.test("07 cross-tenant SQL/RLS isolation (coachA vs coachB, traineeA vs traineeB)", async () => {
    const coachB = await synthetic(`sec-coach-b.${randomUUID()}@example.com`, `SecCoachB-1${randomUUID().slice(0, 6)}`, true);
    const traineeC = await synthetic(`sec-c.${randomUUID()}@example.com`, `SecTraineeC-1${randomUUID().slice(0, 6)}`, false);
    const sqlRun = (stmt) => runPsql(["-X", "-At", "-v", "ON_ERROR_STOP=1"], stmt);
    const relA = sqlRun(`select id from public.coach_trainees where coach_id='${coach.user.id}' and trainee_id='${traineeA.user.id}' limit 1`).split("\n")[0];
    const relB = sqlRun(`insert into public.coach_trainees (coach_id, trainee_id, active) values ('${coachB.user.id}', '${traineeC.user.id}', true) returning id`).split("\n")[0];
    const progB = randomUUID();
    const msgB = randomUUID();
    const mediaB = randomUUID();
    const medDocA = randomUUID();
    const leadId = randomUUID();
    const privacyB = randomUUID();
    sqlRun(`BEGIN; SET CONSTRAINTS programs_latest_version_fk DEFERRED; insert into public.programs (id, coach_id, name, latest_version) values ('${progB}', '${coachB.user.id}', 'Coach B Private', 1); insert into public.program_versions (program_id, version, name, workouts) values ('${progB}', 1, 'Coach B Private', '[]'::jsonb); COMMIT;`);
    sqlRun(`insert into public.progress_metrics (relationship_id, measured_on, weight_kg) values ('${relB}', current_date, 71.5)`);
    sqlRun(`insert into public.protein_entries (relationship_id, consumed_on, grams) values ('${relB}', current_date, 140)`);
    sqlRun(`insert into public.chat_messages (id, relationship_id, sender_id, client_message_id, body) values ('${msgB}', '${relB}', '${coachB.user.id}', '${randomUUID()}', 'Coach B secret')`);
    sqlRun(`insert into public.private_media (id, relationship_id, owner_id, kind, state, share_with_coach, photo_angle, photo_month, uploaded_at) values ('${mediaB}', '${relB}', '${traineeC.user.id}', 'progress_photo', 'ready', true, 'front', date_trunc('month', now())::date, now())`);
    sqlRun(`insert into public.private_media (id, relationship_id, owner_id, kind, state, share_with_coach, uploaded_at) values ('${medDocA}', '${relA}', '${traineeA.user.id}', 'medical_document', 'ready', false, now())`);
    sqlRun(`insert into public.privacy_requests (id, requester_id, kind, details, state) values ('${privacyB}', '${traineeC.user.id}', 'access', 'synthetic', 'submitted')`);
    sqlRun(`insert into public.landing_leads (id, name, contact_kind, contact, notice_version, landing_version, source_hash) values ('${leadId}', 'Synthetic Lead', 'email', 'lead.${randomUUID()}@example.com', 1, 1, '${"a".repeat(64)}')`);

    // Coach A cannot read/update/delete Coach B's rows across all tenant-scoped tables.
    await asRole(coach, async (c) => {
      await assertDeniedOrEmpty(c, "select id from public.coach_trainees where id=$1", [relB], "coachA select coachB coach_trainees");
      await assertDeniedOrEmpty(c, "update public.coach_trainees set active=false where id=$1", [relB], "coachA update coachB coach_trainees");
      await assertDeniedOrEmpty(c, "delete from public.coach_trainees where id=$1", [relB], "coachA delete coachB coach_trainees");
      await assertDeniedOrEmpty(c, "select id from public.profiles where id=$1", [traineeC.user.id], "coachA select traineeC profile");
      await assertDeniedOrEmpty(c, "select id from public.programs where id=$1", [progB], "coachA select coachB programs");
      await assertDeniedOrEmpty(c, "update public.programs set name='x' where id=$1", [progB], "coachA update coachB programs");
      await assertDeniedOrEmpty(c, "delete from public.programs where id=$1", [progB], "coachA delete coachB programs");
      await assertDeniedOrEmpty(c, "select relationship_id from public.progress_metrics where relationship_id=$1", [relB], "coachA select coachB progress_metrics");
      await assertDeniedOrEmpty(c, "update public.progress_metrics set weight_kg=1 where relationship_id=$1", [relB], "coachA update coachB progress_metrics");
      await assertDeniedOrEmpty(c, "delete from public.progress_metrics where relationship_id=$1", [relB], "coachA delete coachB progress_metrics");
      await assertDeniedOrEmpty(c, "select relationship_id from public.protein_entries where relationship_id=$1", [relB], "coachA select coachB protein_entries");
      await assertDeniedOrEmpty(c, "select id from public.chat_messages where id=$1", [msgB], "coachA select coachB chat_messages");
      await assertDeniedOrEmpty(c, "delete from public.chat_messages where id=$1", [msgB], "coachA delete coachB chat_messages");
      await assertDeniedOrEmpty(c, "select id from public.private_media where id=$1", [mediaB], "coachA select coachB private_media");
      await assertDeniedOrEmpty(c, "select id from public.private_media where id=$1", [medDocA], "coachA select traineeA medical_document");
      await assertDeniedOrEmpty(c, "select id from public.program_assignments where relationship_id=$1", [relB], "coachA select coachB program_assignments");
      await assertDeniedOrEmpty(c, "select id from public.calendar_workouts where relationship_id=$1", [relB], "coachA select coachB calendar_workouts");
      await assertDeniedOrEmpty(c, "select id from public.workout_sessions where relationship_id=$1", [relB], "coachA select coachB workout_sessions");
      await assertDeniedOrEmpty(c, "select id from public.checkins where relationship_id=$1", [relB], "coachA select coachB checkins");
      // Default-deny tables must block direct authenticated reads/writes.
      await assertDeniedOrEmpty(c, "select id from or_private.export_jobs limit 1", [], "coachA select export_jobs");
      await assertDeniedOrEmpty(c, "select id from public.payment_records limit 1", [], "coachA select payment_records");
      await assertDeniedOrEmpty(c, "select id from public.privacy_requests where id=$1", [privacyB], "coachA select privacy_requests");
      await assertDeniedOrEmpty(c, "select id from public.landing_leads where id=$1", [leadId], "coachA select landing_leads");
      await assertDeniedOrEmpty(c, "delete from public.landing_leads where id=$1", [leadId], "coachA delete landing_leads");
    });

    // Trainee A cannot read/update/delete Trainee C's rows or default-deny tables.
    await asRole(traineeA, async (c) => {
      await assertDeniedOrEmpty(c, "select id from public.coach_trainees where id=$1", [relB], "traineeA select traineeC coach_trainees");
      await assertDeniedOrEmpty(c, "select id from public.profiles where id=$1", [traineeC.user.id], "traineeA select traineeC profile");
      await assertDeniedOrEmpty(c, "select id from public.programs where id=$1", [progB], "traineeA select coachB programs");
      await assertDeniedOrEmpty(c, "select relationship_id from public.progress_metrics where relationship_id=$1", [relB], "traineeA select traineeC progress_metrics");
      await assertDeniedOrEmpty(c, "select id from public.chat_messages where id=$1", [msgB], "traineeA select traineeC chat_messages");
      await assertDeniedOrEmpty(c, "select id from public.private_media where id=$1", [mediaB], "traineeA select traineeC private_media");
      await assertDeniedOrEmpty(c, "select id from or_private.export_jobs limit 1", [], "traineeA select export_jobs");
      await assertDeniedOrEmpty(c, "select id from public.payment_records limit 1", [], "traineeA select payment_records");
      await assertDeniedOrEmpty(c, "select id from public.privacy_requests where id=$1", [privacyB], "traineeA select traineeC privacy_requests");
      await assertDeniedOrEmpty(c, "select id from public.landing_leads where id=$1", [leadId], "traineeA select landing_leads");
    });
  });
});
