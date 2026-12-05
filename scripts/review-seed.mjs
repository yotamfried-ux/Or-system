#!/usr/bin/env node
// Seeds the LOCAL review stack with SYNTHETIC data and role accounts for the
// frontend review candidate. Never run against a hosted project: it refuses any
// Supabase URL that is not loopback. Credentials are written to the gitignored
// .review-credentials.local.json (synthetic, local-only).
// Usage: node --env-file=.env.local scripts/review-seed.mjs   (after `supabase db reset`)
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secret = process.env.SUPABASE_SECRET_KEY;
const db = process.env.OR_REVIEW_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
// Local by default. A remote REVIEW project is allowed only with an explicit opt-in naming that project's ref,
// and both the API URL and the database URL must point at that same project (never another product's project).
const remoteRef = process.env.OR_SEED_REMOTE_REF;
const isLocal = !!url && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url) && /@(127\.0\.0\.1|localhost):/.test(db);
const isApprovedRemote = !!remoteRef && /^[a-z0-9]{20}$/.test(remoteRef) && url === `https://${remoteRef}.supabase.co` && db.includes(remoteRef);
if (!isLocal && !isApprovedRemote) throw new Error("Refusing to seed: use the local stack, or set OR_SEED_REMOTE_REF to the review project's ref with matching NEXT_PUBLIC_SUPABASE_URL and OR_REVIEW_DB_URL");
if (isApprovedRemote) console.log(`Seeding REMOTE review project ${remoteRef} with synthetic data only.`);

const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const admin = createClient(url, secret, opts);
const TZ = "Asia/Jerusalem";

const sql = (statement) => execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", db, "-c", statement], { encoding: "utf8" }).trim();
const q = (s) => `'${String(s).replaceAll("'", "''")}'`;

async function call(client, name, args, label = name) {
  const { data, error } = await client.rpc(name, args);
  if (error) throw new Error(`${label}: ${error.code} ${error.message}`);
  return data;
}

import { totp } from "./review-seed-totp.mjs";

const credentials = { note: "SYNTHETIC local review accounts. Not real people. Do not reuse anywhere.", accounts: {} };

async function account(label, email, name, coach = false) {
  // A shared demo password (from the environment, never committed) lets the review deployment offer one-click demo logins.
  const password = process.env.REVIEW_DEMO_PASSWORD || `Review-${label}-${randomUUID().slice(0, 8)}!`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw new Error(`create ${label}: ${error.message}`);
  if (coach) sql(`update public.profiles set role='coach' where id=${q(data.user.id)}`);
  const client = createClient(url, key, opts);
  const s = await client.auth.signInWithPassword({ email, password });
  if (s.error) throw new Error(`sign in ${label}: ${s.error.message}`);
  await call(client, "set_display_name_v1", { p_name: name });
  credentials.accounts[label] = { email, password, role: coach ? "coach" : "trainee", name };
  return { id: data.user.id, email, password, client, name };
}

const today = new Date(new Date().toLocaleString("en-US", { timeZone: TZ }));
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (n) => { const d = new Date(today); d.setDate(d.getDate() + n); return d; };
let soonOffset = 0;
// a time later today (or in 2h if the requested hour already passed)
const laterToday = (hh) => { const target = new Date(at(0, hh)); return (target.getTime() > Date.now() + 10 * 60000 ? target : new Date(Date.now() + 2 * 3600000)).toISOString(); };
const soon = () => new Date(Date.now() + 5 * 60000 + (soonOffset++) * 60000).toISOString();
const at = (n, hh, mm = 0) => `${iso(addDays(n))}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00+02:00`;

