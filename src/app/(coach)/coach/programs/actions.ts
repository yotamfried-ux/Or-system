"use server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { asUser } from "@/server/trainee";
import { requireCoach } from "@/lib/session";
import { isUuid } from "@/lib/uuid";
import { toActionError, type ActionResult } from "@/lib/rpc";
import { classifications, fromStored, letter, MAX_SETS, MAX_WORKOUTS, toPayload, validate, type Workout } from "@/lib/programs/model";
import { lettered } from "@/lib/programs/edit";
import { parts, splits, type Split } from "@/lib/programs/training";
import { exerciseChoices, exerciseDetails, identitiesFor, identityOf, sendingImpact, sources, storedVersion, traineeProgram, type Choice, type ExerciseInfo, type SavedDraft, type Sending, type Source } from "@/server/programs";

const gone = { ok: false as const, code: "gone", message: "לא מצאנו את מה שחיפשת. רענני את העמוד." };
const wrong = { ok: false as const, code: "invalid", message: "אחד הערכים לא תקין או ארוך מדי. בדקו את מה שהוזן ונסו שוב." };
const failed = (error: unknown) => toActionError(error as { code?: string; message?: string });

// guid and not uuid: the identity of a workout from an older program is a hash, without the version digit that uuid asks for.
const typed = z.union([z.string().max(12), z.number()]);
const set = z.strictObject({ reps: typed.optional(), reps_max: typed.optional(), seconds: typed.optional(), rest_seconds: typed, rpe: typed.optional(), rir: typed.optional(), notes: z.string().max(2000).optional() });
const uid = z.string().min(1).max(64);
/** The shape of a draft. Numbers may still be missing or wrong here: a draft is saved while it is being written. */
const workouts = z.array(z.strictObject({
  uid, id: z.guid().optional(), key: z.string().max(64), name: z.string().max(160), classification: z.enum(classifications.map(([k]) => k) as [string, ...string[]]),
  days: z.array(z.int().min(0).max(6)).max(7).optional(),
  groups: z.array(z.strictObject({ uid, type: z.enum(["regular", "superset", "triset", "drop_set", "giant_set"]),
    exercises: z.array(z.strictObject({ uid, exercise_id: z.guid(), name: z.string().max(200), sets: z.array(set).min(1).max(MAX_SETS) })).min(1).max(12) })).max(50),
})).min(1).max(30);
const draft = z.strictObject({
  name: z.string().max(160), workouts, deload: z.boolean(), source: z.enum(["current", "new", "copy"]),
  source_program: z.guid().nullable(), source_version: z.int().positive().nullable(),
});
export type Draft = z.infer<typeof draft>;

const store = (relationshipId: string, expected: number, editor: string, d: Draft) => asUser(async (db) =>
  (await db.query<{ revision: number }>("select or_private.save_program_draft($1,$2,$3,$4,$5,$6,$7,$8,$9) revision",
    [relationshipId, expected, editor, d.name, JSON.stringify(d.workouts), d.deload, d.source, d.source_program, d.source_version])).rows[0].revision);

const begin = z.discriminatedUnion("from", [
  z.object({ from: z.literal("current") }),
  z.object({ from: z.literal("new"), split: z.enum(splits.map((s) => s.key) as [Split, ...Split[]]), count: z.int().min(1).max(MAX_WORKOUTS) }),
  z.object({ from: z.literal("copy"), program: z.guid(), version: z.int().positive() }),
]);
export type Begin = z.input<typeof begin>;

/** Opens a draft for one trainee: from what she has, from a way to divide the week, or from a copy of another program. */
export async function startDraft(relationshipId: string, input: Begin): Promise<ActionResult<null>> {
  await requireCoach();
  const from = begin.safeParse(input);
  if (!isUuid(relationshipId) || !from.success) return gone;
  try {
    const made = await asUser(async (db): Promise<Draft | null> => {
      const trainee = await traineeProgram(db, relationshipId);
      if (!trainee) return null;
      const now = trainee.current[0], v = from.data;
      if (v.from === "current") return !now ? null : { name: now.name, deload: false, source: "current", source_program: now.program, source_version: now.version,
        workouts: fromStored(now.workouts, randomUUID).map((w, i) => ({ ...w, id: identityOf(now.program, now.workouts[i]) })) };
      if (v.from === "copy") {
        const source = await storedVersion(db, v.program, v.version);
        const ids = source && identitiesFor(now, source.workouts.length);
        return source && ids && { name: source.name, deload: false, source: "copy", source_program: v.program, source_version: v.version,
          workouts: fromStored(source.workouts, randomUUID).map((w, i) => ({ ...w, id: ids[i] })) };
      }
      const ids = identitiesFor(now, v.count), split = splits.find((s) => s.key === v.split)!;
      return { name: v.split === "free" ? "תוכנית אישית" : split.label, deload: false, source: "new", source_program: null, source_version: null,
        workouts: parts(v.split, v.count).map(([name, classification], i) => ({ uid: randomUUID(), id: ids[i], key: letter(i), name, classification, groups: [] })) };
    });
    if (!made) return gone;
    await store(relationshipId, 0, randomUUID(), { ...made, workouts: lettered(made.workouts) });
    revalidatePath("/coach/programs", "layout");
    return { ok: true, data: null };
  } catch (error) { return failed(error); }
}

