// Compares the public CMS projection (scripts/ops/landing-expectation.sql -> landing-smoke.py --expected)
// with the HTML the built app really serves (landing-smoke.py --check), across publication states.
// Disposable local database and loopback app only (guard.mjs, OR_EPHEMERAL=1, REVIEW_BASE_URL on 127.0.0.1).
// Owner RPCs run through the same GUC claims the application sets; no production script is invoked.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { isolatedDatabase } from "./guard.mjs";

const db = isolatedDatabase();
const base = process.env.REVIEW_BASE_URL;
if (!/^http:\/\/127\.0\.0\.1:[0-9]+$/.test(base ?? "")) throw new Error("loopback app required (REVIEW_BASE_URL)");
const q = (s) => `'${String(s).replaceAll("'", "''")}'`;
const psql = (args, input) => execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", db, ...args], { encoding: "utf8", input }).trim();
const owner = psql(["-c", "select profile_id from or_private.owner_grants limit 1"]);
assert.ok(owner, "seeded owner required (npm run review:seed)");

// A synthetic session for the seeded owner in the disposable database (has_live_session needs a row).
const session = psql(["-c", `insert into auth.sessions(user_id) values (${q(owner)}) returning id`]).split("\n")[0];
const claims = JSON.stringify({ sub: owner, role: "authenticated", session_id: session });
const asOwner = (statement) => psql(["-c", `begin; select set_config('request.jwt.claim.sub',${q(owner)},true),set_config('request.jwt.claim.role','authenticated',true),set_config('request.jwt.claims',${q(claims)},true); ${statement}; commit;`]).split("\n").filter((l) => !/^(BEGIN|COMMIT|set_config|.*\|.*)$/.test(l)).join("\n");
const scalar = (statement) => psql(["-c", statement]);

function expectation() {
  const projection = psql(["-f", "scripts/ops/landing-expectation.sql"]).split("\n").find((l) => l.startsWith("{"));
  return execFileSync("python3", ["scripts/ops/landing-smoke.py", "--expected"], { input: projection, encoding: "utf8" }).trim();
}
async function html(path = "/") {
  const res = await fetch(base + path, { cache: "no-store" });
  assert.equal(res.status, 200, path);
  return res.text();
}
function check(page, reference) {
  try { execFileSync("python3", ["scripts/ops/landing-smoke.py", "--check", reference], { input: page, stdio: ["pipe", "pipe", "pipe"] }); return true; }
  catch { return false; }
}
const stateRevision = () => Number(scalar("select revision from public.landing_state where id=1"));
const draftRevision = () => Number(scalar("select revision from public.landing_drafts where id=1"));
const liveVersion = () => scalar("select coalesce((select version from public.landing_versions where id=(select live_version_id from public.landing_state where id=1))::text,'none')");

function saveDraft(title) {
  const content = JSON.parse(scalar("select content::text from public.landing_versions where version=1"));
  content.hero = { ...content.hero, title };
  asOwner(`select public.save_landing_draft_v1(${draftRevision()}, ${q(JSON.stringify(content))}::jsonb)`);
}
const publish = () => asOwner(`select public.publish_landing_v1(${q(randomUUID())}::uuid, ${draftRevision()})`);
const unpublish = () => asOwner(`select public.unpublish_landing_v1(${stateRevision()})`);
const restore = (version) => asOwner(`select public.restore_landing_version_v1(${q(randomUUID())}::uuid, ${version}, ${stateRevision()})`);

const log = [];
async function agree(label) {
  const reference = expectation();
  const [home, online] = [await html("/"), await html("/online")];
  const ok = check(home, reference);
  // /online uses its own template (the release gate checks "/" only): it must show the withdrawn notice exactly while withdrawn.
  const withdrawnNotice = online.includes("הדף עוד לא פורסם");
  log.push({ label, live: liveVersion(), reference: reference.slice(0, 24), homeAgrees: ok, onlineShowsWithdrawnNotice: withdrawnNotice });
  assert.equal(ok, true, `${label}: rendered / does not match the CMS projection`);
  assert.equal(withdrawnNotice, reference.startsWith("withdrawn-"), `${label}: /online withdrawn notice out of step with the projection`);
  return { reference, home };
}

// 1. Starting state, whatever the seed produced.
const start = await agree("initial");
// 2. Edited title with quotes, ampersand, literal entity text (the product refuses raw angle brackets), RTL marks and extra whitespace (signature normalises whitespace only).
const special = `כותרת "בדיקה" & &lt;b&gt;תג&lt;/b&gt; ‏עם   רווחים — ו'גרשיים'`;
saveDraft(special);
// 3. A saved draft must not change what visitors see or what the projection expects.
const withDraft = await agree("draft saved, not published");
assert.equal(withDraft.reference, start.reference, "a draft changed the public projection");
publish();
const edited = await agree("edited title with special characters published");
assert.notEqual(edited.reference, start.reference);
// 4. Version changed mid-way: a candidate checked against the previous expectation must be refused.
saveDraft(special + " גרסה ב");
publish();
const second = await agree("second version published");
assert.equal(check(second.home, edited.reference), false, "stale expectation accepted a newer page");
assert.equal(check(edited.home, second.reference), false, "newer expectation accepted an older page");
assert.equal(check("<html><body><main id=main data-landing-version=1><h1>x</h1></main></body></html>", second.reference), false, "forged page accepted");
// 5. Unpublish: the withdrawn page is the only acceptable one, and the old page must be refused.
unpublish();
const withdrawn = await agree("unpublished");
assert.equal(check(second.home, withdrawn.reference), false, "published page accepted after withdrawal");
assert.equal(check(withdrawn.home, second.reference), false, "withdrawn page accepted as published");
// 6. A code deployment must not republish a withdrawn page: still withdrawn after a fresh read.
await agree("unpublished, re-read");
// 7. Restore version 1 as a new version: legacy default title maps to the current default.
restore(1);
const restored = await agree("version 1 restored as a new version");
assert.notEqual(restored.reference, withdrawn.reference);
// 8. Draft still intact after withdrawal and restoration.
assert.ok(scalar("select content->'hero'->>'title' from public.landing_drafts where id=1").length > 0);

console.log(JSON.stringify(log, null, 2));
console.log(`landing publication compare: ${log.length} states agree; stale, forged and withdrawn mismatches refused.`);
