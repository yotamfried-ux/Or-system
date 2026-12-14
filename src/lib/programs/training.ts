import type { Workout, SetRx } from "./model";
export type Defaults = {
  rep_min:number; rep_max:number; rest:number; accessory:number;
  sets:number; rir:number|null; weeks:number|null;
};
export const baseline:Defaults = {rep_min:10,rep_max:10,rest:90,accessory:90,sets:3,rir:null,weeks:null};
export const categories = ["נשים","גברים","Full Body","Upper/Lower","Push/Pull/Legs","היפרטרופיה","כוח","מתחילים","אימון ביתי","חדר כושר"];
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

// A structure only. Exercises and prescriptions require the coach's review.
export function outline(category:string):Workout[] {
  if(!categories.includes(category)) return [];
  const parts=category==="Upper/Lower"?[["פלג גוף עליון","upper_body"],["פלג גוף תחתון","lower_body"]]:
    category==="Push/Pull/Legs"?[["דחיפה","push"],["משיכה","pull"],["רגליים","legs"]]:
    category==="נשים"?[["פלג גוף תחתון וליבה","lower_body"],["פלג גוף עליון","upper_body"],["גוף מלא","full_body"]]:
    category==="גברים"?[["חזה ויד אחורית","push"],["גב ויד קדמית","pull"],["רגליים וכתפיים","lower_body"]]:
    [[category,category==="Full Body"?"full_body":"other"]];
  return parts.map(([name,classification],i)=>({
    uid:"outline-"+i,
    key:String.fromCharCode(65+i),
    name,
    classification,
    notes:"מבנה טיוטה בלבד — יש לשבץ תרגילים מאושרים ולבדוק לפני פרסום",
    groups:[],
  }));
}
