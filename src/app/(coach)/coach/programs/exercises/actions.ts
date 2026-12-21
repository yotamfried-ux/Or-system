"use server";
import { asUser } from "@/server/trainee";
import { revalidatePath } from "next/cache";
import { toActionError, type ActionResult } from "@/lib/rpc";
import { z } from "zod";

const revision = z.number().int().positive().max(2147483647);
const exercise = z.object({
  id: z.uuid(), revision: revision.nullable(), name: z.string().trim().min(1).max(160),
  nameEn: z.string().trim().max(160), muscles: z.string().trim().max(500),
  category: z.string().trim().min(1).max(80), equipment: z.string().max(3060),
  instructions: z.string().trim().max(4000), keyPoints: z.string().trim().max(2000),
  commonMistakes: z.string().trim().max(2000), notes: z.string().trim().max(2000),
  video: z.string().trim().max(2048).nullable(), alternativesNA: z.boolean(),
});

export async function saveExercise(input: z.input<typeof exercise>): Promise<ActionResult<null>> {
  const parsed = exercise.safeParse(input);
  if (!parsed.success) return { ok:false, code:"invalid", message:"בדקו את אורך השדות ומלאו שם בעברית ואזור בגוף." };
  const v = parsed.data;
  if (v.video && !/^https:\/\/[^\s/?#@:]+(\/\S*)?$/.test(v.video))
    return { ok:false, code:"invalid", message:"קישור הסרטון צריך להתחיל ב־https://." };
  const equipment = v.equipment.split(",").map(x => x.trim()).filter(Boolean);
  if (equipment.length > 30 || equipment.some(x => x.length > 100))
    return { ok:false, code:"invalid", message:"אפשר להזין עד 30 פריטי ציוד ועד 100 תווים לכל פריט." };
  try {
    await asUser(client => client.query(
      "select public.edit_exercise_v1($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)",
      [v.id,v.revision,v.name,v.category,equipment,v.instructions,v.commonMistakes,
        v.nameEn,v.keyPoints,v.notes,v.muscles,v.video,v.alternativesNA]
    ));
    revalidatePath("/coach/programs/exercises");
    return { ok:true, data:null };
  } catch (err) {
    return toActionError(err as { code?: string; message?: string });
  }
}

export async function archiveExercise(id: string, archived: boolean, expected: number): Promise<ActionResult<null>> {
  if (!revision.safeParse(expected).success || typeof archived !== "boolean")
    return {ok:false, code:"invalid", message:"יש לטעון את התרגיל מחדש."};
  try {
    await asUser(client => client.query("select public.set_exercise_archived_v2($1,$2,$3)", [id, archived, expected]));
    revalidatePath("/coach/programs/exercises");
    return { ok: true, data: null };
  } catch (err) {
    return toActionError(err as { code?: string; message?: string });
  }
}
