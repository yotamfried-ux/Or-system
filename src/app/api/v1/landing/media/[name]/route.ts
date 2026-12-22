import {sitePhoto} from "@/server/gcs";
import {getSession} from "@/lib/session";
import {positiveInteger,readReview} from "@/server/landing-review";
import {requestDb} from "@/lib/db/server";

const missing=()=>new Response(null,{status:404,headers:{"cache-control":"private, no-store"}});

export async function GET(req:Request,{params}:{params:Promise<{name:string}>}) {
  const {name}=await params;
  if(!/^[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$/.test(name)) return missing();
  const object="landing/"+name;
  const preview=new URL(req.url).searchParams.get("preview");
  if(preview!==null) {
    const session=await getSession();
    if(!session?.caps.owner||session.role!=="coach") return missing();
    const version=positiveInteger(preview);
    if(!version&&preview!=="draft") return missing();
    const review=await readReview(version).catch(()=>null);
    if(!review?.content.photos?.some(photo=>photo.object===object)) return missing();
  } else {
    const db=await requestDb();
    const {data}=await db.rpc("landing_page_v1");
    const page=data as {content?:{photos?:{object:string}[]}}|null;
    if(!page?.content?.photos?.some(photo=>photo.object===object)) return missing();
  }
  const data=await sitePhoto(object).catch(()=>null);
  if(!data) return missing();
  return new Response(data,{headers:{"content-type":data.type,"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
}
