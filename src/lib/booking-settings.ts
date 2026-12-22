export const modes={personal:"אישי",group:"קבוצתי",online:"אונליין"};
export const days=["ראשון","שני","שלישי","רביעי","חמישי","שישי","שבת"];
export const fields={
  min_lead_minutes:["זמן מינימלי להזמנה בדקות",0,43200],
  min_interval_minutes:["מרווח בין מפגשים בדקות",0,10080],
  reschedule_notice_minutes:["התראה לשינוי בדקות",0,43200],
  cancel_notice_minutes:["התראה לביטול בדקות",0,43200],
  horizon_days:["טווח הזמנה בימים",1,730],
  capacity:["מספר משתתפים מרבי",1,40]
} as const;
type Availability=Record<string,[string,string][]>;
type Rules=Partial<Record<keyof typeof fields,number>>&{availability?:Availability};
export type BookingSettings={
  modes?:Record<string,Rules>;
  exception_dates?:string[];
  approval_required?:boolean;
  no_show?:{auto_restrict_after:number};
};

export function readBooking(form:FormData,base:BookingSettings):BookingSettings {
  const values:Record<string,Rules>={};
  for(const mode of Object.keys(modes)) {
    const row:Rules={};
    for(const key of Object.keys(fields) as (keyof typeof fields)[]) {
      if(key==="capacity"&&mode!=="group") continue;
      const [,min,max]=fields[key];
      const value=String(form.get(mode+"."+key)??"").trim();
      if(!value) continue;
      if(!/^\d+$/.test(value)||Number(value)<min||Number(value)>max) throw Error("invalid_rule");
      row[key]=Number(value);
    }
    const schedule=form.get(mode+".schedule");
    if(schedule!=="limited" && schedule!=="any") throw Error("schedule_required");
    if(schedule==="limited") {
      const windows:Availability={};
      for(let day=0;day<days.length;day++) {
        const input=String(form.get(mode+".day"+day)??"").trim();
        if(!input) continue;
        const ranges=input.split(",");
        if(ranges.length>6) throw Error("too_many_ranges");
        windows[day]=ranges.map(range=>{
          const match=/^([01]\d:[0-5]\d|2[0-3]:[0-5]\d)\s*-\s*([01]\d:[0-5]\d|2[0-3]:[0-5]\d|24:00)$/.exec(range.trim());
          if(!match || match[1]>=match[2]) throw Error("invalid_range");
          return [match[1],match[2]];
        });
      }
      row.availability=windows;
    }
    values[mode]=row;
  }
  const dates=String(form.get("dates")??"").split(/[,\s]+/).filter(Boolean);
  if(dates.length>366||dates.some(d=>!/^\d{4}-\d\d-\d\d$/.test(d)||
      !Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d)) throw Error("invalid_dates");
  // no_show is intentionally dormant. Carry it over without enabling an automatic penalty.
  return {...base,modes:values,exception_dates:[...new Set(dates)],approval_required:form.has("approval")};
}
