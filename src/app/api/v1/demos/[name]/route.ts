import {appOrigins} from "@/server/app-origin";
import { requestDb } from "@/lib/db/server";
import { privateUrl } from "@/server/gcs";

// exercise_videos RLS requires visibility of the exercise and its approval.
export async function GET(_:Request,{params}:{params:Promise<{name:string}>}) {
  const {name}=await params;
  const origins=appOrigins();
  if(!origins.length||!/^[a-f0-9-]{36}\.(mp4|webm)$/.test(name)) return new Response(null,{status:404});
  const db=await requestDb();
  if(!(await db.auth.getUser()).data.user) return new Response(null,{status:401});
  const urls=origins.map(origin=>new URL("/api/v1/demos/"+name,origin).href);
  const {data}=await db.from("exercise_videos").select("id").in("url",urls).not("reviewed_at","is",null).is("withdrawn_at",null).limit(1);
  if(!data?.length) return new Response(null,{status:404});
  const link=await privateUrl("professional",name).catch(()=>null);
  return new Response(null,link?{status:307,headers:{Location:link,"Cache-Control":"private, no-store"}}:{status:503});
}
