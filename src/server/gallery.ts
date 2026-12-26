import "server-only";
import {asUser} from "./trainee";

export type GalleryQuery = Partial<Record<"measures"|"checks"|"months"|"videos"|"legacy"|"against"|"part"|"tape"|"all"|"exercise"|"month",string>>;
type Asset = {id:string; uploaded_at:Date|null; shared:boolean};
type Photo = Asset & {month:string; angle:"front"|"side"|"back"};

const page=(v?:string)=>typeof v==="string"&&/^[1-9]\d{0,6}$/.test(v)?Number(v):0;
export function galleryFilters(query:GalleryQuery) {
  const against=typeof query.against==="string"&&/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(query.against)?query.against:undefined;
  return {months:page(query.months),videos:page(query.videos),legacy:page(query.legacy),
    measures:page(query.measures),checks:page(query.checks),against};
}

export function galleryPage(id:string,filters:ReturnType<typeof galleryFilters>) {
  const {months,against,legacy,videos}=filters;
  return asUser(async db=>{
    // Keep date ordering on the ready-slot index. Include a thirteenth month
    // only as a lookahead, without loading its media unless requested.
    const sets=await db.query<Photo & {more:boolean}>(`
      with dates as materialized (
        select distinct photo_month from public.private_media
        where relationship_id=$1 and state='ready' and kind='progress_photo'
          and photo_month between date '1000-01-01' and date '9999-12-01' and extract(day from photo_month)=1
          and photo_angle in ('front','side','back')
        order by photo_month desc limit 13 offset $2
      ), selected as (
        (select photo_month from dates order by photo_month desc limit 12)
        union select $3::date where $3::date is not null
      )
      select m.id,m.photo_month::text as month,m.photo_angle angle,m.uploaded_at,m.share_with_coach shared,
        (select count(*)>12 from dates) more
      from public.private_media m join selected s on m.photo_month=s.photo_month
      where m.relationship_id=$1 and m.state='ready' and m.kind='progress_photo'
        and m.photo_angle in ('front','side','back')
      order by m.photo_month desc,m.photo_angle,m.id limit 39`,[id,months*12,against?against+"-01":null]);
    const clips=await db.query<Asset>(`select id,uploaded_at,share_with_coach shared
      from public.private_media where relationship_id=$1 and state='ready' and kind='technique_video'
      order by uploaded_at desc,id limit 13 offset $2`,[id,videos*12]);
    // IS NOT TRUE includes unknown values from historical imports.
    const unclassified=await db.query<Asset>(`select id,uploaded_at,share_with_coach shared
      from public.private_media where relationship_id=$1 and state='ready' and kind='progress_photo'
        and (photo_month between date '1000-01-01' and date '9999-12-01' and extract(day from photo_month)=1
          and photo_angle in ('front','side','back')) is not true
      order by uploaded_at desc,id limit 13 offset $2`,[id,legacy*12]);
    return {photos:sets.rows,more:sets.rows[0]?.more??false,videos:clips.rows,legacy:unclassified.rows};
  });
}

/** The owner's photos of one month, for its three slots. */
export async function monthPhotos(id:string,month:string) {
  const result=await asUser(db=>db.query<{id:string;angle:"front"|"side"|"back";shared:boolean}>(`
    select id,photo_angle angle,share_with_coach shared from public.private_media
    where relationship_id=$1 and state='ready' and kind='progress_photo' and photo_month=$2
      and photo_angle in ('front','side','back')`,[id,month+"-01"]));
  return result.rows;
}

/** The months with photos, newest first, for the progress page. */
export async function photoMonths(id:string) {
  return (await asUser(db=>db.query<{month:string;angles:number}>(`
    select photo_month::text as month,count(distinct photo_angle)::int angles from public.private_media
    where relationship_id=$1 and state='ready' and kind='progress_photo' and photo_angle in ('front','side','back')
      and photo_month between date '1000-01-01' and date '9999-12-01'
    group by photo_month order by photo_month desc`,[id]),{readOnly:true})).rows;
}

// Measurement dates are calendar dates, not timestamps. Count only RLS-visible
// ready monthly slots. Do not infer a day-level link from the upload time.
export async function measurementPhotoCounts(id:string,rows:readonly {measured_on:string}[]) {
  const months=[...new Set(rows.map(r=>r.measured_on.slice(0,7)+"-01"))];
  if(!months.length) return new Map<string,number>();
  if(months.length>60) throw Error("measurement_page_too_large");
  const result=await asUser(db=>db.query<{month:string;angles:number}>(`
    select photo_month::text as month,count(distinct photo_angle)::int angles
    from public.private_media
    where relationship_id=$1 and state='ready' and kind='progress_photo'
      and photo_month=any($2::date[]) and photo_angle in ('front','side','back')
    group by photo_month order by photo_month desc limit 60`,[id,months]));
  return new Map(result.rows.map(r=>[r.month.slice(0,7),r.angles]));
}
