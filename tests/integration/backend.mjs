import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Client } from "pg";
import {admin,anonymous,synthetic,db} from "../../scripts/verify/fixture.mjs";
const {OR_TEST_APP_URL:app,CRON_SECRET:cron}=process.env;
function result(response, action) {
  assert.equal(response.error?.code, undefined, `${action} failed: ${response.error?.code ?? response.error?.statusCode ?? "provider_error"}`);
  assert.equal(response.error, null, action);
  return response.data;
}

function sql(statement) {
  return execFileSync(process.env.OR_TEST_PSQL ?? "psql", [
    "-X", "-At", "-v", "ON_ERROR_STOP=1", db, "-c", statement,
  ], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

async function createAccount(label, coach = false) {
  const email = `${label}.${randomUUID()}@example.com`;
  const password = `Synthetic-${randomUUID()}-Only!`;
  return synthetic(email,password,coach);

}

const rpc = async (client, name, args) => result(await client.rpc(name, args), name);

test("Auth, relationship isolation, GCS and versioned Cloud Run routes", async (t) => {
  const coach = await createAccount("coach", true);
  const trainee = await createAccount("trainee");
  const outsider = await createAccount("outsider");
  await t.test("forged and cross-origin requests cannot sign out another account",async()=>{
    const response=await fetch(app+"/auth/signout",{method:"POST",headers:{cookie:"or_session="+trainee.token,origin:"https://other.example.com"},redirect:"manual"});
    assert.equal(response.status,403);
    assert.equal((await fetch(app+"/api/v1/exports/"+randomUUID(),{headers:{cookie:"or_session="+trainee.token+"1"}})).status,401);
  });

  const invitation = await rpc(coach.client, "create_invitation_v1", { p_email: trainee.email });
  const invalidAccept = await outsider.client.rpc("accept_invitation_v1", { p_token: invitation.token });
  assert.equal(invalidAccept.error?.code, "42501");
  const relationship = await rpc(trainee.client, "accept_invitation_v1", { p_token: invitation.token });

  await t.test("unrelated and anonymous callers cannot read scoped records", async () => {
    const read = (client) => client.from("coach_trainees").select("id").eq("id", relationship);
    assert.deepEqual(result(await read(coach.client), "coach scope"), [{ id: relationship }]);
    assert.deepEqual(result(await read(outsider.client), "outsider scope"), []);
    assert.equal((await read(anonymous)).error?.code, "42501");
    assert.equal((await outsider.client.rpc("run_engagement_jobs")).error?.message, "rpc_unavailable");
  });

  await t.test("concurrent workout sync preserves one revision and replays accepted operations", async () => {
    const exercise = randomUUID();
    const program = randomUUID();
    const assignment = randomUUID();
    const workout = randomUUID();
    await rpc(coach.client, "save_exercise_v1", {
      p_id: exercise, p_name: "Synthetic exercise", p_category: "legs",
      p_equipment: [], p_instructions: "", p_notes: "",
    });
    await rpc(coach.client, "publish_program_v1", {
      p_id: program, p_name: "Synthetic program", p_expected_version: 0,
      p_workouts: [{
        key: "A", name: "Workout A", classification: "full_body",
        groups: [{ type: "regular", exercises: [{ exercise_id: exercise, sets: [{ reps: 8, rest_seconds: 60 }] }] }],
      }],
    });
    await rpc(coach.client, "assign_program_v1", {
      p_id: assignment, p_relationship_id: relationship, p_program_id: program, p_program_version: 1,
    });
    await rpc(coach.client, "schedule_workout_v1", {
      p_id: workout, p_assignment_id: assignment, p_workout_key: "A",
      p_scheduled_at: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
      p_time_zone: "Asia/Jerusalem",
    });
    const open = () => rpc(trainee.client, "open_workout_v1", { p_calendar_workout_id: workout });
    const [session, duplicate] = await Promise.all([open(), open()]);
    assert.equal(duplicate.id, session.id);
    const { id: item } = result(await trainee.client.from("workout_items").select("id")
      .eq("session_id", session.id).single(), "workout item");
    const args = (weight) => ({
      p_session_id: session.id, p_operation_id: randomUUID(), p_base_revision: 0,
      p_command: { type: "set", item_id: item, ordinal: 1, reps: 8, completed: true, weight_kg: weight },
    });
    const operations = [args(10), args(15)];
    const replies = await Promise.all(operations.map((operation) => trainee.client.rpc("sync_workout_v1", operation)));
    const accepted = replies.findIndex((reply) => reply.error === null);
    assert.ok(accepted >= 0);
    assert.equal(replies[1 - accepted].error?.code, "PT409");
    assert.equal(replies[accepted].data.revision, 1);
    assert.deepEqual(await rpc(trainee.client, "sync_workout_v1", operations[accepted]), replies[accepted].data);
  });

  let approvedDeletion;
  await t.test("private media is uploaded through Storage and signed only for authorized users", async () => {
    const bucket="or-progress-photos";
    const syntheticImage = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBOgAAAAASUVORK5CYII=", "base64");
    async function upload(angle,token) {
      const form=new FormData();
      form.set("file",new File([syntheticImage],"test.png",{type:"image/png"}));
      form.set("angle",angle);form.set("kind","progress_photo");form.set("share","on");
      return fetch(app+"/api/v1/media",{method:"POST",headers:{origin:app,cookie:"or_session="+token},body:form});
    }
    assert.equal((await upload("front",outsider.token)).status,403);
    const created=await upload("front",trainee.token);
    assert.equal(created.status,201);
    const {id:mediaId}=await created.json();
    const download = (token) => fetch(`${app}/api/v1/media/${mediaId}/download`, {
      headers: token ? { cookie: `or_session=${token}` } : {},
    });
    assert.equal((await download()).status, 401);
    assert.equal((await download(outsider.token)).status, 404);
    const signed = await download(coach.token);
    assert.equal(signed.status, 200);
    assert.equal(signed.headers.get("cache-control"), "private, no-store");
    const link = await signed.json();
    assert.equal(link.expiresInSeconds, 60);
    const media = await fetch(link.url);
    assert.equal(media.status, 200);
    const directives = media.headers.get("cache-control")?.toLowerCase().split(/\s*,\s*/);
    assert.ok(directives?.includes("private") && directives.includes("no-store"),
      "the object response itself must forbid storage");
    assert.equal(Buffer.compare(Buffer.from(await media.arrayBuffer()), syntheticImage), 0);
    await rpc(trainee.client, "set_private_media_sharing_v1", { p_media_id: mediaId, p_shared: false });
    assert.equal((await download(coach.token)).status, 404);
    assert.equal((await download(trainee.token)).status, 200);
    await rpc(trainee.client, "request_private_media_deletion_v1", { p_media_id: mediaId });
    assert.equal((await download(trainee.token)).status, 404);
    await rpc(admin, "approve_private_media_deletion_v1", {
      p_media_id: mediaId, p_approval_reference: "synthetic-test",
    });
    approvedDeletion = { mediaId, bucket, objectName: mediaId };

    assert.equal((await upload("side",trainee.token)).status,201);
  });

  await t.test("every route sends strict security headers", async () => {
    const response = await fetch(`${app}/api/v1/health`);
    assert.equal(response.headers.get("x-powered-by"), null);
    assert.match(response.headers.get("content-security-policy") ?? "", /default-src 'none'/);
    assert.equal(response.headers.get("x-frame-options"), "DENY");
    // same-origin (commit 9203600): browsers send Origin: null on the logout POST under no-referrer, which broke logout;
    // same-origin still never leaks a referrer to another origin.
    assert.equal(response.headers.get("referrer-policy"), "same-origin");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    const body = await response.json();
    assert.equal(body.status, "ok");
    assert.equal(body.apiVersion, 1);
  });

  await t.test("cron requires its token and records successful heartbeats", async () => {
    const jobs = (credential) => fetch(`${app}/api/internal/jobs`, {
      headers: { Authorization: `Bearer ${credential}` },
    });
    assert.equal((await jobs("wrong")).status, 401);
    const trigger = (query, token = cron) => fetch(`${app}/api/internal/jobs${query}`, {
      method:"POST", headers:{Authorization:`Bearer ${token}`},
    });
    assert.equal((await trigger("?job=engagement","wrong")).status,401);
    for(const query of ["","?job=unknown","?job=engagement&job=email_delivery"]) {
      assert.equal((await trigger(query)).status,400);
    }
    for (const job of ["email_delivery","engagement","membership","export_purge","retention","media_deletion","eos_export"]) {
      const selected = await trigger("?job="+job);
      assert.equal(selected.status,200,job);
      assert.deepEqual((await selected.json()).jobs,[{job,ok:true}]);
    }
    // A duplicate must not claim a successful heartbeat for a pending worker.
    const holder=new Client({connectionString:db});
    const heartbeat=()=>sql("select attempted_at::text from or_private.job_runs where job='engagement'");
    const previous=heartbeat();
    await holder.connect();
    try {
      await holder.query("begin");
      await holder.query("select pg_advisory_xact_lock(389124741)");
      const busy=await trigger("?job=engagement");
      assert.equal(busy.status,202);
      assert.deepEqual((await busy.json()).jobs,[{job:"engagement",ok:true,skipped:"busy"}]);
      assert.equal(heartbeat(),previous);
    } finally {await holder.end();}
    assert.equal((await trigger("?job=engagement")).status,200);
    assert.notEqual(heartbeat(),previous);
    const response = await jobs(cron);
    assert.equal(response.status, 200);
    assert.equal(sql("select count(*) from or_private.job_runs where outcome='succeeded'"), "7");
    if (approvedDeletion) {
      const { mediaId, bucket, objectName } = approvedDeletion;
      assert.equal(sql(`select state from public.private_media where id='${mediaId}'`), "deleted");
      assert.equal(sql(`select count(*) from storage.objects where bucket_id='${bucket}' and name='${objectName}'`),"0");
    }
  });

  await t.test("session logout revokes database access for an existing token", async () => {
    const logout=await fetch(app+"/auth/signout",{method:"POST",headers:{origin:app,cookie:"or_session="+trainee.token},redirect:"manual"});
    assert.equal(logout.status,303);
    const oldClient=trainee.client;
    const rows = await oldClient.from("coach_trainees").select("id").eq("id", relationship);
    assert.deepEqual(result(rows, "revoked access"), []);
  });

  await t.test("published_content_v1 serves approved terms and hides unapproved drafts", async () => {
    const draftId = randomUUID();
    const pubId = randomUUID();
    sql(`insert into public.content_versions (id, kind, tier, version, locale, content, content_sha256, approved_at) values
      ('${draftId}', 'terms', 'basic', 9901, 'he-IL', '{"title":"טיוטה","text":"טיוטת תנאים סינתטית","disclaimer":"בדיקה"}'::jsonb, decode('00', 'hex'), null),
      ('${pubId}', 'terms', 'basic', 9902, 'he-IL', '{"title":"תנאי שימוש מאושרים","text":"תנאים סינתטיים מאושרים","disclaimer":"בדיקה"}'::jsonb, decode('01', 'hex'), now() - interval '1 minute')`);
    try {
      const pub = result(await anonymous.rpc("published_content_v1", { p_kind: "terms", p_scope: "basic" }), "published terms");
      assert.equal(pub?.id, pubId);
      assert.equal(pub?.content?.title, "תנאי שימוש מאושרים");
    } finally {
      // Approved versions are immutable by design (published_content_immutable); only the draft can be removed.
      // The approved synthetic row stays in this disposable database.
      sql(`delete from public.content_versions where id = '${draftId}'`);
    }
  });

  await t.test("auth.claim_email_outbox enforces idempotency and SKIP LOCKED lease", async () => {
    const key = `integ:${randomUUID()}`;
    sql(`insert into auth.email_outbox (idempotency_key, kind, recipient_email, subject, body_text)
         values ('${key}', 'verification', 'synth@example.com', 'Verify', 'Code')
         on conflict (idempotency_key) do nothing`);
    sql(`insert into auth.email_outbox (idempotency_key, kind, recipient_email, subject, body_text)
         values ('${key}', 'verification', 'synth@example.com', 'Verify', 'Code')
         on conflict (idempotency_key) do nothing`);
    assert.equal(sql(`select count(*) from auth.email_outbox where idempotency_key = '${key}'`), "1");
    const claimed = sql(`select count(*) from auth.claim_email_outbox(10) where idempotency_key = '${key}'`);
    assert.equal(claimed, "1");
    const secondClaim = sql(`select count(*) from auth.claim_email_outbox(10) where idempotency_key = '${key}'`);
    assert.equal(secondClaim, "0");
    sql(`delete from auth.email_outbox where idempotency_key = '${key}'`);
  });
});
