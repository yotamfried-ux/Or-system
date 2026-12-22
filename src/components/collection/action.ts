"use server";
import {requireTrainee} from "@/lib/session";
import {requestDb} from "@/lib/db/server";
import type {CollectionPoint} from "@/server/collection";

export async function acknowledge(point:CollectionPoint,id:string) {
  await requireTrainee();
  const db=await requestDb();
  const {error}=await db.rpc("acknowledge_notice_v1",{p_collection_point:point,p_content_version_id:id});
  return error?.message==="stale_or_unknown_notice"?"stale":error?"error":"recorded";
}
