"use server";
import {revalidatePath} from "next/cache";
import {z} from "zod";
import {asUser} from "@/server/trainee";
import {toActionError,type ActionResult} from "@/lib/rpc";
import {formatTime,localDate,localDateTimeUtc} from "@/lib/dates";

async function change(id:string,revision:number,replacement:string|null,confirm:boolean):Promise<ActionResult<null>> {
  if(!z.uuid().safeParse(id).success||!Number.isSafeInteger(revision)||revision<0) return toActionError(null);
  try {
    await asUser(db=>db.query("select or_private.trainee_change_booking($1,$2,$3,$4)",[id,revision,replacement,confirm===true]));
  } catch(error) {
    return toActionError(error as {code?:string;message?:string});
  }
  revalidatePath("/app/calendar");
  revalidatePath("/app");
  revalidatePath("/app/account");
  return {ok:true,data:null};
}

export async function traineeMove(id:string,revision:number,date:string,time:string,confirm=false):Promise<ActionResult<null>> {
  const invalid={ok:false as const,code:"invalid",message:"יש לבחור תאריך ושעה תקינים בשעון ישראל."};
  if(!z.iso.date().safeParse(date).success||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return invalid;
  const at=localDateTimeUtc(date,time);
  if(localDate(at)!==date||formatTime(at)!==time) return invalid;
  return change(id,revision,at.toISOString(),confirm);
}

export async function traineeCancel(id:string,revision:number,confirm=false) {
  return change(id,revision,null,confirm);
}
