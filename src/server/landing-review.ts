import "server-only";
import type {Content, Plan} from "@/app/(public)/site";
import {asUser} from "@/server/trainee";

export type Review = {
  draft:number; state:number; live:number|null; digest:string;
  content:Content; plans:Plan[];
  items:{version:number;title:string;published_at:string;restored_from:number|null}[];
};

export function readReview(version:number|null,offset=0) {
  return asUser(async db=>(await db.query<{data:Review}>(
    "select or_private.landing_review($1,$2) data",[version,offset]
  )).rows[0].data);
}

export function positiveInteger(value:unknown) {
  return typeof value==="string" && /^[1-9]\d{0,9}$/.test(value) && Number(value)<=2147483647 ? Number(value) : null;
}
