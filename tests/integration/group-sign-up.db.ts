import { expect, test, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { isolatedDatabase } from "../../scripts/verify/guard.mjs";
vi.mock("server-only", () => ({}));

test("the last place in a group workout goes to one person, and an offered place reaches the next one by mail once", async () => {
  vi.stubEnv("SESSION_SECRET", "synthetic-secret-for-tests-only-0123456789");
  vi.stubEnv("APP_ORIGIN", "https://app.example.test");
  const db = new Client({ connectionString: isolatedDatabase() });
  await db.connect();
  const { pool } = await import("../../src/lib/cloudsql-client");
  const { processEmailOutbox } = await import("../../src/server/email");
  const { stageGroupMail } = await import("../../src/server/group-mail");
  const coach = randomUUID(), group = randomUUID(), people = Array.from({ length: 6 }, () => ({ user: randomUUID(), session: randomUUID(), rel: randomUUID() }));
  const others = await Promise.all(people.map(async () => { const c = new Client({ connectionString: isolatedDatabase() }); await c.connect(); return c; }));
  const hours = await db.query<{ a: string; b: string }>("select to_char(timezone('Asia/Jerusalem',now())+interval '10 hours','HH24:00') a, to_char(timezone('Asia/Jerusalem',now())+interval '11 hours','HH24:00') b");
  const as = async (n: number, sql: string) => {
    const c = others[n];
    await c.query("begin");
    try {
      await c.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: people[n].user, session_id: people[n].session, role: "authenticated" })]);
      await c.query("set local role authenticated");
      const { rows } = await c.query(sql, [group]);
      await c.query("commit");
      return rows[0].r as string | null;
    } catch (error) { await c.query("rollback"); throw error; }
  };
  const join = (n: number) => as(n, "select or_private.group_sign_up($1) r");
  try {
    await db.query("insert into business_setting_versions(id,category,version,state,settings,effective_from,change_reason,published_at) select $1,'notifications',coalesce(max(version),0)+1,'published',jsonb_build_object('quiet_hours',jsonb_build_object('start',$2::text,'end',$3::text)),now(),'test clock',now() from business_setting_versions where category='notifications'", [randomUUID(), hours.rows[0].a, hours.rows[0].b]);
    for (const id of [coach, ...people.map((p) => p.user)]) await db.query("insert into auth.users(id,email,email_confirmed_at) values ($1::uuid,$1::text||'@example.invalid',now())", [id]);
    await db.query("update profiles set role='coach' where id=$1", [coach]);
    for (const p of people) {
      await db.query("insert into auth.sessions(id,user_id) values ($1,$2)", [p.session, p.user]);
      await db.query("insert into coach_trainees(id,coach_id,trainee_id) values ($1,$2,$3)", [p.rel, coach, p.user]);
      await db.query("insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months) values ($1,'group',or_private.today()-2,or_private.today()+90,3)", [p.rel]);
    }
    await db.query("insert into group_sessions(id,coach_id,label,scheduled_at,time_zone,sign_up,capacity) values ($1,$2,'Strength',date_trunc('hour',now())+interval '6 days','Asia/Jerusalem','open',2)", [group, coach]);

    // One place is left, and five press at the same moment.
    expect(await join(0)).toBe("in");
    const got = await Promise.all([1, 2, 3, 4, 5].map(join));
    expect(got.filter((x) => x === "in")).toHaveLength(1);
    expect(got.filter((x) => x === "waiting")).toHaveLength(4);
    const seats = async () => (await db.query("select count(*)::int n from group_session_participants where group_session_id=$1 and removed_at is null", [group])).rows[0].n;
    expect(await seats()).toBe(2);

    // Both who are in leave together, and somebody joins twice: two offers, to the first two in line, and never a third place.
    const winner = got.indexOf("in") + 1;
    await Promise.all([as(0, "select null::text r from or_private.group_leave($1)"), as(winner, "select null::text r from or_private.group_leave($1)")]);
    const line = (await db.query<{ relationship_id: string; state: string }>("select relationship_id,state from or_private.group_requests where group_session_id=$1 order by created_at,id", [group])).rows;
    expect(line.map((x) => x.state)).toEqual(["offered", "offered", "waiting", "waiting"]);
    const first = people.findIndex((p) => p.rel === line[0].relationship_id), second = people.findIndex((p) => p.rel === line[1].relationship_id);
    // Taking the place twice, and somebody new who comes at the same moment, make one place.
    expect(await Promise.all([as(first, "select or_private.group_accept($1) r"), as(first, "select or_private.group_accept($1) r"), join(0)])).toEqual(["in", "in", "waiting"]);
    await expect(as(0, "select or_private.group_accept($1) r")).rejects.toThrow("group_offer_over");
    expect(await seats()).toBe(1);

    // The offer that is still open: one mail, also when the job runs several times, and it names nobody.
    await db.query("update or_private.group_requests set changed_at=changed_at-interval '5 minutes' where group_session_id=$1", [group]);
    await Promise.all(Array.from({ length: 5 }, () => stageGroupMail()));
    await stageGroupMail();
    const mails = (await db.query<{ user_id: string; idempotency_key: string }>("select user_id,idempotency_key from auth.email_outbox where kind='group_notice' and user_id=any($1)", [people.map((p) => p.user)])).rows;
    expect(mails.map((m) => m.user_id)).toEqual([people[second].user]);
    const seen: { to: string; subject: string; text: string }[] = [];
    const accept = { provider: "synthetic", send: async (m: { to: string; subject: string; text: string; idempotencyKey: string }) => { seen.push(m); return { ok: true as const, provider: "synthetic", messageId: m.idempotencyKey }; } };
    await Promise.all(Array.from({ length: 3 }, () => processEmailOutbox(5, accept, mails[0].idempotency_key)));
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ to: people[second].user + "@example.invalid", subject: "התפנה מקום באימון קבוצתי" });

    // Nobody answers: the job passes the place on.
    await db.query("update or_private.group_requests set offer_until=now()-interval '1 second' where group_session_id=$1 and state='offered'", [group]);
    await stageGroupMail();
    expect((await db.query("select state from or_private.group_requests where group_session_id=$1 and relationship_id<>$2 order by created_at,id", [group, line[0].relationship_id])).rows.map((x) => x.state)).toEqual(["passed", "offered", "waiting", "waiting"]);
  } finally {
    await db.query("update profiles set role='trainee' where id=$1", [coach]);
    await db.query("update group_sessions set state='cancelled' where id=$1", [group]);
    await db.query("update auth.email_outbox set status='cancelled' where user_id=any($1) and status in ('queued','failed')", [[coach, ...people.map((p) => p.user)]]);
    vi.unstubAllEnvs();
    await pool?.end?.();
    await Promise.all(others.map((c) => c.end()));
    await db.end();
  }
});
