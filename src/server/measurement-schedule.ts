import "server-only";
import {asUser} from "./trainee";
import {MEASUREMENT_PLAN,resolveMeasurementCadence,type MeasurementKind} from "@/lib/measurements";

type Slot = {kind:MeasurementKind;days:number;last:string|null;dueOn:string;due:boolean;quiet:boolean};
export async function measurementSchedule(id:string) {
  const {rows}=await asUser(db=>db.query<{schedule:Slot[]}>("select or_private.my_measurements($1) schedule",[id]));
  return rows[0].schedule.map(slot=>({
    ...slot,label:MEASUREMENT_PLAN[slot.kind].label,
    cadence:resolveMeasurementCadence({weightEveryDays:slot.days,circumferencesEveryDays:slot.days})[slot.kind].cadence,
  }));
}
