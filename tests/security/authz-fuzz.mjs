// Cross-account authorization fuzzer (BOLA/IDOR/BFLA) for the PostgreSQL authorization layer.
//
// Runs ONLY against a disposable loopback or_verify cluster seeded with synthetic review data
// (scripts/review-seed.mjs). Every call executes as the least-privileged runtime login (or_runtime,
// noinherit/nobypassrls) under SET LOCAL ROLE, with the same transaction-local claims the application
// binds, and is always rolled back.
//
// Method (differential):
//   1. Enumerate every function in `public` and `or_private` that `authenticated` or `anon` may EXECUTE.
//   2. Resolve uuid arguments to objects owned by a victim trainee (Noa) or her relationship.
//   3. Call it as a legitimate actor (the victim, then her coach/owner). Only calls a legitimate
//      actor can complete are "reachable"; the rest are reported as inconclusive coverage.
//   4. Repeat each reachable call as anon, an unrelated trainee without a coach, a peer trainee of the
//      same coach and a second coach without owner grant or relationship. Any attacker call that
//      completes and returns something other than null/false/[]/{} is a finding candidate.
//
// Usage (after scripts/verify cluster bootstrap + review seed):
//   OR_EPHEMERAL=1 OR_REVIEW_DB_URL=... CLOUD_SQL_DATABASE_URL=... node tests/security/authz-fuzz.mjs [--json out.json]
// Exit code 1 when an unexplained candidate remains (see ALLOWED below for reviewed, intended behaviour).
import pg from "pg";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { isolatedDatabase } from "../../scripts/verify/guard.mjs";

const adminUrl = isolatedDatabase();
const runtimeUrl = process.env.CLOUD_SQL_DATABASE_URL;
if (!runtimeUrl || !new URL(runtimeUrl).username.startsWith("or_runtime") || new URL(runtimeUrl).hostname !== "127.0.0.1") {
  throw Error("CLOUD_SQL_DATABASE_URL must be the loopback or_runtime login of the disposable cluster");
}

// Reviewed, intended behaviour: an attacker call may complete because the function is public by design,
// scoped to the caller's own rows, or returns only non-sensitive catalogue data. Each entry is justified.
const ALLOWED = new Map(Object.entries({
  "public.landing_page_v1": "public landing snapshot (published content only)",
  "public.published_content_v1": "published legal/marketing content only",
  // Caller-scoped: the result describes the caller only, never the object ids passed in.
  "public.my_capabilities_v1": "caller's own capability flags", "or_private.my_capabilities": "caller's own capability flags",
  "public.my_consents_v1": "caller's own consent decisions", "or_private.my_consents": "caller's own consent decisions",
  "or_private.set_display_name": "updates the caller's own profile only",
  "public.record_ux_event_v1": "caller-scoped measurement; refused while measurement is off", "or_private.record_ux_event": "same as public wrapper",
  "public.configure_inactivity_v1": "writes the calling coach's own setting row", "or_private.configure_inactivity": "same as public wrapper",
  "or_private.set_followup_default": "writes the calling coach's own plan-wide schedule rows; takes no object id",
  "or_private.my_reminder_settings": "the calling coach's own reminder choices; takes no argument",
  "or_private.save_reminders": "writes the calling coach's own reminder choices; takes no object id",
  "or_private.my_reminders": "the caller's own choice whether to get reminders; takes no object id",
  // A fingerprint of row numbers in the caller's own coaching relationships. t5_open_screens.sql checks that others' changes never move it.
  "or_private.other_side_mark": "fingerprint of the latest changes in the caller's own relationships; takes no argument, names nobody",
  "or_private.has_live_session": "boolean about the caller's own session", "or_private.is_coach": "boolean about the caller's own role",
  "or_private.catalog_active": "boolean: whether the business catalogue is active (no personal data)",
  "or_private.validate_landing_content": "pure validation of the supplied text",
  // Creates a new object owned by the caller when the id is unused; updates are limited to coach_id = auth.uid().
  "public.save_exercise_v1": "create-only, conflicting id rejected",
  "public.save_exercise_v2": "create-only, conflicting id rejected",
  "or_private.save_exercise_v1": "same as public wrapper", "or_private.save_exercise_v2": "same as public wrapper",
  // Business catalogue shared with every coach and with trainees of the same coach by design.
  "public.list_plans_v1": "coaches see published plan versions; full history only for the owner",
  "or_private.list_plans": "same as public wrapper",
  "or_private.plan_offers": "the packages a coach can choose from: published catalogue only, no person and no change reason",
  "or_private.contact_facts": "the calling coach's own trainees; takes no argument",
  "or_private.can_read_exercise": "trainees of the same coach may read exercises their programme mentions",
  "or_private.can_read_program_version": "trainees assigned the same programme version may read it",
  // Internal boolean helpers (not exposed through public RPC). Low-sensitivity yes/no answer for a random UUID.
  "or_private.service_entitled": "internal helper; returns only whether a relationship is entitled (MOM-SEC-008 defense in depth)",
}));

