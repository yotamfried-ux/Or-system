import { expect, test, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { isolatedDatabase } from "../../scripts/verify/guard.mjs";
vi.mock("server-only", () => ({}));

test("requests to move a workout reach the coach once, as they are when the mail is sent, and not after an answer", async () => {
  vi.stubEnv("SESSION_SECRET", "synthetic-secret-for-tests-only-0123456789");
  vi.stubEnv("APP_ORIGIN", "https://app.example.test");
  const db = new Client({ connectionString: isolatedDatabase() });
  await db.connect();
  const { pool } = await import("../../src/lib/cloudsql-client");
  const { processEmailOutbox } = await import("../../src/server/email");
  const { stageMoveRequests } = await import("../../src/server/move-mail");
  const [coach, session, first, second, relOne, relTwo, one, two] = Array.from({ length: 8 }, () => randomUUID());
  // The database's own clock decides about nights, so for this test the quiet hours are at a time that is not now.
  const hours = await db.query<{ a: string; b: string }>("select to_char(timezone('Asia/Jerusalem',now())+interval '10 hours','HH24:00') a, to_char(timezone('Asia/Jerusalem',now())+interval '11 hours','HH24:00') b");
  try {
    await db.query("insert into business_setting_versions(id,category,version,state,settings,effective_from,change_reason,published_at) select $1,'notifications',coalesce(max(version),0)+1,'published',jsonb_build_object('quiet_hours',jsonb_build_object('start',$2::text,'end',$3::text)),now(),'test clock',now() from business_setting_versions where category='notifications'", [randomUUID(), hours.rows[0].a, hours.rows[0].b]);
    for (const id of [coach, first, second]) await db.query("insert into auth.users(id,email,email_confirmed_at) values ($1::uuid,$1::text||'@example.invalid',now())", [id]);
    await db.query("insert into auth.sessions(id,user_id) values ($1,$2)", [session, coach]);
    await db.query("update profiles set role='coach' where id=$1", [coach]);
    for (const [rel, trainee, name, workout, days] of [[relOne, first, "נועה", one, 5], [relTwo, second, "דנה", two, 6]] as const) {
      await db.query("update profiles set display_name=$2 where id=$1", [trainee, name]);
      await db.query("insert into coach_trainees(id,coach_id,trainee_id) values ($1,$2,$3)", [rel, coach, trainee]);
      await db.query("insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months) values ($1,'personal',or_private.today()-2,or_private.today()+90,3)", [rel]);
      await db.query("insert into calendar_workouts(id,relationship_id,scheduled_at,time_zone,kind) values ($1,$2,date_trunc('hour',now())+make_interval(days=>$3),'Asia/Jerusalem','coach')", [workout, rel, days]);
    }
    const ask = (id: string) => db.query("update calendar_workouts set move_state='waiting',move_from=scheduled_at-interval '1 day',move_asked_at=now(),revision=revision+1 where id=$1", [id]);
    const answer = async (id: string, approve: boolean) => {
      await db.query("begin");
      await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: coach, session_id: session, role: "authenticated" })]);
      const { rows } = await db.query("select or_private.calendar_answer_move($1,(select revision from calendar_workouts where id=$1),$2,true) r", [id, approve]);
      await db.query("commit");
      return rows[0].r;
    };
    const rows = async () => (await db.query("select status,body_text,idempotency_key from auth.email_outbox where user_id=$1 and kind='move_request' order by created_at", [coach])).rows;
    const seen: { to: string; subject: string; text: string; idempotencyKey: string }[] = [];
    const refuse = { provider: "synthetic", send: async (m: (typeof seen)[0]) => { seen.push(m); return { ok: false as const, provider: "synthetic", errorCode: "HTTP_429", errorClass: "transient" as const }; } };
    const accept = { provider: "synthetic", send: async (m: (typeof seen)[0]) => { seen.push(m); return { ok: true as const, provider: "synthetic", messageId: m.idempotencyKey }; } };

    // Two requests, several runs at the same moment: one message.
    await ask(one); await ask(two);
    await Promise.all(Array.from({ length: 6 }, () => stageMoveRequests()));
    await stageMoveRequests();
    expect(await rows()).toMatchObject([{ status: "queued" }]);
    const key = (await rows())[0].idempotency_key as string;
    expect((await rows())[0].body_text).not.toMatch(/נועה|דנה/); // names are written only when it is sent

    // One is answered before it goes out. The other one alone is in it, also after the provider refused once.
    expect(await answer(two, true)).toEqual({});
    expect(await processEmailOutbox(5, refuse, key)).toBe(false);
    await db.query("update auth.email_outbox set next_attempt_at=now() where idempotency_key=$1", [key]);
    await Promise.all(Array.from({ length: 4 }, () => processEmailOutbox(5, accept, key)));
    expect(seen).toHaveLength(2);
    expect(seen[1]).toEqual(seen[0]);
    expect(seen[0]).toMatchObject({ to: coach + "@example.invalid", subject: "בקשה של נועה להעברת אימון" });
    expect(seen[0].text).toContain(`&item=${one}`);
    expect(seen[0].text).not.toContain("דנה");
    expect((await rows())[0].status).toBe("sent");
    await stageMoveRequests();
    expect(await rows()).toHaveLength(1); // the same request is not sent again

    // Everything answered before the next message goes out: it is dropped.
    expect(await answer(one, true)).toEqual({});
    await db.query("update calendar_workouts set scheduled_at=scheduled_at+interval '2 hours' where id=$1", [two]);
    await ask(two);
    await stageMoveRequests();
    const next = (await rows())[1];
    expect(next).toMatchObject({ status: "queued" });
    expect(await answer(two, false)).toHaveProperty("undo");
    await processEmailOutbox(5, accept, next.idempotency_key);
    expect((await rows())[1].status).toBe("cancelled");
    expect(seen).toHaveLength(2);
  } finally {
    // The system has one coach, and the suites after this one count on it.
    await db.query("rollback");
    await db.query("update profiles set role='trainee' where id=$1", [coach]);
    await db.query("update auth.email_outbox set status='cancelled' where user_id=any($1) and status in ('queued','failed')", [[coach, first, second]]);
    vi.unstubAllEnvs();
    await pool?.end?.();
    await db.end();
  }
});
