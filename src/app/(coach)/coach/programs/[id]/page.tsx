import { outline } from "@/lib/programs/training";
import { defaults, recommendations } from "@/server/training";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { must } from "@/lib/db/must";
import { coachClients } from "@/lib/coach";
import { fromStored, type GroupType, type SetRx } from "@/lib/programs/model";
import { Builder } from "./builder";
import "./builder.css";

export const metadata = { title: "בניית תוכנית" };

export default async function ProgramBuilderPage({ params,searchParams }: { params: Promise<{ id: string }>;searchParams:Promise<{kind?:string;who?:string}> }) {
  await requireCoach();
  const { id } = await params;
  const isNew = id === "new";
  if (!isNew && !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const storeDb = await requestDb();
  const [lib, clients] = await Promise.all([
    storeDb.from("exercises").select("id, name, category").is("archived_at", null).order("name"),
    coachClients(),
  ]);
  let name = "", version = 0, workouts: ReturnType<typeof fromStored> = [];
  const programId = isNew ? crypto.randomUUID() : id;
  if(isNew) {
    const {kind,who}=await searchParams;
    if(kind && (who==="אישה"||who==="גבר")) {
      workouts=outline(kind, lib.data ?? []);
      if(workouts.length) name=kind+" · "+who;
    }
  }
  if (!isNew) {
    const p = must(await storeDb.from("programs").select("name, latest_version").eq("id", id).maybeSingle(), true);
    if (!p) notFound();
    const v = must(await storeDb.from("program_versions").select("workouts").eq("program_id", id).eq("version", p.latest_version).maybeSingle(), true);
    name = p.name; version = p.latest_version;
    let n = 0;
    workouts = fromStored((v?.workouts ?? []) as { key: string; name: string; classification: string; groups: { type: GroupType; exercises: { exercise_id: string; display_name?: string; sets: SetRx[] }[] }[] }[], () => `u${n++}`);
  }
  const prefs=await defaults();
  const suggestions=isNew?[]:await recommendations(programId,prefs.weeks);
  return <Builder prefs={prefs} suggestions={suggestions} programId={programId} initialName={name} initialWorkouts={workouts} version={version} library={must(lib, true) ?? []} clients={clients.filter((c) => c.active).map((c) => ({ relationshipId: c.relationshipId, name: c.name }))} />;
}