const admin = new pg.Client({ connectionString: adminUrl });
await admin.connect();
const q = async (sql, args = []) => (await admin.query(sql, args)).rows;

const user = async (email) => (await q(`select u.id, (select s.id from auth.sessions s where s.user_id=u.id and s.revoked_at is null and s.not_after>now() order by s.created_at desc limit 1) sid,
  (select ct.id from public.coach_trainees ct where ct.trainee_id=u.id and ct.active limit 1) rel from auth.users u where u.email=$1`, [email]))[0];

const victim = await user("noa@review.or.test");
const owner = await user("or@review.or.test");
const peer = await user("dana@review.or.test");
const outsider = await user("outsider@review.or.test");
if (!victim?.rel || !owner || !peer?.rel || !outsider) throw Error("review seed required (noa, dana, outsider, or)");

// A second, ungranted coach without relationships (vertical/horizontal coach boundary).
const coach2 = { id: randomUUID(), sid: randomUUID() };
await q("insert into auth.users(id,email,password_hash,email_confirmed_at) values($1,$2,'x',now())", [coach2.id, `coach2-${coach2.id.slice(0, 8)}@review.or.test`]);
await q("update public.profiles set role='coach' where id=$1", [coach2.id]);
await q("insert into auth.sessions(id,user_id,aal,not_after) values($1,$2,'aal1',now()+interval '1 hour')", [coach2.sid, coach2.id]);
// Live sessions for seeded actors (seed sessions are short-lived).
for (const a of [victim, owner, peer, outsider]) {
  a.sid = randomUUID();
  await q("insert into auth.sessions(id,user_id,aal,not_after,factor_at) values($1,$2,$3,now()+interval '1 hour',$4)",
    [a.sid, a.id, a === owner ? "aal2" : "aal1", a === owner ? new Date() : null]);
}

// Synthetic private media for the victim: a coach-shared progress photo, an unshared one, a technique video.
for (const [kind, share, angle] of [["progress_photo", true, "front"], ["progress_photo", false, "side"], ["technique_video", true, null]]) {
  await q(`insert into public.private_media(id,relationship_id,owner_id,kind,state,share_with_coach,photo_angle,photo_month,uploaded_at)
    values($1,$2,$3,$4,'ready',$5,$6,$7,now())`, [randomUUID(), victim.rel, victim.id, kind, share, angle, angle ? new Date(Date.UTC(2000 + Math.floor(Math.random() * 20), Math.floor(Math.random() * 12), 1)).toISOString().slice(0, 10) : null])
    .catch((e) => console.error("fixture private_media", kind, e.message));
}

// ---- victim object pool: rows that reference the victim or her relationship (2-level closure) ----
const uuidCols = await q(`select c.table_schema s, c.table_name t, c.column_name col from information_schema.columns c
  join information_schema.tables t on t.table_schema=c.table_schema and t.table_name=c.table_name and t.table_type='BASE TABLE'
  where c.table_schema in ('public','or_private') and c.udt_name='uuid'`);
