import "server-only";
import {asUser} from "@/server/trainee";

/** The schedule that applies to every trainee without a personal one. The monthly rows and PREMIUM share day and hour. */
export function followupDefault() {
  return asUser(async db=>(await db.query<{anchor_date:string;hour:string;enabled:boolean}>(
    `select anchor_date::text,to_char(local_time,'HH24:MI') as hour,enabled
     from public.checkin_schedules where tier='basic'`)).rows[0]);
}
