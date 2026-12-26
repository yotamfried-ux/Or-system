"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { applyBooking, bookingChange, type Booking, type BookingChange } from "@/lib/booking-rules";
import { formatDate, localDate } from "@/lib/dates";
import { toActionError, type ActionResult } from "@/lib/rpc";
import { requireCoach } from "@/lib/session";
import { asUser } from "@/server/trainee";

type Version = { id: string; state: string; revision: number; settings: Booking; effective_from: string | null };
type Page = { current: Version | null; versions: Version[]; history: Version[] };
/** The version that holds now, and the one before it for undo. */
export type Saved = { id: string; before: string | null };
const refused = (message: string) => ({ ok: false as const, code: "invalid", message });
const stale = { ok: false as const, code: "stale", message: "הכללים השתנו בינתיים בחלון אחר. הכללים העדכניים מוצגים עכשיו, ואפשר לנסות שוב." };
const reasons: Record<BookingChange["type"], string> = { hours: "עדכון שעות העבודה", length: "עדכון אורך אימון", lengths: "עדכון אורכי האימונים", mover: "עדכון מי מזיזה אימון", lead: "עדכון זמן מראש למועד חדש", far: "עדכון טווח ההזזה", drop: "הסרת כלל קודם", close: "סגירת ימים", open: "פתיחת ימים" };

/** One press on the screen is one published version. The versions stay behind the scenes, for undo and for what each workout was booked under. */
async function publish(current: string | null, reason: string, next: (page: Page) => Booking | string): Promise<ActionResult<Saved>> {
  if (!(await requireCoach()).caps.owner) return toActionError({ message: "owner_required" });
  const id = randomUUID();
  let answer: ActionResult<Saved>;
  try {
    answer = await asUser(async (db) => {
      await db.query("select pg_advisory_xact_lock(hashtextextended('setting:booking',0))");
      const page = (await db.query<{ v: Page }>("select or_private.setting_page('booking',0) v")).rows[0].v;
      if ((page.current?.id ?? null) !== current) return stale;
      const later = page.history.find((v) => v.state === "published" && v.effective_from && new Date(v.effective_from) > new Date());
      if (later) return refused(`כבר נשמרו כללים שיתחילו ב־${formatDate(later.effective_from!)}. אפשר לשנות אותם אחרי שיתחילו.`);
      const settings = next(page);
      if (typeof settings === "string") return refused(settings);
      // A draft that was left from the previous screen is only a place to write in. It never held for anyone.
      const draft = page.versions[0], at = draft?.id ?? id;
      const { rows: [{ r }] } = await db.query<{ r: number }>("select (public.save_business_setting_draft_v1($1,'booking',$2,$3)->>'revision')::int r", [at, draft?.revision ?? null, settings]);
      await db.query("select public.publish_business_setting_v1($1,$2,now(),$3)", [at, r, reason]);
      return { ok: true as const, data: { id: at, before: current } };
    });
  } catch (error) {
    return toActionError(error as { code?: string; message?: string });
  }
  if (answer.ok || answer.code === "stale") revalidatePath("/", "layout");
  return answer;
}

export async function saveBooking(current: string | null, change: BookingChange): Promise<ActionResult<Saved>> {
  const parsed = bookingChange.safeParse(change);
  if (!parsed.success) return refused("אחד הערכים לא תקין. בדקי ונסי שוב.");
  return publish(current, reasons[parsed.data.type], (page) => applyBooking(page.current?.settings ?? {}, parsed.data, localDate(new Date())));
}

/** Undo: what held before holds again. */
export async function returnBooking(current: string, before: string | null): Promise<ActionResult<null>> {
  if (!z.uuid().safeParse(current).success || (before !== null && !z.uuid().safeParse(before).success)) return toActionError(null);
  const r = await publish(current, "חזרה לכללים הקודמים", (page) => before === null ? {} : page.history.find((v) => v.id === before && v.state === "published")?.settings ?? "הכללים הקודמים לא נמצאו.");
  return r.ok ? { ok: true, data: null } : r;
}
