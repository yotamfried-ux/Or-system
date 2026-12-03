// A07/B10: the scheduled job signs and sends one approved, k-suppressed aggregate
// report to the EOS reference receiver; nothing identifying leaves OR.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";

const { OR_TEST_DB_URL: db, OR_TEST_APP_URL: app, CRON_SECRET: cron, OR_TEST_EOS_ADMIN: admin, OR_TEST_EOS_WINDOW: windowStart } = process.env;
const sql = (s) => execFileSync(process.env.OR_TEST_PSQL ?? "psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", db, "-c", s],
  { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const runJobs = () => fetch(`${app}/api/internal/jobs`, { headers: { authorization: `Bearer ${cron}` } });

test("approved aggregate report reaches the EOS reference receiver exactly once", async () => {
  sql(`delete from or_private.pi_reports;
    update or_private.pi_settings set research_export_enabled=true, export_approved_at=now(), installation_code='or-fixture',
      approved_metrics=array['paid_conversion'], release_group='v1';
    insert into auth.users(id,email) select gen_random_uuid(), 'eos'||g||'.'||gen_random_uuid()||'@example.com' from generate_series(1,61) g;
    with u as (select id, row_number() over () n from auth.users where email like 'eos%' and id not in (select trainee_id from public.coach_trainees))
    , coach as (select id from auth.users where email like 'eos%' and id not in (select trainee_id from public.coach_trainees) limit 1)
    insert into public.coach_trainees(coach_id,trainee_id,created_at)
      select (select id from coach), u.id, '${windowStart}'::date + interval '3 days' from u where u.id <> (select id from coach);
    insert into public.payment_records(id,relationship_id,amount_minor,currency,method,received_on,recorded_by,request)
      select gen_random_uuid(), r.id, 10000, 'ILS', 'cash', '${windowStart}'::date + 5, r.coach_id, '{}'
      from (select * from public.coach_trainees where created_at = '${windowStart}'::date + interval '3 days' order by id limit 25) r;`);
  // The scheduled job builds the last closed month itself and sends it.
  assert.equal((await runJobs()).status, 200);
  const stored = JSON.parse(sql(`select body from or_private.pi_reports where window_start='${windowStart}'`));
  assert.deepEqual(stored.rows, [{ metric_id: "paid_conversion", eligible_distinct: 60, numerator: 25, denominator: 60 }]);
  const received = await (await fetch(admin)).json();
  assert.equal(received.length, 1);
  assert.equal(received[0].status, 201);
  assert.equal(received[0].code, "accepted");
  assert.deepEqual(Object.keys(received[0].body).sort(), ["installation_code", "release_group", "rows", "schema_version", "window_end", "window_start"]);
  assert.ok(!JSON.stringify(received[0].body).match(/[0-9a-f]{8}-[0-9a-f]{4}-|@|ILS|10000/), "no identifiers, contacts or money");
  assert.equal(sql(`select state from or_private.pi_reports where window_start='${windowStart}'`), "sent");

  assert.equal((await runJobs()).status, 200);
  assert.equal((await (await fetch(admin)).json()).length, 1, "sent report is not re-sent");

  // Revocation: export off -> job stays quiet, no outbound traffic.
  sql(`update or_private.pi_settings set research_export_enabled=false;`);
  assert.equal((await runJobs()).status, 200);
  assert.equal((await (await fetch(admin)).json()).length, 1, "no outbound request after revocation");
});