const tables = new Map();
for (const r of uuidCols) { const k = `${r.s}.${r.t}`; if (!tables.has(k)) tables.set(k, []); tables.get(k).push(r.col); }
// Rows that reference the seed ids, then rows that reference those rows (2-level closure).
async function closure(start) {
  const found = new Map(); // key: column name or "<table>.id" -> Set of uuids
  const add = (k, v) => { if (!v) return; if (!found.has(k)) found.set(k, new Set()); found.get(k).add(v); };
  let seeds = new Set(start);
  for (let level = 0; level < 2; level++) {
    const next = new Set();
    for (const [table, cols] of tables) {
      const preds = cols.filter((c) => c !== "id").map((c) => `"${c}" = any($1::uuid[])`);
      if (!preds.length) continue;
      const rows = await q(`select ${cols.map((c) => `"${c}"`).join(",")} from ${table.split(".").map((p) => `"${p}"`).join(".")} where ${preds.join(" or ")} limit 50`, [[...seeds]]).catch(() => []);
      for (const row of rows) for (const c of cols) {
        add(c, row[c]);
        if (c === "id") { add(`${table.split(".")[1]}.id`, row.id); next.add(row.id); }
      }
    }
    seeds = new Set([...seeds, ...next]);
  }
  return found;
}
const flatten = (m) => new Set([...m.values()].flatMap((x) => [...x]));
// Victims: trainee Noa, her relationship, and the owner-coach's business objects (catalogue, plans, sessions).
const pool = await closure([victim.id, victim.rel, owner.id]);
// An attacker's own objects are legitimately accessible to it and are never used as attack targets.
const own = { outsider: flatten(await closure([outsider.id])), peer_trainee: flatten(await closure([peer.id, peer.rel])),
  coach2: new Set([coach2.id]), anon: new Set() };
for (const set of Object.values(own)) for (const id of [peer.id, peer.rel, outsider.id, coach2.id]) if (set.size) set.add(id);
const victimIds = flatten(pool);
const excluded = new Set();
const pick = (name) => {
  const stem = name.replace(/^p_/, "");
  if (["trainee_id", "user_id", "profile_id", "subject_id", "uid"].includes(stem)) return [victim.id];
  if (stem === "relationship_id") return [victim.rel];
  const base = stem.replace(/_id$/, "");
  const out = new Set(pool.get(stem) ?? []);
  for (const [k, v] of pool) {
    if (!k.endsWith(".id")) continue;
    const t = k.slice(0, -3);
    if (t === base || t === base + "s" || t === base + "es" || t.endsWith("_" + base) || t.endsWith("_" + base + "s") || t.startsWith(base + "_")) for (const x of v) out.add(x);
  }
  return [...out].filter((x) => !excluded.has(x)).slice(0, 4);
};

const defaults = (type, name) => {
  if (/^p_(day|date|on|starts_on|ends_on|month|from|to|week)/.test(name) && type === "date") return "now()::date";
  switch (type) {
    case "text": return /kind/.test(name) ? null : "'x'";
    case "integer": case "smallint": case "bigint": case "numeric": return "1";
    case "boolean": return "true";
    case "date": return "now()::date";
    case "timestamp with time zone": return "now()+interval '1 day'";
    case "jsonb": case "json": return "'{}'";
    case "text[]": return "'{}'::text[]";
    case "time without time zone": return "'10:00'";
    case "uuid[]": return null;
    default: return null;
  }
};

const fns = await q(`select n.nspname s, p.proname f, p.provolatile v, coalesce(p.proargnames,'{}') names,
  coalesce((select array_agg(format_type(t,null) order by o) from unnest(p.proargtypes::oid[]) with ordinality u(t,o)),'{}') types,
  p.pronargs n, p.pronargdefaults d, has_function_privilege('anon',p.oid,'EXECUTE') anon
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('public','or_private') and p.prokind='f' and p.prorettype<>'trigger'::regtype
    and has_function_privilege('authenticated',p.oid,'EXECUTE') order by 1,2`);

