import "server-only";
import { asUser } from "@/server/trainee";
import { addDaysIso, localDate } from "@/lib/dates";

/** `mode`: own is a schedule that runs here, off is one that was stopped here, general follows the one for everyone. */
export type Followup = { mode: "general" | "own" | "off"; cadence: "weekly" | "fortnightly" | "monthly"; date: string; hour: string };
type Row = { date: string; hour: string; enabled: boolean; cadence: Followup["cadence"] };

const pick = "select anchor_date::text as date,to_char(local_time,'HH24:MI') as hour,enabled,cadence from public.checkin_schedules where";

/** The schedule for everyone (rel null), or what holds for one trainee. The rows of the other plans share day and hour. */
export function readFollowup(rel: string | null): Promise<Followup> {
  return asUser(async (db) => {
    const own = rel ? (await db.query<Row>(`${pick} relationship_id=$1`, [rel])).rows[0] : undefined;
    if (own) return { mode: own.enabled ? "own" : "off", cadence: own.cadence, date: own.date, hour: own.hour };
    // PREMIUM has its own row: weekly, together with the monthly questionnaire.
    const all = (await db.query<Row>(`${pick} tier=coalesce((select tier from public.memberships where relationship_id=$1::uuid and status='active' limit 1),'basic')`, [rel])).rows[0];
    return { mode: rel ? "general" : all?.enabled ? "own" : "off", cadence: all?.cadence ?? "monthly", date: all?.date ?? addDaysIso(localDate(new Date()), 1), hour: all?.hour ?? "08:00" };
  });
}
