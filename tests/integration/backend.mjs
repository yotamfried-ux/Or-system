import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";

const {
  NEXT_PUBLIC_SUPABASE_URL: url,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
  SUPABASE_SECRET_KEY: secret,
  OR_TEST_DB_URL: db,
  OR_TEST_APP_URL: app,
  CRON_SECRET: cron,
} = process.env;
const authOptions = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const admin = createClient(url, secret, authOptions);
const makeClient = () => createClient(url, key, authOptions);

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
  const { user } = result(await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { role: "coach" },
  }), "create synthetic account");
  assert.match(user.id, /^[0-9a-f-]{36}$/);
  if (coach) sql(`update public.profiles set role='coach' where id='${user.id}'`);
  const client = makeClient();
  const { session } = result(await client.auth.signInWithPassword({ email, password }), "sign in");
  assert.ok(session?.access_token);
  return { email, user, client, token: session.access_token };
}

const rpc = async (client, name, args) => result(await client.rpc(name, args), name);

test("Auth, relationship isolation, Storage and versioned Vercel routes", async (t) => {
  const coach = await createAccount("coach", true);
  const trainee = await createAccount("trainee");
  const outsider = await createAccount("outsider");
  const anonymous = makeClient();

  await t.test("registered email can verify identity and recover a password", async () => {
    const email = `recovery.${randomUUID()}@example.com`;
    const password = `Synthetic-${randomUUID()}-Original!`;
    const newPassword = `Synthetic-${randomUUID()}-Recovered!`;
    const signup = result(await admin.auth.admin.generateLink({ type: "signup", email, password }), "signup link");
    const client = makeClient();
    const verified = result(await client.auth.verifyOtp({
      type: "signup", token_hash: signup.properties.hashed_token,
    }), "verification");
    assert.equal(verified.user?.email, email);
    const recovery = result(await admin.auth.admin.generateLink({ type: "recovery", email }), "recovery link");
    result(await client.auth.verifyOtp({
      type: "recovery", token_hash: recovery.properties.hashed_token,
    }), "verify recovery");
    result(await client.auth.updateUser({ password: newPassword }), "change password");
    assert.ok((await makeClient().auth.signInWithPassword({ email, password })).error);
    result(await makeClient().auth.signInWithPassword({ email, password: newPassword }), "recovered login");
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
    assert.equal((await outsider.client.rpc("run_engagement_jobs")).error?.code, "42501");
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
    const mediaId = randomUUID();
    const photo = await rpc(trainee.client, "reserve_private_media_v1", {
      p_media_id: mediaId,
      p_relationship_id: relationship,
      p_kind: "progress_photo",
      p_photo_month: `${new Date().toISOString().slice(0, 7)}-01`,
      p_photo_angle: "front",
      p_share_with_coach: true,
    });
    const bucket = "or-progress-photos";
    const syntheticImage = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBOgAAAAASUVORK5CYII=", "base64");
    const fileType = { contentType: "image/png", upsert: false };
    assert.ok((await outsider.client.storage.from(bucket).upload(photo.object_name, syntheticImage, fileType)).error);
    result(await trainee.client.storage.from(bucket).upload(photo.object_name, syntheticImage, fileType), "Storage upload");
    await rpc(trainee.client, "finalize_private_media_v1", { p_media_id: mediaId });
    assert.ok((await coach.client.storage.from(bucket).download(photo.object_name)).error);

    const download = (token) => fetch(`${app}/api/v1/media/${mediaId}/download`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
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
    assert.equal(Buffer.compare(Buffer.from(await media.arrayBuffer()), syntheticImage), 0);
    await rpc(trainee.client, "set_private_media_sharing_v1", { p_media_id: mediaId, p_shared: false });
    assert.equal((await download(coach.token)).status, 404);
    assert.equal((await download(trainee.token)).status, 200);
    await rpc(trainee.client, "request_private_media_deletion_v1", { p_media_id: mediaId });
    assert.equal((await download(trainee.token)).status, 404);
    await rpc(admin, "approve_private_media_deletion_v1", {
      p_media_id: mediaId, p_approval_reference: "synthetic-test",
    });
    approvedDeletion = { mediaId, bucket, objectName: photo.object_name };

    const retainedId = randomUUID();
    const retained = await rpc(trainee.client, "reserve_private_media_v1", {
      p_media_id: retainedId,
      p_relationship_id: relationship,
      p_kind: "progress_photo",
      p_photo_month: photo.photo_month,
      p_photo_angle: "side",
    });
    result(await trainee.client.storage.from(bucket).upload(retained.object_name, syntheticImage, fileType), "retained fixture upload");
    await rpc(trainee.client, "finalize_private_media_v1", { p_media_id: retainedId });
  });

  await t.test("every route sends strict security headers", async () => {
    const response = await fetch(`${app}/api/v1/health`);
    assert.equal(response.headers.get("x-powered-by"), null);
    assert.match(response.headers.get("content-security-policy") ?? "", /default-src 'none'/);
    assert.equal(response.headers.get("x-frame-options"), "DENY");
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  });

  await t.test("cron requires its token and records successful heartbeats", async () => {
    const jobs = (credential) => fetch(`${app}/api/internal/jobs`, {
      headers: { Authorization: `Bearer ${credential}` },
    });
    assert.equal((await jobs("wrong")).status, 401);
    const response = await jobs(cron);
    assert.equal(response.status, 200);
    assert.equal(sql("select count(*) from or_private.job_runs where outcome='succeeded'"), "6");
    if (approvedDeletion) {
      const { mediaId, bucket, objectName } = approvedDeletion;
      assert.equal(sql(`select state from public.private_media where id='${mediaId}'`), "deleted");
      assert.ok((await admin.storage.from(bucket).download(objectName)).error);
    }
  });

  await t.test("session logout revokes database access for an existing token", async () => {
    result(await trainee.client.auth.signOut({ scope: "local" }), "logout");
    const oldClient = createClient(url, key, { ...authOptions, accessToken: async () => trainee.token });
    const rows = await oldClient.from("coach_trainees").select("id").eq("id", relationship);
    assert.deepEqual(result(rows, "revoked access"), []);
  });
});
