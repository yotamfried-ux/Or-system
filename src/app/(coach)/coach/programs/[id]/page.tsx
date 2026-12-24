import { isUuid } from "@/lib/uuid";
import {asUser} from "@/server/trainee";
import { outline } from "@/lib/programs/training";
import { defaults, recommendations } from "@/server/training";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { must } from "@/lib/db/must";
import { options } from "./options";
import { fromStored, type GroupType, type SetRx } from "@/lib/programs/model";
import { Builder } from "./builder";
import { ManageProgram } from "./manage";
import { VersionView } from "./version-view";
import "./builder.css";

export const metadata = { title: "בניית תוכנית" };

export default async function ProgramBuilderPage({ params,searchParams }: { params: Promise<{ id: string }>;searchParams:Promise<{kind?:string;who?:string;draft?:string;review?:string;version?:string}> }) {
  await requireCoach();
  const { id } = await params;
  const isNew = id === "new";
  if (!isNew && !isUuid(id)) notFound();
  const storeDb = await requestDb();
  const [lib, clients, prefs] = await Promise.all([
    options("exercise","",1), options("client","",1), defaults()
  ]);
  let name = "", version = 0, workouts: ReturnType<typeof fromStored> = [];
  let archived = false;
  let programId = isNew ? crypto.randomUUID() : id;
  let initialTemplate:{kind:string;who:string;revision:number}|null=null;
  if(isNew) {
    const {kind,who,draft}=await searchParams;
    if(draft) {
      if(!isUuid(draft)) notFound();
      const {rows}=await asUser(db=>db.query<{v:{name:string;audience:string;category:string;revision:number;workouts:Parameters<typeof fromStored>[0]}|null}>(
        "select or_private.training_draft_page($1,0) v",[draft]));
      const saved=rows[0].v;
      if(!saved) notFound();
      programId=draft;
      name=saved.name;
      initialTemplate={who:saved.audience,kind:saved.category,revision:saved.revision};
      let n=0;
      workouts=fromStored(saved.workouts,()=>"draft-"+n++);
    } else if(kind && (who==="אישה"||who==="גבר")) {
      // Sample each movement independently of the alphabetic picker page.
      const {rows}=await asUser(db=>db.query<{id:string;name:string;category:string}>(`
        with pool as (
          select e.id,e.name,e.category,case
            when e.category||' '||e.name ~* 'רגליים|ירך|ישבן|תחתון|סקוואט|דדליפט' then 'legs'
            when e.category||' '||e.name ~* 'חזה|לחיצ|דחיפ|יד אחורית' then 'push'
            when e.category||' '||e.name ~* 'גב|משיכ|חתירה|יד קדמית' then 'pull'
            when e.category||' '||e.name ~* 'ליבה|בטן|כתפ' then 'core' end movement
          from public.exercises e where e.coach_id=(select auth.uid()) and e.archived_at is null
            and ($1<>'אימון ביתי' or e.category in ('משקל גוף','ללא ציוד') or e.equipment && array['משקל גוף','ללא ציוד']::text[])
        ), ranked as (
          select *,row_number() over(partition by movement order by name,id) n from pool where movement is not null
        ) select id,name,category from ranked where n<=4 order by n,movement,id limit 16`,[kind]));
      workouts=outline(kind,rows,prefs);
      if(workouts.length) { initialTemplate={kind,who,revision:0}; name=kind+" · "+who; }
    }
  }
  if (!isNew) {
    const p = must(await storeDb.from("programs").select("name, latest_version, archived_at").eq("id", id).maybeSingle(), true);
    if (!p) notFound();
    const {version:asked}=await searchParams;
    const earlier=asked&&/^[1-9]\d{0,7}$/.test(asked)&&Number(asked)<p.latest_version?Number(asked):null;
    const v = must(await storeDb.from("program_versions").select("name, workouts, published_at").eq("program_id", id).eq("version", earlier ?? p.latest_version).maybeSingle(), true);
    name = p.name; version = p.latest_version; archived = p.archived_at !== null;
    let n = 0;
    workouts = fromStored((v?.workouts ?? []) as { key: string; name: string; classification: string; groups: { type: GroupType; exercises: { exercise_id: string; display_name?: string; sets: SetRx[] }[] }[] }[], () => `u${n++}`);
    if (earlier && !v) notFound();
    if (earlier && v) return <VersionView id={id} name={v.name} version={earlier} latest={version} publishedAt={v.published_at} workouts={workouts} archived={archived} />;
  }

  const {review}=await searchParams;
  const page=review&&/^[1-9]\d{0,7}$/.test(review)?Number(review):1;
  const suggestions=isNew?[]:await recommendations(programId,prefs.weeks,page);
  return <Builder key={programId+"-"+initialTemplate?.revision} reviewPage={page} prefs={prefs} suggestions={suggestions} programId={programId} initialName={name} initialWorkouts={workouts} version={version} library={lib} clients={clients} template={initialTemplate}>{isNew ? null : <ManageProgram id={id} name={name} latest={version} archived={archived} />}</Builder>;
}
