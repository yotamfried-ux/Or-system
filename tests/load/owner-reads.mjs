// Synthetic load smoke for the heaviest owner reads (local only, not CI).
// Usage: node --env-file=... tests/load/owner-reads.mjs  (requires local stack)
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8" }));
const db = status.DB_URL;
if (!/127\.0\.0\.1|localhost/.test(db)) throw new Error("local stack only");
const sql = (s) => execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", db, "-c", s], { encoding: "utf8" }).trim();
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(status.API_URL, status.SECRET_KEY, opts);
const email = `load-owner.${randomUUID()}@example.com`, password = `Synthetic-${randomUUID()}!`;
const { data: { user } } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
sql(`update public.profiles set role='coach' where id='${user.id}'; insert into or_private.owner_grants(profile_id) values ('${user.id}');
  insert into auth.users(id,email) select gen_random_uuid(), 'loadc'||g||'.${randomUUID()}@example.com' from generate_series(1,500) g;
  insert into public.coach_trainees(coach_id,trainee_id) select '${user.id}', id from auth.users where email like 'loadc%' and id not in (select trainee_id from public.coach_trainees);
  insert into public.onboarding(relationship_id,full_name) select id, 'לקוח '||row_number() over () from public.coach_trainees where coach_id='${user.id}';
  insert into public.memberships(relationship_id,tier,starts_on,ends_on,initial_months,remaining_sessions,initial_sessions)
    select id,'personal',current_date-10,current_date+80,3,8,12 from public.coach_trainees where coach_id='${user.id}';
  insert into public.payment_records(id,relationship_id,amount_minor,currency,method,received_on,recorded_by,request)
    select gen_random_uuid(), id, 50000,'ILS','cash',current_date-3,'${user.id}','{}' from public.coach_trainees where coach_id='${user.id}';`);
const client = createClient(status.API_URL, status.PUBLISHABLE_KEY ?? status.ANON_KEY, opts);
await client.auth.signInWithPassword({ email, password });

async function measure(label, fn, total = 300, concurrency = 20) {
  const times = []; let errors = 0; let i = 0;
  const worker = async () => { while (i++ < total) { const t = performance.now(); const r = await fn(); times.push(performance.now() - t); if (r.error) errors++; } };
  const start = performance.now();
  await Promise.all(Array.from({ length: concurrency }, worker));
  times.sort((a, b) => a - b);
  const p = (q) => times[Math.floor(q * (times.length - 1))].toFixed(0);
  console.log(`${label}: n=${times.length} conc=${concurrency} p50=${p(0.5)}ms p95=${p(0.95)}ms max=${p(1)}ms errors=${errors} rps=${(times.length / ((performance.now() - start) / 1000)).toFixed(0)}`);
}
const today = new Date().toISOString().slice(0, 10);
await measure("owner_customers_v1 (search+page)", () => client.rpc("owner_customers_v1", { p_filters: { query: "לקוח 1" }, p_sort: "name", p_offset: 0, p_limit: 25 }));
await measure("membership_dashboard_v1", () => client.rpc("membership_dashboard_v1", { p_expiring_days: 30, p_low_balance: 2 }));
await measure("financial_report_v1 (30 days)", () => client.rpc("financial_report_v1", { p_from: new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10), p_to: today }));
await measure("business_report_v1 (30 days)", () => client.rpc("business_report_v1", { p_from: new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10), p_to: today }), 150, 10);