async function main() {
  // ---------------------------------------------------------------- accounts
  const or = await account("owner", "or@review.or.test", "אור", true);
  sql(`insert into or_private.owner_grants(profile_id) values (${q(or.id)}) on conflict do nothing`);
  const trainees = {
    noa: await account("trainee_noa", "noa@review.or.test", "נועה לוי"),
    dana: await account("trainee_dana", "dana@review.or.test", "דנה כהן"),
    shachar: await account("trainee_shachar", "shachar@review.or.test", "שחר מזרחי"),
    maya: await account("trainee_maya", "maya@review.or.test", "מאיה אברהם"),
    liat: await account("trainee_liat", "liat@review.or.test", "ליאת שרון"),
    newbie: await account("trainee_new", "new@review.or.test", "רוני בן דוד"),
  };
  const outsider = await account("outsider", "outsider@review.or.test", "חשבון לא מקושר");

  // owner TOTP factor (step-up for payments/exports)
  const enroll = await or.client.auth.mfa.enroll({ factorType: "totp", friendlyName: "review-owner" });
  if (enroll.error) throw new Error(`mfa enroll: ${enroll.error.message}`);
  const ch = await or.client.auth.mfa.challenge({ factorId: enroll.data.id });
  const ver = await or.client.auth.mfa.verify({ factorId: enroll.data.id, challengeId: ch.data.id, code: totp(enroll.data.totp.secret) });
  if (ver.error) throw new Error(`mfa verify: ${ver.error.message}`);
  credentials.accounts.owner.totp_secret = enroll.data.totp.secret;
  credentials.totp_helper = "node scripts/review-totp.mjs   (prints the current owner code)";

  // ---------------------------------------------------------------- approved SYNTHETIC content (operator action)
  const healthId = randomUUID(), termsBasic = randomUUID(), termsPremium = randomUUID(), termsPersonal = randomUUID(), termsGroup = randomUUID();
  const healthContent = JSON.stringify({
    title: "הצהרת בריאות — נוסח סינתטי לבדיקה (לא מאושר משפטית)",
    questions: [
      { id: "heart", text: "האם רופא אמר לך שיש לך בעיה בלב או שעליך לבצע פעילות גופנית רק בפיקוח?" },
      { id: "chest_pain", text: "האם את/ה חש/ה כאב בחזה בזמן מנוחה או במאמץ?" },
      { id: "dizziness", text: "האם איבדת שיווי משקל או הכרה בשנה האחרונה?" },
      { id: "bones", text: "האם יש לך בעיה בעצמות או במפרקים שעלולה להחמיר בפעילות?" },
      { id: "medication", text: "האם את/ה נוטל/ת תרופות קבועות שעלולות להשפיע על מאמץ?" },
      { id: "pregnancy", text: "האם את בהיריון או ילדת בשלושת החודשים האחרונים?" },
    ],
  });
  const terms = (tier) => JSON.stringify({ title: `תקנון מסלול ${tier} — נוסח סינתטי לבדיקה (לא מאושר)`, text: "[נוסח התקנון המאושר של אור יופיע כאן. זהו טקסט בדיקה בלבד.]", disclaimer: "הליווי אינו תחליף לייעוץ רפואי, פיזיותרפי או תזונתי מקצועי." });
  sql(`insert into public.content_versions(id,kind,tier,version,content,approved_at) values
    (${q(healthId)},'health',null,1,${q(healthContent)}::jsonb,now()),
    (${q(termsBasic)},'terms','basic',1,${q(terms("Basic"))}::jsonb,now()),
    (${q(termsPremium)},'terms','premium',1,${q(terms("Premium"))}::jsonb,now()),
    (${q(termsPersonal)},'terms','personal',1,${q(terms("אישי"))}::jsonb,now()),
    (${q(termsGroup)},'terms','group',1,${q(terms("קבוצתי"))}::jsonb,now())`);

  // ---------------------------------------------------------------- plan catalog (B05)
  const plans = [
    ["basic-3m", "basic", "ליווי Basic · 3 חודשים", 3, null, false, "[זמן מענה — ימתין לאישור אור]", 59000],
    ["premium-6m", "premium", "ליווי Premium · 6 חודשים", 6, null, true, "[זמן מענה — ימתין לאישור אור]", 149000],
    ["personal-10", "personal", "אימונים אישיים · 10 מפגשים", 3, 10, false, null, 250000],
  ];
  const planVersion = {};
  for (const [code, tier, title, months, sessions, freeze, cadence, price] of plans) {
    const planId = randomUUID(), versionId = randomUUID();
    await call(or.client, "create_plan_v1", { p_plan_id: planId, p_code: code, p_tier: tier, p_title: title });
    const draft = { price_minor: price, currency: "ILS", contract_months: months, renewal: tier === "personal" ? "none" : "monthly",
      freeze_allowed: freeze, effective_from: iso(addDays(-120)), ...(sessions ? { session_count: sessions } : {}), ...(cadence ? { response_cadence: cadence } : {}) };
    const saved = await call(or.client, "save_plan_draft_v1", { p_version_id: versionId, p_plan_id: planId, p_expected_revision: null, p_draft: draft });
    sql(`update public.plan_versions set effective_from = ${q(iso(addDays(-120)))} where id=${q(versionId)}`);
    await call(or.client, "publish_plan_version_v1", { p_version_id: versionId, p_expected_revision: saved.revision ?? 0, p_reason: "מחיר בדיקה סינתטי — לא מחיר אמיתי" }).catch(async (e) => {
      // publication may be future-dated relative to draft; fall back to operator publication for the synthetic catalog
      sql(`update public.plan_versions set state='published', published_at=now(), published_by=${q(or.id)}, change_reason='מחיר בדיקה סינתטי' where id=${q(versionId)}`);
      console.warn(`plan ${code}: RPC publish fell back to operator SQL (${e.message})`);
    });
    planVersion[code] = versionId;
  }

  // ---------------------------------------------------------------- relationships via invitations
  const rel = {};
  for (const [k, t] of Object.entries(trainees)) {
    const inv = await call(or.client, "create_invitation_v1", { p_email: t.email });
    rel[k] = await call(t.client, "accept_invitation_v1", { p_token: inv.token });
  }
  await call(or.client, "create_invitation_v1", { p_email: "yael.invited@review.or.test" }); // pending invite

  // onboarding + health + terms for established trainees (newbie stays un-onboarded for the onboarding flow)
  const tierOf = { noa: "premium", dana: "basic", shachar: "personal", maya: "premium", liat: "basic" };
  const termsOf = { basic: termsBasic, premium: termsPremium, personal: termsPersonal, group: termsGroup };
  for (const k of Object.keys(tierOf)) {
    const t = trainees[k];
    await call(t.client, "save_onboarding_v1", { p_relationship_id: rel[k], p_expected_revision: 0, p_complete: false, p_patch: {
      full_name: t.name, age_years: 29 + Object.keys(tierOf).indexOf(k) * 3, email: t.email, phone: "+972500000000", preferred_address: "את", city: "תל אביב",
      tier: tierOf[k], motivation: "רוצה לחזור לשגרת אימונים קבועה", daily_routine: "עבודה במשרד, אימון בערב", previous_experience: "חדר כושר לסירוגין",
      training_levels: ["returning"], workouts_per_week: 3, workout_minutes: 45, training_location: "hybrid", equipment: ["משקולות יד", "גומיות"],
      goals: ["strength", "health"], exercise_preferences: "אוהבת סקוואט, פחות ריצה" } });
    const answers = Object.fromEntries(JSON.parse(healthContent).questions.map((x) => [x.id, false]));
    await call(t.client, "submit_health_v1", { p_relationship_id: rel[k], p_content_version_id: healthId, p_signed_name: t.name, p_answers: answers, p_request_id: randomUUID() });
    await call(t.client, "accept_terms_v1", { p_relationship_id: rel[k], p_content_version_id: termsOf[tierOf[k]], p_signed_name: t.name });
    await call(t.client, "save_onboarding_v1", { p_relationship_id: rel[k], p_expected_revision: 1, p_complete: true, p_patch: {} });
  }
  // memberships from the catalog with price snapshot
  const startPlan = { noa: "premium-6m", dana: "basic-3m", shachar: "personal-10", maya: "premium-6m", liat: "basic-3m" };
  const startOffset = { noa: -40, dana: -80, shachar: -85, maya: -20, liat: -10 };
  const membership = {};
  for (const k of Object.keys(startPlan)) {
    membership[k] = randomUUID();
    await call(or.client, "start_membership_from_plan_v1", { p_relationship_id: rel[k], p_membership_id: membership[k], p_plan_version_id: planVersion[startPlan[k]], p_starts_on: iso(addDays(startOffset[k])) });
  }
  // maya: health declaration expired (synthetic: declaration signed >2 years ago)
  sql(`set session_replication_role = replica; update public.health_declarations set signed_at = now() - interval '2 years 10 days', expires_on = current_date - 10 where relationship_id=${q(rel.maya)}; set session_replication_role = origin;`);

  // ---------------------------------------------------------------- exercise library, alternatives, videos
  const ex = {};
  // Synthetic example cues for the review only ("לדוגמה"); Or replaces them with her own wording.
  const cue = (how, keys, mistakes) => ({ p_instructions: `לדוגמה: ${how}`, p_key_points: keys, p_common_mistakes: mistakes });
  const exercises = [
    ["squat", "סקוואט עם מוט", "Back squat", "רגליים", ["מוט", "צלחות"], cue("מוט על הגב העליון, כפות רגליים ברוחב כתפיים, ירידה עד ירך מקבילה לרצפה ועלייה דרך כל כף הרגל.", "חזה פתוח · ברכיים בכיוון האצבעות · נשימה ונעילת בטן לפני הירידה", "עקבים מתרוממים · ברכיים קורסות פנימה · גב מתעגל בתחתית")],
    ["goblet", "סקוואט גביע", "Goblet squat", "רגליים", ["משקולת"], cue("משקולת צמודה לחזה, ירידה איטית בין הברכיים ועלייה בעמידה זקופה.", "מרפקים בין הברכיים · גב זקוף · משקל על כל כף הרגל", "משקולת מתרחקת מהגוף · ירידה חלקית בלבד")],
    ["rdl", "דדליפט רומני", "Romanian deadlift", "גב תחתון וירך אחורית", ["מוט"], cue("ברכיים כפופות מעט, דחיפת אגן לאחור עם מוט צמוד לרגליים עד מתיחה בירך האחורית.", "גב ניטרלי · מוט צמוד לגוף · תנועה מהאגן", "עיגול הגב · כיפוף ברכיים כמו בסקוואט · מוט רחוק מהגוף")],
    ["row", "חתירה במשקולת", "One-arm dumbbell row", "גב", ["משקולת"], cue("יד וברך על ספסל, משיכת המשקולת לכיוון הירך והורדה מבוקרת.", "שכמה נמשכת לאחור · גב ישר · מרפק קרוב לגוף", "סיבוב הגו · משיכה בכתף במקום בגב")],
    ["cable_ext", "פשיטת ירך בכבל", "Cable kickback", "ישבן", ["כבל"], cue("רצועה בקרסול, פשיטת הרגל לאחור עד כיווץ הישבן וחזרה איטית.", "אגן יציב · כיווץ בקצה התנועה", "קשת בגב התחתון · תנופה במקום שליטה")],
    ["legpress", "לחיצת רגליים", "Leg press", "רגליים", ["מכונה"], cue("כפות רגליים באמצע המשטח, הורדה עד 90 מעלות בברך ודחיפה בלי לנעול.", "גב צמוד למושב · ברכיים בכיוון האצבעות", "נעילת ברכיים · אגן מתרומם מהמושב")],
    ["lunge", "מכרעים בהליכה", "Walking lunge", "רגליים", ["משקולות יד"], cue("צעד ארוך קדימה, ירידה עד שהברך האחורית קרובה לרצפה, ומעבר לצעד הבא.", "גו זקוף · ברך קדמית מעל הקרסול", "צעד קצר מדי · ברך קורסת פנימה")],
    ["bench_incline", "לחיצת חזה בשיפוע", "Incline dumbbell press", "חזה", ["משקולות יד", "ספסל"], cue("ספסל בשיפוע 30°, הורדת המשקולות לצדי החזה ודחיפה מעלה.", "שכמות צמודות לספסל · אמות אנכיות", "מרפקים פתוחים ל־90° · קשת גדולה בגב")],
    ["pulldown", "פולי עליון", "Lat pulldown", "גב", ["כבל"], cue("אחיזה רחבה, משיכת המוט לחזה העליון וחזרה מבוקרת למעלה.", "חזה מורם · משיכה מהמרפקים", "משיכה מאחורי הראש · נדנוד הגוף")],
    ["glute_bridge", "גשר עכוז", "Barbell glute bridge", "ישבן", ["מוט"], cue("שכיבה על הגב, מוט על האגן, הרמת האגן עד קו ישר מהכתפיים לברכיים.", "סנטר מכונס · כיווץ ישבן בקצה", "קשת בגב התחתון · דחיפה מהאצבעות")],
    ["side_plank", "פלאנק צידי", "Side plank", "ליבה", [], cue("שכיבה על הצד, מרפק מתחת לכתף, הרמת האגן לקו ישר והחזקה.", "גוף בקו אחד · נשימה סדירה", "אגן צונח · כתף רחוקה מהמרפק")],
    ["ohp", "לחיצת כתפיים בעמידה", "Standing dumbbell press", "כתפיים", ["משקולות יד"], cue("עמידה יציבה, דחיפת המשקולות מעל הראש וחזרה לגובה הכתפיים.", "בטן אסופה · צלעות סגורות", "קשת בגב · דחיפה קדימה במקום מעלה")],
  ];
  for (const [k, name, nameEn, cat, eq, c] of exercises) {
    ex[k] = randomUUID();
    await call(or.client, "save_exercise_v2", { p_id: ex[k], p_name: name, p_name_en: nameEn, p_category: cat, p_equipment: eq, ...c, p_notes: "" });
  }
  await call(or.client, "set_exercise_alternative_v1", { p_exercise_id: ex.squat, p_alternative_id: ex.goblet, p_enabled: true });
  await call(or.client, "set_exercise_alternative_v1", { p_exercise_id: ex.row, p_alternative_id: ex.pulldown, p_enabled: true });
  const vid = randomUUID();
  await call(or.client, "add_exercise_video_v1", { p_id: vid, p_exercise_id: ex.squat, p_url: "https://www.youtube-nocookie.com/embed/review-placeholder", p_origin: "coach", p_persona: "or" }).catch((e) => console.warn("video:", e.message));
  await call(or.client, "approve_exercise_video_v1", { p_id: vid, p_approved: true }).catch((e) => console.warn("video approve:", e.message));

  // ---------------------------------------------------------------- program (versioned) + assignments
  const programId = randomUUID();
  const set = (reps, rest, extra = {}) => ({ reps, rest_seconds: rest, ...extra });
  const workouts = [
    { key: "A", name: "אימון A · רגליים וגב", classification: "full_body", groups: [
      { type: "regular", exercises: [{ exercise_id: ex.squat, sets: [set(8, 120, { rpe: 7 }), set(8, 120, { rpe: 7 }), set(8, 120, { rpe: 8 }), set(8, 120, { rpe: 8 })] }] },
      { type: "superset", exercises: [{ exercise_id: ex.row, sets: [set(10, 0), set(10, 0), set(10, 0)] }, { exercise_id: ex.cable_ext, sets: [set(12, 90), set(12, 90), set(12, 90)] }] },
      { type: "drop_set", exercises: [{ exercise_id: ex.legpress, sets: [set(12, 0, { notes: "הורדה של 20% בכל סבב" }), set(10, 0), set(8, 90)] }] },
    ] },
    { key: "B", name: "אימון B · פלג גוף עליון", classification: "upper_body", groups: [
      { type: "regular", exercises: [{ exercise_id: ex.bench_incline, sets: [set(10, 90), set(10, 90), set(8, 90)] }] },
      { type: "giant_set", exercises: [{ exercise_id: ex.ohp, sets: [set(10, 0), set(10, 0)] }, { exercise_id: ex.pulldown, sets: [set(12, 0), set(12, 0)] }, { exercise_id: ex.side_plank, sets: [set(30, 0, { notes: "30 שניות לכל צד" }), set(30, 0)] }, { exercise_id: ex.lunge, sets: [set(10, 90), set(10, 90)] }] },
    ] },
  ];
  await call(or.client, "publish_program_v1", { p_id: programId, p_name: "כוח · גוף מלא", p_expected_version: 0, p_workouts: workouts });
  const assign = {};
  for (const k of ["noa", "dana", "maya", "liat", "shachar"]) {
    assign[k] = randomUUID();
    await call(or.client, "assign_program_v1", { p_id: assign[k], p_program_id: programId, p_program_version: 1, p_relationship_id: rel[k] });
  }
  await call(or.client, "set_trainee_bonus_v1", { p_relationship_id: rel.noa, p_exercise_id: ex.glute_bridge, p_prescription: [{ reps: 12, rest_seconds: 60 }, { reps: 12, rest_seconds: 60 }] }).catch((e) => console.warn("bonus:", e.message));

  // ---------------------------------------------------------------- history: completed sessions for prior values
  // Synthetic per-exercise loads by set ordinal (kg; null = bodyweight). The drop set drops ~20% per round.
  const loads = { squat: [50, 52.5, 55, 55], row: [12, 12, 12], cable_ext: [15, 15, 15], legpress: [80, 64, 51], bench_incline: [12, 12, 14], ohp: [8, 8], pulldown: [35, 35], side_plank: [null, null], lunge: [8, 8] };
  const loadFor = Object.fromEntries(Object.entries(loads).map(([k, v]) => [ex[k], v]));
  const round = (x) => Math.round(x * 2) / 2;
  async function completeWorkout(k, dayOffset, key, scale, outcome = "completed", fraction = 1) {
    const cw = randomUUID();
    await call(or.client, "schedule_workout_v1", { p_id: cw, p_assignment_id: assign[k], p_workout_key: key, p_scheduled_at: soon(), p_time_zone: TZ });
    const session = await call(trainees[k].client, "open_workout_v1", { p_calendar_workout_id: cw });
    const sid = session.session_id ?? session.id;
    const { data: sets, error } = await trainees[k].client.from("workout_sets").select("item_id, ordinal, prescribed_reps").eq("session_id", sid).order("item_id").order("ordinal");
    if (error) throw new Error(`sets: ${error.message}`);
    const { data: items } = await trainees[k].client.from("workout_items").select("id, exercise_id").eq("session_id", sid);
    const exOf = Object.fromEntries((items ?? []).map((i) => [i.id, i.exercise_id]));
    let rev = session.revision ?? 0;
    const limit = Math.round(sets.length * fraction);
    for (const s of sets.slice(0, limit)) {
      const r = await call(trainees[k].client, "sync_workout_v1", { p_session_id: sid, p_operation_id: randomUUID(), p_base_revision: rev,
        p_command: { type: "set", item_id: s.item_id, ordinal: s.ordinal, completed: true, reps: s.prescribed_reps, ...(() => { const base = loadFor[exOf[s.item_id]]?.[s.ordinal - 1]; return base == null ? {} : { weight_kg: round(base * scale) }; })() } });
      rev = r.revision;
    }
    await call(trainees[k].client, "sync_workout_v1", { p_session_id: sid, p_operation_id: randomUUID(), p_base_revision: rev, p_command: { type: "finish", outcome } });
    // Synthetic history: the API only schedules future workouts, so the operator backdates the finished record.
    const when = at(dayOffset, 18);
    sql(`set session_replication_role = replica; update public.calendar_workouts set scheduled_at=${q(when)} where id=${q(cw)}; update public.workout_sessions set started_at=${q(when)}::timestamptz, finished_at=${q(when)}::timestamptz + interval '55 minutes' where id=${q(sid)}; set session_replication_role = origin;`);
    return cw;
  }
  const noaPast = await completeWorkout("noa", -7, "A", 0.95);
  await completeWorkout("noa", -5, "B", 1);
  await completeWorkout("noa", -2, "A", 1);
  await completeWorkout("dana", -6, "A", 0.6, "partial", 0.5);
  await completeWorkout("liat", -1, "A", 0.8);

  // upcoming and today
  const noaToday = randomUUID();
  await call(or.client, "schedule_workout_v1", { p_id: noaToday, p_assignment_id: assign.noa, p_workout_key: "A", p_scheduled_at: laterToday(18), p_time_zone: TZ });
  await call(or.client, "schedule_workout_v1", { p_id: randomUUID(), p_assignment_id: assign.noa, p_workout_key: "B", p_scheduled_at: at(2, 18), p_time_zone: TZ });
  await call(or.client, "schedule_workout_v1", { p_id: randomUUID(), p_assignment_id: assign.dana, p_workout_key: "B", p_scheduled_at: at(1, 7, 30), p_time_zone: TZ });
  const liatToday = randomUUID(), shacharToday = randomUUID();
  await call(or.client, "schedule_workout_v1", { p_id: liatToday, p_assignment_id: assign.liat, p_workout_key: "B", p_scheduled_at: laterToday(19), p_time_zone: TZ });
  await call(or.client, "schedule_workout_v1", { p_id: shacharToday, p_assignment_id: assign.shachar, p_workout_key: "A", p_scheduled_at: laterToday(20), p_time_zone: TZ });
  // Synthetic: the API only schedules in the future, so seeding late in the day would put all of "today" at the same
  // fallback time. Pin today's sessions to realistic local times (DST-correct, computed in Asia/Jerusalem).
  for (const [id, hh] of [[noaToday, "18:00"], [liatToday, "19:00"], [shacharToday, "20:00"]]) {
    sql(`set session_replication_role = replica; update public.calendar_workouts set scheduled_at = (((now() at time zone '${TZ}')::date + time '${hh}') at time zone '${TZ}') where id=${q(id)}; set session_replication_role = origin;`);
  }
  const group = randomUUID();
  await call(or.client, "create_group_session_v1", { p_id: group, p_label: "קבוצת בוקר · כוח", p_scheduled_at: at(1, 9), p_time_zone: TZ });
  await call(or.client, "enroll_group_session_v1", { p_group_session_id: group, p_assignment_id: assign.liat, p_workout_key: "A", p_request_id: randomUUID() }).catch((e) => console.warn("group enroll:", e.message));

  // ---------------------------------------------------------------- engagement: pain report, check-ins, chat, metrics
  await call(trainees.noa.client, "report_pain_v1", { p_relationship_id: rel.noa, p_calendar_workout_id: noaPast, p_notes: "כאב חד בברך שמאל בירידה בסקוואט", p_operation_id: randomUUID() });
  for (const k of ["noa", "dana", "liat"]) {
    await call(or.client, "configure_checkin_v1", { p_relationship_id: rel[k], p_tier: null, p_cadence: "weekly", p_anchor_date: iso(addDays(-1)), p_local_time: "08:00", p_timezone: TZ, p_enabled: true, p_overdue_after_hours: 48 }).catch((e) => console.warn("checkin config:", e.message));
  }
  // Synthetic: schedules created "now" only produce future slots; backdate their effective time once.
  sql(`update public.checkin_schedules set effective_at = now() - interval '8 days'`);
  sql(`select or_private.run_engagement_jobs(now())`);
  const { data: danaCheckins } = await trainees.dana.client.from("checkins").select("id,status").order("scheduled_at", { ascending: false }).limit(1);
  if (danaCheckins?.[0]) {
    await call(trainees.dana.client, "submit_checkin_v1", { p_checkin_id: danaCheckins[0].id, p_answers: { weight_kg: 64.2, average_steps: 6200, energy: 2, sleep: 2, load: 3, recovery: 3, hunger: 3, fullness: 3, habits: 3, pain: false, worked: "הצלחתי להגיע לשני אימונים", challenge: "שינה קצרה בגלל עבודה" } }).catch((e) => console.warn("checkin submit:", e.message));
  }
  await call(trainees.noa.client, "send_chat_message_v1", { p_relationship_id: rel.noa, p_client_message_id: randomUUID(), p_body: "היי אור, הברך כאבה קצת בסט האחרון של הסקוואט" });
  await call(or.client, "send_chat_message_v1", { p_relationship_id: rel.noa, p_client_message_id: randomUUID(), p_body: "תודה שעדכנת. בואי נחליף היום לסקוואט גביע ונבדוק טווח תנועה.", p_mentions: [{ kind: "exercise", id: ex.goblet }] }).catch(async () =>
    call(or.client, "send_chat_message_v1", { p_relationship_id: rel.noa, p_client_message_id: randomUUID(), p_body: "תודה שעדכנת. בואי נחליף היום לסקוואט גביע ונבדוק טווח תנועה." }));
  for (const [d, w] of [[-28, 63.4], [-21, 63.1], [-14, 62.8], [-7, 62.9], [0, 62.5]]) {
    await call(trainees.noa.client, "record_progress_metrics_v1", { p_relationship_id: rel.noa, p_measured_on: iso(addDays(d)), p_weight_kg: w, p_steps: 8000, p_circumferences_cm: { waist: 71 + (d / 28) } }).catch((e) => console.warn("metrics:", e.message));
  }

  // ---------------------------------------------------------------- landing page draft + publication (LP)
  const landing = {
    hero: { eyebrow: "אור · אימוני כוח וליווי אישי", title: "אימונים שמתאימים לחיים שלך", subtitle: "תוכנית אישית, ליווי אונליין ואימונים בסטודיו. [נוסח סינתטי לבדיקה — הטקסט הסופי ימתין לאישור אור]", cta_label: "לשיחת היכרות" },
    about: { title: "נעים להכיר, אני אור", body: "[טקסט אודות שאור תכתוב ותאשר: מי היא, הדרך המקצועית שלה ואיך היא עובדת. לא יוצגו הסמכות עד שיאושרו.]", approach: "[הגישה המקצועית של אור — לאישור]" },
    services: [
      { kind: "online", title: "ליווי אונליין", body: "תוכנית אימונים אישית באפליקציה, שאלון מעקב קבוע ותקשורת ישירה." },
      { kind: "personal", title: "אימון אישי", body: "אימון בסטודיו, אחת על אחת, עם תשומת לב לטכניקה ולהתקדמות." },
      { kind: "group", title: "אימונים קבוצתיים", body: "קבוצות קטנות לכוח וכושר, בזמנים קבועים." },
    ],
    plans: [{ code: "basic-3m", show_price: false }, { code: "premium-6m", show_price: false }],
    contact: { area: "[אזור הפעילות — ימתין לאישור אור]" }, // no social handle until Or provides her own
    seo: { title: "אור · אימונים וליווי אישי", description: "אימוני כוח, ליווי אונליין ואימונים קבוצתיים. השאירי פרטים לשיחת היכרות." },
    sections: ["about", "services", "plans", "contact"],
  };
  const lp = await call(or.client, "save_landing_draft_v1", { p_expected_revision: 0, p_content: landing });
  await call(or.client, "publish_landing_v1", { p_request_id: randomUUID(), p_expected_revision: lp.revision });
  const service = createClient(url, secret, opts);
  await call(service, "submit_lead_v1", { p_lead_id: randomUUID(), p_name: "מיכל (פנייה לדוגמה)", p_contact_kind: "phone", p_contact: "050-0000000", p_plan_code: "premium-6m", p_message: "מתעניינת בליווי אונליין", p_notice_version: 1, p_source_hash: "0".repeat(64) });

  credentials.relationships = rel;
  credentials.outsider = outsider.email;
  writeFileSync(".review-credentials.local.json", JSON.stringify(credentials, null, 2) + "\n", { mode: 0o600 });
  console.log(`Seeded synthetic review data. Accounts: ${Object.keys(credentials.accounts).join(", ")}. Credentials in .review-credentials.local.json (gitignored).`);
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