const runtime = new pg.Pool({ connectionString: runtimeUrl, max: 2 });
async function call(actor, sql) {
  const c = await runtime.connect();
  try {
    await c.query("begin");
    await c.query("set local statement_timeout='3s'");
    if (actor) {
      await c.query("set local role authenticated");
      const claims = { sub: actor.id, session_id: actor.sid, role: "authenticated", aal: actor === owner ? "aal2" : "aal1",
        amr: actor === owner ? [{ method: "totp", timestamp: Math.floor(Date.now() / 1000) }] : [] };
      await c.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role','authenticated',true),set_config('request.jwt.claims',$2,true)", [actor.id, JSON.stringify(claims)]);
    } else {
      await c.query("set local role anon");
      await c.query("select set_config('request.jwt.claim.sub','',true),set_config('request.jwt.claim.role','anon',true),set_config('request.jwt.claims','{}',true)");
    }
    const r = await c.query(`select to_json(x) as r from (select ${sql} as x) y`);
    return { ok: true, value: r.rows[0]?.r ?? null };
  } catch (e) {
    return { ok: false, code: e.code, message: String(e.message).slice(0, 80) };
  } finally {
    await c.query("rollback").catch(() => {});
    c.release();
  }
}
const meaningful = (v) => !(v === null || v === false || v === 0 || (Array.isArray(v) && v.length === 0) || (typeof v === "object" && v && !Array.isArray(v) && Object.keys(v).length === 0));
// Victim ids in the result that the caller did not itself supply as arguments.
const leaksVictim = (v, sql) => { const s = JSON.stringify(v ?? null); for (const id of victimIds) if (s.includes(id) && !sql.includes(id)) return true; return false; };

const results = [];
for (const fn of fns) {
  const name = `${fn.s}.${fn.f}`;
  const required = fn.n - fn.d;
  const variants = [];
  let unresolved = false;
  const argSets = [[]];
  for (let i = 0; i < fn.n; i++) {
    const argName = fn.names[i] ?? `$${i + 1}`, type = fn.types[i];
    let options;
    if (type === "uuid") options = pick(argName).map((v) => `'${v}'::uuid`);
    else { const d = defaults(type, argName); options = d === null ? [] : [`(${d})::${type}`]; }
    if (!options.length) { if (i >= required) break; unresolved = `${argName}:${type}`; break; }
    const expanded = [];
    for (const s of argSets) for (const o of options) expanded.push([...s, `"${argName}" => ${o}`]);
    argSets.splice(0, argSets.length, ...expanded.slice(0, 8));
  }
  if (unresolved) { results.push({ fn: name, status: "unresolved_args", arg: unresolved }); continue; }
  for (const args of argSets) variants.push(`${fn.s}."${fn.f}"(${args.join(", ")})`);
  let reachable = false, lastLegit = null;
  for (const sql of variants) {
    const legit = [await call(victim, sql), await call(owner, sql)];
    lastLegit = legit.map((r) => r.ok ? "ok" : `${r.code}:${r.message}`).join(" | ");
    if (!legit.some((r) => r.ok)) continue;
    reachable = true;
    for (const [label, actor] of [["anon", null], ["outsider", outsider], ["peer_trainee", peer], ["coach2", coach2]]) {
      if (label === "anon" && !fn.anon) continue;
      if ([...own[label]].some((id) => sql.includes(id))) continue;
      const r = await call(actor, sql);
      if (r.ok && meaningful(r.value)) {
        results.push({ fn: name, status: ALLOWED.has(name) ? "allowed" : "candidate", actor: label, sql, leaksVictimId: leaksVictim(r.value, sql),
          volatile: fn.v === "v", sample: JSON.stringify(r.value).slice(0, 160), reason: ALLOWED.get(name) });
      }
    }
  }
  if (!reachable) results.push({ fn: name, status: "inconclusive", note: "no legitimate actor completed the generated call", legit: lastLegit });
  else if (!results.some((r) => r.fn === name)) results.push({ fn: name, status: "denied_or_empty" });
}

await runtime.end();
await q("delete from auth.sessions where user_id=$1", [coach2.id]);
await admin.end();

const by = (s) => results.filter((r) => r.status === s);
const summary = { functions: fns.length, victimObjects: victimIds.size, reachable: new Set(results.filter((r) => !["inconclusive", "unresolved_args"].includes(r.status)).map((r) => r.fn)).size,
  deniedOrEmpty: by("denied_or_empty").length, inconclusive: by("inconclusive").length, unresolved: by("unresolved_args").length,
  allowed: by("allowed").length, candidates: by("candidate").length };
console.log(JSON.stringify(summary));
for (const c of by("candidate")) console.log("CANDIDATE", c.actor, c.fn, c.volatile ? "volatile" : "stable", c.leaksVictimId ? "LEAKS_VICTIM_ID" : "", c.sample);
const out = process.argv.indexOf("--json");
if (out > 0) writeFileSync(process.argv[out + 1], JSON.stringify({ summary, results }, null, 1));
process.exit(by("candidate").length ? 1 : 0);
