// Advisory only. The approved agreement attached to the membership controls.
export const timelyCancellation=(start:Date,notice:Date)=>start.getTime()-notice.getTime()>48*3600000;
export function freezeLimit(months:number) {
  return months===3?7:months===6?14:null;
}
export function freezeAllowed(months:number,days:number,approved:boolean) {
  return approved && Number.isInteger(days) && days>0 && days<=(freezeLimit(months)??0);
}
const jerusalem = new Intl.DateTimeFormat("sv-SE",{
  timeZone:"Asia/Jerusalem",year:"numeric",month:"2-digit",day:"2-digit",hourCycle:"h23",hour:"2-digit",minute:"2-digit"
});
export function responseWindow(at:Date,holidays:Set<string>) {
  const [date,time]=jerusalem.format(at).split(" ");
  const dow=new Date(date+"T12:00:00Z").getUTCDay();
  if(holidays.has(date)||dow===6) return "closed";
  if(dow===5) return time<"14:00"?"friday-start-unspecified":"closed";
  return time>="10:00"&&time<"22:00"?"open":"closed";
}
// Date-only calculation. Use the approved work week and holiday calendar.
export function terminationDeadline(renewal:string,workingDays:Set<number>,holidays:Set<string>) {
  const d=new Date(renewal+"T12:00:00Z");
  if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==renewal||![0,1,2,3,4,5,6].some(n=>workingDays.has(n))) throw Error("calendar");
  let left=14;
  while(left) {
    d.setUTCDate(d.getUTCDate()-1);
    if(workingDays.has(d.getUTCDay())&&!holidays.has(d.toISOString().slice(0,10))) left--;
  }
  return d.toISOString().slice(0,10);
}
export const responseSlaHours=48;