/** Saved while the coach works. The page goes on by itself, so nothing is refreshed here. */
export async function saveDraft(relationshipId: string, expected: number, editor: string, input: Draft): Promise<ActionResult<{ revision: number }>> {
  await requireCoach();
  const parsed = draft.safeParse(input);
  if (!isUuid(relationshipId) || !isUuid(editor) || !Number.isSafeInteger(expected) || expected < 0) return gone;
  if (!parsed.success) return wrong;
  try { return { ok: true, data: { revision: await store(relationshipId, expected, editor, parsed.data) } }; }
  catch (error) { return failed(error); }
}

export async function openDraft(relationshipId: string): Promise<ActionResult<SavedDraft | null>> {
  await requireCoach();
  if (!isUuid(relationshipId)) return gone;
  try { return { ok: true, data: (await asUser((db) => traineeProgram(db, relationshipId)))?.draft ?? null }; }
  catch (error) { return failed(error); }
}

export async function discardDraft(relationshipId: string, expected: number): Promise<ActionResult<null>> {
  await requireCoach();
  if (!isUuid(relationshipId)) return gone;
  try {
    await asUser((db) => db.query("select or_private.discard_program_draft($1,$2)", [relationshipId, expected]));
    revalidatePath("/coach/programs", "layout");
    return { ok: true, data: null };
  } catch (error) { return failed(error); }
}

export async function loadSending(relationshipId: string, identities: string[]): Promise<ActionResult<Sending>> {
  await requireCoach();
  if (!isUuid(relationshipId) || !Array.isArray(identities) || !identities.every(isUuid)) return gone;
  try { return { ok: true, data: await asUser((db) => sendingImpact(db, relationshipId, identities)) }; }
  catch (error) { return failed(error); }
}

/** Sends the draft as it is saved on the server. `replaces` are the assignments the coach saw and agreed to replace. */
export async function sendDraft(request: string, relationshipId: string, expected: number, name: string, reusable: boolean, replaces: string[]): Promise<ActionResult<{ assignment: string }>> {
  await requireCoach();
  if (![request, relationshipId, ...replaces].every(isUuid) || typeof name !== "string" || name.length > 160) return gone;
  if (!name.trim()) return { ok: false, code: "name", message: "חסר שם לתוכנית." };
  try {
    return await asUser(async (db): Promise<ActionResult<{ assignment: string }>> => {
      const saved = (await traineeProgram(db, relationshipId))?.draft;
      const problem = saved && validate(name, saved.workouts)[0];
      if (problem) return { ok: false, code: "incomplete", message: problem };
      // Without a draft the database still answers: a request that went through already returns its outcome.
      await db.query("select or_private.send_program_draft($1,$2,$3,$4,$5,$6,$7::uuid[])",
        [request, relationshipId, expected, name.trim(), JSON.stringify(saved ? toPayload(saved.workouts as Workout[]) : []), reusable, replaces]);
      // The builder moves on to the next screen itself. Refreshing here would show an empty start screen in between.
      return { ok: true, data: { assignment: request } };
    });
  } catch (error) { return failed(error); }
}

export async function setReusable(programId: string, reusable: boolean): Promise<ActionResult<null>> {
  await requireCoach();
  if (!isUuid(programId)) return gone;
  try {
    await asUser((db) => db.query("select or_private.set_program_reusable($1,$2)", [programId, reusable]));
    revalidatePath("/coach/programs", "layout");
    return { ok: true, data: null };
  } catch (error) { return failed(error); }
}

const search = z.object({ q: z.string().trim().max(160), page: z.int().min(1).max(100_000) });

export async function findSources(relationshipId: string, q: string, page: number): Promise<{ items: Source[]; more: boolean }> {
  await requireCoach();
  const v = search.parse({ q, page });
  return asUser((db) => sources(db, z.guid().parse(relationshipId), v.q, v.page));
}

export async function findExercises(q: string, area: string, page: number): Promise<{ items: Choice[]; more: boolean }> {
  await requireCoach();
  const v = search.parse({ q, page });
  return asUser((db) => exerciseChoices(db, v.q, z.string().max(80).parse(area), v.page));
}

/** How an exercise is done, to look at while choosing it. */
export async function showExercise(id: string): Promise<ActionResult<ExerciseInfo>> {
  await requireCoach();
  if (!isUuid(id)) return gone;
  try { const found = await asUser((db) => exerciseDetails(db, id)); return found ? { ok: true, data: found } : gone; }
  catch (error) { return failed(error); }
}
