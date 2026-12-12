import type { Workout, SetRx } from "./model";
export type Defaults = {
  rep_min:number; rep_max:number; rest:number; accessory:number;
  sets:number; rir:number|null; weeks:number|null;
};
export const baseline:Defaults = {rep_min:10,rep_max:10,rest:90,accessory:90,sets:3,rir:null,weeks:null};
export const categories = ["Full Body","Upper/Lower","Push/Pull/Legs","היפרטרופיה","כוח","מתחילים","אימון ביתי","חדר כושר"];
export function prescribed(d:Defaults, accessory:boolean):SetRx[] {
  return Array.from({length:d.sets},()=>({
    reps:d.rep_min, rest_seconds:accessory?d.accessory:d.rest, rir:d.rir??undefined,
    notes:d.rep_max>d.rep_min ? `טווח חזרות ${d.rep_min}–${d.rep_max}` : undefined
  }));
}
export function recommend(weeks:number|null,days:number,scores:{load?:number;recovery?:number}|null) {
  return [
    weeks && days>=weeks*7 ? `חלפו לפחות ${weeks} שבועות` : "",
    (scores?.load??0)>=4 ? "עומס גבוה" : "",
    (scores?.recovery??5)<=2 ? "התאוששות איטית" : ""
  ].filter(Boolean);
}
export function reducedVolume(workouts:Workout[]):Workout[] {
  return workouts.map(w=>({...w,groups:w.groups.map(g=>({...g,exercises:g.exercises.map(e=>({
    ...e,sets:e.sets.slice(0, Math.max(g.type==="drop_set"?2:1,e.sets.length-1)).map(s=>({...s}))
  }))}))}));
}
