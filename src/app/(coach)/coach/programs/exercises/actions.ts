"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { withRequestContext } from "@/lib/cloudsql-client";
import { getSession } from "@/lib/session";
import { toActionError, type ActionResult } from "@/lib/rpc";

export async function saveExercise(input: { id?: string; name: string; nameEn: string; category: string; equipment: string; instructions: string; keyPoints: string; commonMistakes: string; notes: string }): Promise<ActionResult<{ id: string }>> {
  if (!input.name.trim() || input.name.length > 160) return { ok: false, code: "invalid", message: "חסר שם לתרגיל." };
  if (input.nameEn.length > 160) return { ok: false, code: "invalid", message: "השם באנגלית ארוך מדי (עד 160 תווים)." };
  if (input.keyPoints.length > 2000 || input.commonMistakes.length > 2000) return { ok: false, code: "invalid", message: "דגשים וטעויות נפוצות — עד 2000 תווים כל אחד." };
  const id = input.id ?? randomUUID();
  const session = await getSession();
  try {
    await withRequestContext(
      { uid: session?.userId ?? null, role: session ? "authenticated" : "anon" },
      async (client) => {
        await client.query("select * from save_exercise_v2($1,$2,$3,$4,$5,$6,$7,$8,$9)", [
          id,
          input.name.trim(),
          input.nameEn.trim(),
          input.category.trim(),
          input.equipment.split(",").map((x) => x.trim()).filter(Boolean),
          input.instructions.trim(),
          input.keyPoints.trim(),
          input.commonMistakes.trim(),
          input.notes.trim(),
        ]);
      },
    );
    revalidatePath("/coach/programs/exercises");
    return { ok: true, data: { id } };
  } catch (err) {
    return toActionError(err as { code?: string; message?: string });
  }
}

export async function archiveExercise(id: string, archived: boolean): Promise<ActionResult<null>> {
  const session = await getSession();
  try {
    await withRequestContext(
      { uid: session?.userId ?? null, role: session ? "authenticated" : "anon" },
      async (client) => {
        await client.query("select * from set_exercise_archived_v1($1,$2)", [id, archived]);
      },
    );
    revalidatePath("/coach/programs/exercises");
    return { ok: true, data: null };
  } catch (err) {
    return toActionError(err as { code?: string; message?: string });
  }
}

/** Sets the exercise's demo video: withdraws the current approved one and adds + approves the coach's own link. Empty removes it. */
export async function setExerciseVideo(exerciseId: string, url: string): Promise<ActionResult<null>> {
  const u = url.trim();
  if (u && (u.length > 2048 || !/^https:\/\/[^\s/?#@:]+(\/\S*)?$/.test(u))) return { ok: false, code: "invalid", message: "קישור הסרטון צריך להתחיל ב־https:// (למשל קישור YouTube או Vimeo)." };
  const session = await getSession();
  try {
    const updated = await withRequestContext(
      { uid: session?.userId ?? null, role: session ? "authenticated" : "anon" },
      async (client) => {
        const { rows: current } = await client.query<{
          id: string;
          url: string;
          reviewed_at: Date | string | null;
          withdrawn_at: Date | string | null;
        }>("select id, url, reviewed_at, withdrawn_at from exercise_videos where exercise_id = $1", [exerciseId]);
        const live = current.filter((v) => v.reviewed_at && !v.withdrawn_at);
        if (u && live.some((v) => v.url === u)) return false;
        for (const v of live) {
          await client.query("select * from approve_exercise_video_v1($1,$2)", [v.id, false]);
        }
        if (u) {
          const id = randomUUID();
          await client.query("select * from add_exercise_video_v1($1,$2,$3,$4,$5)", [exerciseId, id, u, "coach", ""]);
          await client.query("select * from approve_exercise_video_v1($1,$2)", [id, true]);
        }
        return true;
      },
    );
    if (updated) revalidatePath("/coach/programs/exercises");
    return { ok: true, data: null };
  } catch (err) {
    return toActionError(err as { code?: string; message?: string });
  }
}
