import { expect, test, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { isolatedDatabase } from "../../scripts/verify/guard.mjs";
vi.mock("server-only", () => ({}));

test("a reminder is written when it is sent, once under parallel runs, and again after a refusal", async () => {
  vi.stubEnv("SESSION_SECRET", "synthetic-secret-for-tests-only-0123456789");
  vi.stubEnv("APP_ORIGIN", "https://app.example.test");
  const db = new Client({ connectionString: isolatedDatabase() });
  await db.connect();
  const { pool } = await import("../../src/lib/cloudsql-client");
  const { processEmailOutbox } = await import("../../src/server/email");
  const { stageReminderMail } = await import("../../src/server/reminders");
  const [coach, trainee, rel, program, assignment, workout] = Array.from({ length: 6 }, () => randomUUID());
  // The database's own clock decides about nights, so for this test the quiet hours are at a time that is not now.
  // They hold since yesterday: the reminder below was due an hour ago, and is judged by the hours of that moment.
  // Published settings are never deleted, so the row stays in the disposable database.
  const hours = await db.query<{ a: string; b: string }>("select to_char(timezone('Asia/Jerusalem',now())+interval '10 hours','HH24:00') a, to_char(timezone('Asia/Jerusalem',now())+interval '11 hours','HH24:00') b");
  try {
    await db.query("insert into business_setting_versions(id,category,version,state,settings,effective_from,change_reason,published_at) select $1,'notifications',coalesce(max(version),0)+1,'published',jsonb_build_object('quiet_hours',jsonb_build_object('start',$2::text,'end',$3::text)),now()-interval '1 day','test clock',now() from business_setting_versions where category='notifications'", [randomUUID(), hours.rows[0].a, hours.rows[0].b]);
    await db.query("insert into auth.users(id,email,email_confirmed_at) values ($1,$3,now()),($2,$4,now())", [coach, trainee, coach + "@example.invalid", trainee + "@example.invalid"]);
    await db.query("update profiles set role='coach' where id=$1", [coach]);
    await db.query("insert into coach_trainees(id,coach_id,trainee_id) values ($1,$2,$3)", [rel, coach, trainee]);
    await db.query("insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months) values ($1,'basic',or_private.today()-2,or_private.today()+90,3)", [rel]);
    await db.query("begin"); // The program and its version point at each other.
    await db.query("insert into programs(id,coach_id,name,latest_version) values ($1,$2,'p',1)", [program, coach]);
    await db.query("insert into program_versions(program_id,version,name,workouts) values ($1,1,'p','[]')", [program]);
    await db.query("commit");
    await db.query("insert into program_assignments(id,relationship_id,program_id,program_version) values ($1,$2,$3,1)", [assignment, rel, program]);
    await db.query("insert into or_private.reminder_settings(coach_id,workout_leads) values ($1,'{PT3H}')", [coach]);
    await db.query("insert into calendar_workouts(id,relationship_id,assignment_id,workout_key,scheduled_at,time_zone) values ($1,$2,$3,'a',now()+interval '2 hours','Asia/Jerusalem')", [workout, rel, assignment]);
    const rows = async () => (await db.query("select id,status,subject,body_text,idempotency_key from auth.email_outbox where user_id=$1 order by created_at", [trainee])).rows;

    await Promise.all(Array.from({ length: 6 }, () => stageReminderMail()));
    await stageReminderMail();
    expect(await rows()).toMatchObject([{ status: "queued", subject: "", body_text: "" }]);
    const key = (await rows())[0].idempotency_key as string;

    const seen: { to: string; subject: string; text: string; idempotencyKey: string; unsubscribe?: string | null }[] = [];
    const refuse = { provider: "synthetic", send: async (m: (typeof seen)[0]) => { seen.push(m); return { ok: false as const, provider: "synthetic", errorCode: "HTTP_429", errorClass: "transient" as const }; } };
    expect(await processEmailOutbox(5, refuse, key)).toBe(false);
    await db.query("update auth.email_outbox set next_attempt_at=now() where idempotency_key=$1", [key]);
    const accept = { provider: "synthetic", send: async (m: (typeof seen)[0]) => { seen.push(m); return { ok: true as const, provider: "synthetic", messageId: key }; } };
    await Promise.all(Array.from({ length: 4 }, () => processEmailOutbox(5, accept, key)));
    expect(seen).toHaveLength(2);
    expect(seen[1]).toEqual(seen[0]);
    expect(seen[0].to).toBe(trainee + "@example.invalid");
    expect(seen[0].text).toContain(`https://app.example.test/app/workout/${workout}`);
    expect(seen[0].unsubscribe).toMatch(/^https:\/\/app\.example\.test\/api\/v1\/mail\/reminders\?code=/);
    expect((await rows())[0].status).toBe("sent");

    // The coach cancels: told once, and a message that no longer holds is dropped without being sent.
    const as = async (sql: string) => { await db.query("begin"); await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: coach })]); await db.query(sql, [workout]); await db.query("commit"); };
    await as("update calendar_workouts set state='cancelled',revision=revision+1 where id=$1");
    await db.query("update or_private.workout_changes set last_at=now()-interval '6 minutes' where workout_id=$1", [workout]);
    await stageReminderMail();
    const told = (await rows())[1];
    expect(told).toMatchObject({ status: "queued" });
    await as("update calendar_workouts set state='planned',revision=revision+1 where id=$1");
    await processEmailOutbox(5, accept, told.idempotency_key);
    expect((await rows())[1].status).toBe("cancelled");
    expect(seen).toHaveLength(2);
  } finally {
    // The system has one coach, and the suites after this one count on it.
    await db.query("rollback");
    await db.query("update profiles set role='trainee' where id=$1", [coach]);
    await db.query("update auth.email_outbox set status='cancelled' where user_id=$1 and status in ('queued','failed')", [trainee]);
    vi.unstubAllEnvs();
    await pool?.end?.();
    await db.end();
  }
});
