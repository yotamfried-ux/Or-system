import { supabaseServer } from "@/lib/supabase/server";
import { MediaItem } from "./media";
import { formatShortDate } from "@/lib/dates";

export async function Gallery({id,owner=false}:{id:string;owner?:boolean}) {
  const db=await supabaseServer();
  const {data,error}=await db.from("private_media").select("id, photo_angle, uploaded_at, share_with_coach")
    .eq("relationship_id",id).eq("state","ready").in("kind",["progress_photo","technique_video"]).order("uploaded_at",{ascending:false});
  if(error) return <p role="alert">לא ניתן לטעון את הקבצים.</p>;
  return <div className="stack">{data?.length?data.map(m=><div key={m.id}>
    <MediaItem id={m.id} angle={m.photo_angle} date={formatShortDate(m.uploaded_at!)} owner={owner}/>
    {owner&&<span className="meta">{m.share_with_coach?"משותף עם אור":"פרטי"}</span>}
  </div>):<p>אין עדיין קבצים להצגה.</p>}</div>;
}
