import type { PoolClient } from "pg";
import type { Booking } from "@/lib/booking-rules";

/** The booking rules that hold now. Only the owner may read them. */
export async function bookingNow(db: PoolClient): Promise<{ id: string | null; settings: Booking }> {
  const { rows: [r] } = await db.query<{ v: { id: string; settings: Booking } | null }>("select or_private.setting_page('booking',0)->'current' v");
  return { id: r.v?.id ?? null, settings: r.v?.settings ?? {} };
}
