import "server-only";
import {cache} from "react";
import {asUser} from "@/server/trainee";

export type CollectionPoint="onboarding"|"health"|"progress_media"|"measurement"|"checkin"|"chat";
export type CollectionNotice={
  id:string;scope:CollectionPoint;version:number;
  content:{controller:string;purpose:string;text:string};
};
export const pendingNotice=cache(async(point:CollectionPoint)=>asUser(async db=>{
  const result=await db.query<{notice:CollectionNotice|null}>(
    "select or_private.pending_collection_notice($1) notice",[point]);
  return result.rows[0].notice;
}));
