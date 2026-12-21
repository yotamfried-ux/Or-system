// A07/B10: the scheduled job signs and sends one approved, k-suppressed aggregate
// report to the EOS reference receiver; nothing identifying leaves OR.
import {isolatedDatabase} from "../../scripts/verify/guard.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";

const { OR_TEST_DB_URL: db, OR_TEST_APP_URL: app, CRON_SECRET: cron, OR_TEST_EOS_ADMIN: admin, OR_TEST_EOS_WINDOW: windowStart } = process.env;
const sql = (s) => execFileSync(process.env.OR_TEST_PSQL ?? "psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", db, "-c", s],
  { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const runJobs = () => fetch(`${app}/api/internal/jobs`, { headers: { authorization: `Bearer ${cron}` } });

test("approved aggregate report reaches the EOS reference receiver exactly once", async () => {
  isolatedDatabase(db);
  assert.match(windowStart,/^\d{4}-\d{2}-01$/);
  for(const url of [admin,app,process.env.EOS_RECEIVER_URL]) {
    assert.equal(new URL(url).hostname,"127.0.0.1");
    assert.equal(new URL(url).protocol,"http:");
  }
  assert.equal(sql("select count(*) from or_private.pi_reports"),"0","use a fresh disposable database");
  sql(`begin;
    update or_private.pi_settings set research_export_enabled=true, export_approved_at=now(), installation_code='or-fixture',
      approved_metrics=array['paid_conversion'], release_group='v1';
    update or_private.processing_purposes set active=true where code='product_research';
    insert into public.content_versions(id,kind,tier,version,content,approved_at)
      values('d4600000-0000-4000-8000-000000000002','purpose_notice','product_research',99502,
        '{"text":"synthetic","controller":"test","purpose":"aggregate"}','${windowStart}'::date-1);
    create temp table cohort as select gen_random_uuid() id,g from generate_series(0,60) g;
    insert into auth.users(id,email) select id,'eos.'||id||'@example.com' from cohort;
    update public.profiles p set created_at='${windowStart}'::date+interval '2 days' from cohort c where p.id=c.id;
    update public.profiles set role='coach' where id=(select id from cohort where g=0);
    insert into public.coach_trainees(coach_id,trainee_id,created_at)
      select (select id from cohort where g=0),id,'${windowStart}'::date+interval '3 days' from cohort where g>0;
    insert into public.purpose_consents(id,profile_id,purpose,decision,notice_version_id,recorded_at)
      select gen_random_uuid(),id,'product_research','granted','d4600000-0000-4000-8000-000000000002',
        '${windowStart}'::date+interval '3 days' from cohort where g>0;
    insert into public.payment_records(id,relationship_id,amount_minor,currency,method,received_on,recorded_by,request)
      select gen_random_uuid(),r.id,10000,'ILS','cash','${windowStart}'::date+5,r.coach_id,'{}'
      from public.coach_trainees r join cohort c on c.id=r.trainee_id where c.g between 1 and 25;
    commit;`);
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
