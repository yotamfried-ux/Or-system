import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { supabaseServer } from "./supabase/server";

export type Capabilities = { coach: boolean; owner: boolean; step_up: boolean };
export type SessionContext = {
  userId: string;
  email: string | null;
  role: "coach" | "trainee";
  displayName: string | null;
  caps: Capabilities;
  relationshipId: string | null; // trainee's active relationship with the coach
};

// One authoritative read per request. Role and owner capability come from the
// database (profiles + my_capabilities_v1), never from client state.
export const getSession = cache(async (): Promise<SessionContext | null> => {
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const [{ data: profile }, { data: caps }] = await Promise.all([
    supabase.from("profiles").select("role, display_name").eq("id", auth.user.id).maybeSingle(),
    supabase.rpc("my_capabilities_v1"),
  ]);
  let relationshipId: string | null = null;
  if (profile?.role !== "coach") {
    const { data: rel } = await supabase.from("coach_trainees").select("id").eq("trainee_id", auth.user.id).eq("active", true).limit(1).maybeSingle();
    relationshipId = rel?.id ?? null;
  }
  return {
    userId: auth.user.id,
    email: auth.user.email ?? null,
    role: profile?.role === "coach" ? "coach" : "trainee",
    displayName: profile?.display_name ?? null,
    caps: (caps as Capabilities | null) ?? { coach: false, owner: false, step_up: false },
    relationshipId,
  };
});

export async function requireCoach() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (s.role !== "coach") redirect("/app");
  return s;
}

export async function requireTrainee() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (s.role === "coach") redirect("/coach");
  return s;
}

export function homeFor(s: SessionContext) {
  return s.role === "coach" ? "/coach" : "/app";
}
