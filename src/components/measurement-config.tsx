import {asUser} from "@/server/trainee";
import {MeasurementEditor,type Cadence} from "./measurement-editor";

export async function MeasurementConfig({rel=null,plan=null}:{rel?:string|null;plan?:string|null}) {
  const value=await asUser(async db=>(await db.query<{v:Cadence}>(
    "select or_private.cadence_version($1,$2) v",[plan,rel])).rows[0].v).catch(()=>null);
  return value?<MeasurementEditor value={value} plan={plan} rel={rel}/>:<p role="alert">לא ניתן לטעון את תדירות המדידות.</p>;
}
