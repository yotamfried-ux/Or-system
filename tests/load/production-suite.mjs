// Isolated performance, load, and stress suite (never targets production/staging).
// Runs against an ephemeral PostgreSQL 15 instance + local Next.js production build.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import { admin, db, synthetic } from "../../scripts/verify/fixture.mjs";

const app = process.env.OR_TEST_APP_URL;
if (!app || !/^http:\/\/127\.0\.0\.1:\d+$/.test(app)) {
  throw new Error("OR_TEST_APP_URL must point to local test server (http://127.0.0.1:PORT)");
}

const sql = (s) =>
  execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", db, "-c", s], { encoding: "utf8" }).trim();

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[idx].toFixed(2));
}

async function runStage(name, concurrency, totalRequests, fn) {
  const latencies = [];
  let errors = 0;
  const t0 = performance.now();
  let nextIdx = 0;

  async function worker() {
    while (true) {
      const i = nextIdx++;
      if (i >= totalRequests) return;
      const start = performance.now();
      try {
        const ok = await fn(i);
        if (!ok) errors++;
      } catch {
        errors++;
      }
      latencies.push(performance.now() - start);
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const elapsedSec = (performance.now() - t0) / 1000;
  latencies.sort((a, b) => a - b);
  return {
    stage: name,
    concurrency,
    requests: totalRequests,
    rps: Number((totalRequests / elapsedSec).toFixed(1)),
    errors,
    errorRate: Number(((errors / totalRequests) * 100).toFixed(2)),
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    p99Ms: percentile(latencies, 99),
  };
}

// Seed 25 -> 100 -> 500 synthetic trainees for tiered capacity benchmarks (Q12).
const coachEmail = `load-coach.${randomUUID()}@example.com`;
const coachPass = `Synthetic-${randomUUID()}-Load!`;
const coach = await synthetic(coachEmail, coachPass, true, true);
sql(`update public.profiles set role='coach' where id='${coach.user.id}';
  insert into or_private.owner_grants(profile_id) values ('${coach.user.id}') on conflict do nothing;`);

function seedTrainees(count) {
  sql(`insert into auth.users(id,email) select gen_random_uuid(), 'loadt'||g||'.${randomUUID()}@example.com' from generate_series(1,${count}) g;
  insert into public.coach_trainees(coach_id,trainee_id) select '${coach.user.id}', id from auth.users where email like 'loadt%' and id not in (select trainee_id from public.coach_trainees);
  insert into public.onboarding(relationship_id,full_name) select id, 'מתאמן '||row_number() over () from public.coach_trainees where coach_id='${coach.user.id}' and id not in (select relationship_id from public.onboarding);
  insert into public.memberships(relationship_id,tier,starts_on,ends_on,initial_months,remaining_sessions,initial_sessions)
    select id, 'premium', current_date-5, current_date+60, 3, 12, 12 from public.coach_trainees where coach_id='${coach.user.id}' and id not in (select relationship_id from public.memberships);`);
}

seedTrainees(25);
results.push(await runStage("coach_dashboard_single_user_25", 1, 20, async () => (await fetch(`${app}/coach`, { headers: { cookie: `or_session=${coach.token}` } })).status === 200));
results.push(await runStage("coach_clients_single_user_25", 1, 20, async () => (await fetch(`${app}/coach/clients`, { headers: { cookie: `or_session=${coach.token}` } })).status === 200));

seedTrainees(75); // total = 100
results.push(await runStage("coach_dashboard_single_user_100", 1, 20, async () => (await fetch(`${app}/coach`, { headers: { cookie: `or_session=${coach.token}` } })).status === 200));
results.push(await runStage("coach_clients_single_user_100", 1, 20, async () => (await fetch(`${app}/coach/clients`, { headers: { cookie: `or_session=${coach.token}` } })).status === 200));

seedTrainees(400); // total = 500
results.push(await runStage("coach_dashboard_single_user_500", 1, 20, async () => (await fetch(`${app}/coach`, { headers: { cookie: `or_session=${coach.token}` } })).status === 200));
results.push(await runStage("coach_clients_single_user_500", 1, 20, async () => (await fetch(`${app}/coach/clients`, { headers: { cookie: `or_session=${coach.token}` } })).status === 200));
results.push(await runStage("coach_clients_search_500", 1, 20, async () => (await fetch(`${app}/coach/clients?q=${encodeURIComponent("מתאמן")}`, { headers: { cookie: `or_session=${coach.token}` } })).status === 200));

// Publish a synthetic landing page so POST /api/v1/leads exercises the real submit_lead_v1 path
const lp = await coach.client.rpc("save_landing_draft_v1", {
  p_expected_revision: 0,
  p_content: { hero: { title: "Load Test" }, plans: [], sections: ["contact"] },
});
if (lp.error) throw new Error(lp.error.message);
const pub = await coach.client.rpc("publish_landing_v1", { p_request_id: randomUUID(), p_expected_revision: lp.data.revision });
if (pub.error) throw new Error(pub.error.message);

const results = [];

// 1. Baseline: Health & DB readiness
results.push(await runStage("health_liveness_baseline", 5, 100, async () => (await fetch(`${app}/api/v1/health`)).status === 200));
results.push(await runStage("health_db_readiness", 10, 100, async () => (await fetch(`${app}/api/v1/health?ready=1`)).status === 200));

// 2. Public Landing Page (Instagram burst simulation)
results.push(await runStage("landing_page_burst_c25", 25, 150, async () => (await fetch(`${app}/`)).status === 200));

// 3. Consultation Lead Submission (POST /api/v1/leads)
results.push(
  await runStage("lead_intake_sustained_c10", 10, 50, async (i) => {
    const res = await fetch(`${app}/api/v1/leads`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: app, "x-forwarded-for": `198.51.100.${(i % 200) + 1}` },
      body: JSON.stringify({
        id: randomUUID(),
        name: `Load Lead ${i}`,
        contactKind: "phone",
        contact: "0500000001",
        message: "load test",
        noticeVersion: 1,
        website: "",
      }),
    });
    return res.status === 201 || res.status === 200;
  }),
);

// 4. Coach Dashboard & Clients Roster Reads (500-client roster)
results.push(
  await runStage("coach_dashboard_reads_c15", 15, 75, async () => {
    const res = await fetch(`${app}/coach`, { headers: { cookie: `or_session=${coach.token}` } });
    return res.status === 200;
  }),
);
results.push(
  await runStage("coach_clients_reads_c15", 15, 75, async () => {
    const res = await fetch(`${app}/coach/clients?page=2`, { headers: { cookie: `or_session=${coach.token}` } });
    return res.status === 200;
  }),
);

// 5. Spike & Recovery on Landing + Health
results.push(await runStage("landing_spike_c50", 50, 200, async () => (await fetch(`${app}/`)).status === 200));
results.push(await runStage("recovery_health_c5", 5, 50, async () => (await fetch(`${app}/api/v1/health?ready=1`)).status === 200));

console.log("LOAD_TEST_SUMMARY=" + JSON.stringify(results));
for (const r of results) {
  assert.equal(r.errors, 0, `${r.stage} had ${r.errors} errors`);
}
