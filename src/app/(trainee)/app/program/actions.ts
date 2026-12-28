"use server";
import {revalidatePath} from "next/cache";
import {z} from "zod";
import {asUser} from "@/server/trainee";
import {messageOf,toActionError,type ActionResult} from "@/lib/rpc";
import {traineeLines,type Rules} from "@/lib/booking-rules";
import type {Kind} from "@/lib/calendar";
import {formatTime,localDate,localDateTimeUtc} from "@/lib/dates";

async function change(id:string,revision:number,replacement:string|null,confirm:boolean):Promise<ActionResult<null>> {
  if(!z.uuid().safeParse(id).success||!Number.isSafeInteger(revision)||revision<0) return toActionError(null);
  try {
    await asUser(db=>db.query("select or_private.trainee_change_booking($1,$2,$3,$4)",[id,revision,replacement,confirm===true]));
  } catch(error) {
    return toActionError(error as {code?:string;message?:string});
  }
  revalidatePath("/app/program");
  revalidatePath("/app");
  revalidatePath("/app/account");
  return {ok:true,data:null};
}

export type Options={kind:Kind;/** Why it cannot be moved or cancelled, or null. */move:string|null;cancel:string|null;lines:string[];/** Hours that the server accepts on the chosen day. */times:string[];/** Why the day has none. */day:string|null};
const fullDay=new Set(["coach_time_taken","outside_availability","booking_interval"]);
/** What the server would accept now. It decides again when something is sent. */
export async function traineeOptions(id:string,day:string|null):Promise<ActionResult<Options>> {
  if(!z.uuid().safeParse(id).success||(day!==null&&!z.iso.date().safeParse(day).success)) return toActionError(null);
  try {
    const o=(await asUser(db=>db.query<{o:{kind:Kind;move:string|null;cancel:string|null;signed:boolean;balance:boolean;rules:Rules;times:string[];day:string|null}}>(
      "select or_private.trainee_booking_options($1,$2) o",[id,day]))).rows[0].o;
    // In the last 48 hours a change costs a session. Without one left there is nothing to pay with.
    const why=(reason:string|null)=>reason?messageOf(reason):o.balance?null:messageOf("session_balance_unavailable");
    return {ok:true,data:{kind:o.kind,move:why(o.move),cancel:why(o.cancel),times:o.times,day:o.day&&(fullDay.has(o.day)?"ביום הזה אין לאור שעה פנויה. בחרו יום אחר.":messageOf(o.day)),
      lines:o.kind==="self"?["זה אימון אונליין. אפשר להעביר אותו לכל יום ולכל שעה."]:traineeLines(o.rules,{asks:o.move==="approval_required",signed:o.signed,hours:false})}};
  } catch(error) {
    return toActionError(error as {code?:string;message?:string});
  }
}

/** Without a time the workout belongs to the whole day, and stands at its last minute. */
export async function traineeMove(id:string,revision:number,date:string,time:string|null,confirm=false):Promise<ActionResult<null>> {
  const invalid={ok:false as const,code:"invalid",message:"יש לבחור תאריך ושעה תקינים בשעון ישראל."};
  if(!z.iso.date().safeParse(date).success||(time!==null&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) return invalid;
  const at=localDateTimeUtc(date,time??"23:59");
  if(localDate(at)!==date||formatTime(at)!==(time??"23:59")) return invalid;
  return change(id,revision,at.toISOString(),confirm);
}

export async function traineeCancel(id:string,revision:number,confirm=false) {
  return change(id,revision,null,confirm);
}
