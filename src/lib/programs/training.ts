import type { Workout, SetRx } from "./model";
export type Defaults = {
  rep_min:number; rep_max:number; rest:number; accessory:number;
  sets:number; rir:number|null; weeks:number|null;
};
export const baseline:Defaults = {rep_min:10,rep_max:10,rest:90,accessory:90,sets:3,rir:null,weeks:null};
export function prescribed(d:Defaults, accessory:boolean):SetRx[] {
  return Array.from({length:d.sets},()=>({
    reps:d.rep_min, ...(d.rep_max>d.rep_min?{reps_max:d.rep_max}:{}), rest_seconds:accessory?d.accessory:d.rest, ...(d.rir===null?{}:{rir:d.rir})
  }));
}
export function recommend(weeks:number|null,days:number,scores:{load?:number;recovery?:number}|null) {
  return [
    weeks && days>=weeks*7 ? `${Math.floor(days/7)} שבועות באותה תוכנית` : "",
    (scores?.load??0)>=4 ? "עומס גבוה" : "",
    (scores?.recovery??5)<=2 ? "התאוששות איטית" : ""
  ].filter(Boolean);
}
export function reducedVolume(workouts:Workout[]):Workout[] {
  return workouts.map(w=>({...w,groups:w.groups.map(g=>({...g,exercises:g.exercises.map(e=>({
    ...e,sets:e.sets.slice(0, Math.max(g.type==="drop_set"?2:1,e.sets.length-1)).map(s=>({...s}))
  }))}))}));
}

/** Ways to divide a week. Each part is a workout's name, its kind, and the body area the picker opens on. */
export const splits = [
  {key:"full",label:"גוף מלא",count:3,parts:[["גוף מלא","full_body",""]]},
  {key:"upper_lower",label:"עליון ותחתון",count:4,parts:[["פלג גוף עליון","upper_body","חזה"],["פלג גוף תחתון","lower_body","רגליים"]]},
  {key:"push_pull",label:"דחיפה, משיכה, רגליים",count:3,parts:[["דחיפה","push","חזה"],["משיכה","pull","גב"],["רגליים","legs","רגליים"]]},
  {key:"free",label:"בלי חלוקה קבועה",count:3,parts:[["","other",""]]},
] as const;
export type Split = (typeof splits)[number]["key"];
export const parts = (split:Split,count:number) => {
  const all=splits.find(s=>s.key===split)!.parts;
  return Array.from({length:count},(_,i)=>all[i%all.length]);
};
/** Where looking for exercises starts in a workout of this kind. */
export const areaOf = (classification:string):string => splits.flatMap(s=>s.parts.map(p=>[p[1],p[2]] as const)).find(([c])=>c===classification)?.[1] ?? "";

/** What the coach set as usual, in one line. */
export const defaultsLine = (d:Defaults) => [d.sets===1?"סט אחד":`${d.sets} סטים`,
  `${d.rep_max>d.rep_min?`${d.rep_min}–${d.rep_max}`:d.rep_min} חזרות`,`${d.rest} שניות מנוחה`].join(" · ");
