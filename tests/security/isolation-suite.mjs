// Comprehensive Security & Isolation Verification Suite (Q05 / Q11)
// Adapted from Tori scripts/security/01..10 for Momentus Cloud SQL + Cloud Run.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { anonymous, db, synthetic } from "../../scripts/verify/fixture.mjs";

const app = process.env.OR_TEST_APP_URL;

test("Q05/Q11 security & isolation suite", async (t) => {
  const coach = await synthetic(`sec-coach.${randomUUID()}@example.com`, `SecCoach-1${randomUUID().slice(0, 6)}`, true);
  const traineeA = await synthetic(`sec-a.${randomUUID()}@example.com`, `SecTrainee-1${randomUUID().slice(0, 6)}`, false);
  const traineeB = await synthetic(`sec-b.${randomUUID()}@example.com`, `SecTrainee-1${randomUUID().slice(0, 6)}`, false);
  execFileSync("psql", ["-X", "-v", "ON_ERROR_STOP=1", db, "-c",
    `insert into coach_trainees (coach_id, trainee_id, active) values ('${coach.user.id}', '${traineeA.user.id}', true);`]);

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
});
