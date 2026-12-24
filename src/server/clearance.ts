import "server-only";
import {asUser} from "@/server/trainee";

export type ClearanceContext={declaration:string;policy:number;notice:string;months:number;today:string;coach:boolean;rejected:boolean};
export type Certificate={id:string;state:"pending"|"approved"|"rejected";issued:string;valid_until:string|null;latest:string};
export function medicalStorageReady() {
  const env=process.env;
  const bucket=env.GCS_MEDICAL_BUCKET;
  return !!bucket && /^[a-z0-9-]{3,63}$/.test(bucket) &&
    ![env.GCS_PROGRESS_BUCKET,env.GCS_TECHNIQUE_BUCKET,env.GCS_SITE_BUCKET,env.GCS_PROFESSIONAL_BUCKET].includes(bucket);
}

export async function clearanceContext(relationship:string) {
  if(!medicalStorageReady()) return null;
  return asUser(async db=>(await db.query<{data:ClearanceContext|null}>(
    "select or_private.clearance_upload_context($1) data",[relationship]
  )).rows[0].data);
}

/** The latest certificate, for a coach whom the approved policy names as its reviewer. */
export const certificateForReview=(relationship:string)=>asUser(async db=>(await db.query<{data:Certificate|null}>(
  "select or_private.certificate_for_review($1) data",[relationship])).rows[0].data);
