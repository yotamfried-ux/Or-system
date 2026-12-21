import {randomUUID} from "node:crypto";
import {z} from "zod";
import {getSession} from "@/lib/session";
import {sameOrigin} from "@/server/auth";
import {asUser} from "@/server/trainee";
import {medicalStorageReady} from "@/server/clearance";
import {validClearanceImage} from "@/server/clearance-image";
import {putObject,removeObject} from "@/server/gcs";

const fields=z.object({
  declaration:z.uuid(),policy:z.coerce.number().int().positive().max(2147483647),
  notice:z.uuid(),issued:z.iso.date(),
});
const bucket="or-medical-documents";
const answer=(status:number)=>new Response(null,{status,headers:{"cache-control":"private, no-store"}});

export async function POST(request:Request) {
  if(!sameOrigin(request)) return answer(403);
  const session=await getSession();
  if(!session) return answer(401);
  if(session.role!=="trainee"||!session.relationshipId) return answer(403);
  if(!medicalStorageReady()) return answer(503);
  const size=Number(request.headers.get("content-length"));
  if(!Number.isSafeInteger(size)||size<=0||size>11*1024*1024) return answer(413);
  const form=await request.formData().catch(()=>null);
  if(!form||form.has("share")||form.getAll("file").length!==1) return answer(400);
  const input=fields.safeParse(Object.fromEntries(form));
  const file=form.get("file");
  if(!input.success||!(file instanceof File)||!await validClearanceImage(file)) return answer(400);
  const {declaration,policy,notice,issued}=input.data;
  const id=randomUUID();
  const stage=(finish:boolean)=>asUser(db=>db.query(
    "select or_private.clearance_upload($1,$2,$3,$4,$5,$6,$7)",
    [session.relationshipId,declaration,policy,notice,issued,id,finish]));
  let reserved=false;
  try {
    await stage(false);
    reserved=true;
    await putObject(bucket,id,file);
    await stage(true);
    return answer(201);
  } catch(error) {
    if(reserved) {
      // Only an acknowledged failed reservation permits object removal.
      // If the final commit was ambiguous a ready file must survive.
      const failed=await asUser(async db=>(await db.query(
        "select (public.fail_private_media_upload_v1($1)).state state",[id])).rows[0]?.state==="failed"
      ).catch(()=>false);
      if(failed) await removeObject(bucket,id).catch(()=>undefined);
    }
    const code=(error as {code?:string}).code;
    return answer(code==="PT409"?409:code==="PT429"?429:code==="22023"?400:code==="42501"?403:503);
  }
}
