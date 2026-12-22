import Link from "next/link";
import {galleryFilters,galleryPage,type GalleryQuery} from "@/server/gallery";
import {formatShortDate} from "@/lib/dates";
import {GalleryCompare,type GalleryVideo} from "./gallery-compare";
import {MediaItem} from "./media";

export type {GalleryQuery};
type Asset = {id:string; uploaded_at:Date|null;shared:boolean};
const describe=(m:Asset):GalleryVideo=>({id:m.id,date:m.uploaded_at?formatShortDate(m.uploaded_at.toISOString()):"תאריך לא ידוע",shared:m.shared});

export async function Gallery({id,owner=false,query={}}:{id:string;owner?:boolean;query?:GalleryQuery}) {
  const filters=galleryFilters(query);
  const {against}=filters;
  const base=owner?"/app/progress":"/coach/clients/"+id;
  const data=await galleryPage(id,filters).catch(()=>null);
  if(!data) return <p role="alert">לא ניתן לטעון את הקבצים. נסו שוב.</p>;
  const photos=data.photos.map(m=>({...describe(m),month:m.month,angle:m.angle}));
  const params=new URLSearchParams();
  if(!owner) params.set("tab","tracking");
  for(const key of ["months","legacy","videos","checks","measures"] as const) {
    if(filters[key]) params.set(key,String(filters[key]));
  }
  function pager(k:"months"|"legacy"|"videos",label:string,more:boolean,empty:boolean) {
    const page=filters[k];
    const href=(v:number)=>{
      const p=new URLSearchParams(params);
      p.set(k,String(v));
      if(against) p.set("against",against);
      return base+"?"+p.toString()+"#gallery";
    };
    if(!page&&!more) return null;
    return <nav aria-label={label} className="row">
      {page>0 && <Link href={href(page-1)}>הקודם</Link>}
      {!empty? <span>{label} · עמוד {page+1}</span>:<Link href={href(0)}>חזרה לעמוד הראשון</Link>}
      {more && <Link href={href(page+1)}>הבא</Link>}
    </nav>;
  }
  return <div id="gallery" className="stack">
    {pager("months","חודשי צילום",data.more,!photos.length)}
    <form action={base+"#gallery"} className="row" key={against}>
      {Array.from(params,([name,value])=><input type="hidden" key={name} name={name} value={value}/>)}
      <label>חודש נוסף להשוואה <input className="input" type="month" name="against" defaultValue={against}/></label>
      <button className="btn btn--sm">עדכון השוואה</button>
    </form>
    {against&&!photos.some(m=>m.month.startsWith(against))&&<p role="status">אין תמונות מסווגות לחודש הנבחר.</p>}
    <GalleryCompare key={[against,...photos.map(x=>x.id)].join()} against={against} photos={photos} videos={data.videos.slice(0,12).map(describe)} owner={owner}/>
    {pager("videos","סרטוני טכניקה",data.videos.length>12,!data.videos.length)}
    {data.legacy.length>0&&<section aria-label="תמונות היסטוריות">
      <h3>תמונות היסטוריות ללא חודש או זווית מזוהים</h3>
      {data.legacy.slice(0,12).map(m=><div key={m.id}>
        <MediaItem id={m.id} angle="legacy" date={describe(m).date} owner={owner}/>
        {owner&&<span className="meta">{m.shared?"משותף עם אור":"פרטי"}</span>}
      </div>)}
    </section>}
    {pager("legacy","תמונות היסטוריות",data.legacy.length>12,!data.legacy.length)}
  </div>;
}
