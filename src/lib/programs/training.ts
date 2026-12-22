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
export function outline(
  category:string,
  library?:{id:string;name:string;category:string}[],
  defaults:Defaults=baseline,
):Workout[] {
  if(!categories.includes(category)) return [];
  const parts=category==="Upper/Lower"?[["פלג גוף עליון","upper_body"],["פלג גוף תחתון","lower_body"]]:
    category==="Push/Pull/Legs"?[["דחיפה","push"],["משיכה","pull"],["רגליים","legs"]]:
    category==="נשים"?[["פלג גוף תחתון וליבה","lower_body"],["פלג גוף עליון","upper_body"],["גוף מלא","full_body"]]:
    category==="גברים"?[["חזה ויד אחורית","push"],["גב ויד קדמית","pull"],["רגליים וכתפיים","lower_body"]]:
    [[category,category==="Full Body"?"full_body":"other"]];
  const d = category==="כוח" ? { ...defaults, rep_min: 5, rep_max: 6, rest: 120 }
    : category==="היפרטרופיה" ? { ...defaults, rep_min: 8, rep_max: 12, rest: 90 }
    : category==="מתחילים" ? { ...defaults, sets: 2, rep_min: 10, rep_max: 12, rest: 90 }
    : defaults;
  return parts.map(([name,classification],i)=>{
    const pool = (library ?? []).filter((ex) => {
      if (classification === "lower_body" || classification === "legs") return /רגליים|ירך|ישבן|תחתון|סקוואט|דדליפט/i.test(ex.category + " " + ex.name);
      if (classification === "push") return /חזה|לחיצ|דחיפ|יד אחורית/i.test(ex.category+" "+ex.name);
      if (classification === "pull") return /גב|משיכ|חתירה|יד קדמית/i.test(ex.category+" "+ex.name);
      if (classification === "upper_body") return /חזה|גב|כתפ|יד|עליון|לחיצ|משיכ/i.test(ex.category + " " + ex.name);
      return true;
    });
    const chosen = pool.slice(0, 4);
    const groups = chosen.map((ex, gi) => ({
      uid: `outline-${i}-g-${gi}`,
      type: "regular" as const,
      exercises: [{
        uid: `outline-${i}-e-${gi}`,
        exercise_id: ex.id,
        name: ex.name,
        sets: prescribed(d, gi >= 2),
      }],
    }));
    return {
      uid:"outline-"+i,
      key:String.fromCharCode(65+i),
      name,
      classification,
      notes:"טיוטה מוצעת — יש לבדוק ולאשר תרגילים, סטים ומנוחות לפני פרסום",
      groups,
    };
  });
}
