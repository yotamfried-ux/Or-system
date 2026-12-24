import {appOrigin} from "@/server/app-origin";
import { randomUUID } from "node:crypto";
import { getSession } from "@/lib/session";
import { sameOrigin } from "@/server/auth";
import { putObject, removeObject } from "@/server/gcs";
import { validUpload } from "@/server/file-validation.mjs";
import { requestDb } from "@/lib/db/server";
import { localDate, photoMonth } from "@/lib/dates";

export async function POST(req:Request) {
  if(!sameOrigin(req)) return new Response(null,{status:403});
  const s=await getSession();
  if(!s) return new Response(null,{status:401});
  const size=Number(req.headers.get("content-length"));
  if(!Number.isSafeInteger(size) || size<=0 || size>25*1024*1024) return new Response(null,{status:413});
  const form=await req.formData().catch(()=>null);
  const sent=form?.get("file"), kind=form?.get("kind");
  // Store iPhone recordings as MP4, the type every supported browser plays.
  const file=sent instanceof File && sent.type==="video/quicktime" ? new File([sent],"video.mp4",{type:"video/mp4"}) : sent;
  const video=kind==="technique_video"||kind==="professional";
  if(!form || !(file instanceof File) || !await validUpload(file,video)) return new Response(null,{status:400});
  const id=randomUUID();
  if(kind==="professional"||kind==="landing-media") {
    if(s.role!=="coach" || !s.caps.owner) return new Response(null,{status:403});
    const origin=appOrigin();
    if(video&&!origin) return new Response(null,{status:503});
    const object=(video?"":"landing/")+id+"."+file.type.split("/")[1];
    try { await putObject(kind,object,file); const url=video&&origin?new URL("/api/v1/demos/"+object,origin).href:undefined;
      return Response.json({object,url},{status:201}); }
    catch { return new Response(null,{status:503}); }
  }
  if(s.role!=="trainee" || !s.relationshipId || (kind!=="technique_video"&&kind!=="progress_photo")) return new Response(null,{status:403});
  const db=await requestDb();
  const angle=String(form.get("angle"));
  if(!video && !["front","side","back"].includes(angle)) return new Response(null,{status:400});
  // A photo taken in an earlier month can be added to that month.
  const month=form.has("month")?photoMonth(form.get("month")):localDate(new Date()).slice(0,7);
  if(!video && !month) return new Response(null,{status:400});
  const {data,error}=await db.rpc("reserve_private_media_v1",{
    p_media_id:id,p_relationship_id:s.relationshipId,p_kind:kind,p_share_with_coach:form.get("share")==="on",
    ...(!video ? {p_photo_angle:angle,p_photo_month:month+"-01"}:{}),
  });
  if(error||!data) {
    const status=error?.code==="PT429"?429:error?.code==="PT409"?409:403;
    return Response.json({error:error?.message??"media_forbidden"},{status});
  }
  const logical=video?"or-technique-videos":"or-progress-photos";
  try {
    await putObject(logical,id,file);
    const result=await db.rpc("finalize_private_media_v1",{p_media_id:id});
    if(result.error) throw Error("finalize failed");
    return Response.json({id},{status:201});
  } catch {
    // A lost response after commit is ambiguous. Never delete a ready object.
    const failed=await db.rpc("fail_private_media_upload_v1",{p_media_id:id});
    if(!failed.error) await removeObject(logical,id).catch(()=>undefined);
    return new Response(null,{status:503});
  }
}
