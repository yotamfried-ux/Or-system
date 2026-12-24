import Link from "next/link";
import {formatShortDate,formatTime} from "@/lib/dates";
import {galleryFilters,type GalleryQuery} from "@/server/gallery";

type Measurement={measured_on:string;updated_at:string;body_fat_percent:string|number|null};

export function MeasurementDate({row,counts,query,coachFor}:{
  row:Measurement;counts:Map<string,number>;query:GalleryQuery;coachFor?:string;
}) {
  const month=row.measured_on.slice(0,7);
  const angles=counts.get(month);
  const params=new URLSearchParams({against:month});
  params.set(coachFor?"tab":"part",coachFor?"tracking":"photos");
  const filters=galleryFilters(query);
  for(const k of ["measures","checks","months","legacy","videos"] as const) {
    if(filters[k]) params.set(k,String(filters[k]));
  }
  const base=coachFor?"/coach/clients/"+coachFor:"/app/progress";
  return <div className="stack-sm">
    <time className="num" dateTime={row.measured_on}>{formatShortDate(row.measured_on+"T12:00:00Z")}</time>
    <small className="meta">עודכן ב־<time dateTime={row.updated_at}>
      <bdi>{formatShortDate(row.updated_at)} {formatTime(row.updated_at)}</bdi>
    </time></small>
    {row.body_fat_percent!=null&&<small className="meta">אחוז שומן · <bdi>{Number(row.body_fat_percent)}%</bdi></small>}
    {angles&&<Link prefetch={false} href={base+"?"+params+"#photos-"+month}>
      תמונות חודש <bdi>{month.split("-").reverse().join(".")}</bdi> · <bdi>{angles}/3</bdi>
    </Link>}
  </div>;
}
