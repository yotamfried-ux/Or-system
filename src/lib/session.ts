import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { findSessionUser } from "@/lib/auth/db";
import { SESSION_COOKIE_NAME, verifySessionCookie } from "@/lib/auth/session";
import { withRequestContext } from "@/lib/cloudsql-client";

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
  const cookieStore = await cookies();
  const rawCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawCookie) return null;

  const verified = verifySessionCookie(rawCookie);
  if (!verified) return null;

  const user = await findSessionUser(verified.sessionId);
  if (!user) return null;

  const isDeleted = user.deletedAt != null;
  const isBanned = user.bannedUntil != null && user.bannedUntil.getTime() > Date.now();
  if (isDeleted || isBanned) return null;

  return withRequestContext(
    { uid: user.id, role: "authenticated", claims:{sub:user.id,role:"authenticated",session_id:verified.sessionId,aal:"aal1"} },
    async (client) => {
      const profileRes = await client.query<{
        role: string | null;
        display_name: string | null;
      }>(
        "select role, display_name from public.profiles where id = $1",
        [user.id],
      );
      const profile = profileRes.rows[0];

      const capsRes = await client.query<{ caps: Capabilities | null }>(
        "select public.my_capabilities_v1() as caps",
      );
      const caps = capsRes.rows[0]?.caps ?? null;

      let relationshipId: string | null = null;
      if (profile?.role !== "coach") {
        const relRes = await client.query<{ id: string }>(
          "select id from public.coach_trainees where trainee_id = $1 and active = true limit 1",
          [user.id],
        );
        relationshipId = relRes.rows[0]?.id ?? null;
      }

      return {
        userId: user.id,
        email: user.email ?? null,
        role: profile?.role === "coach" ? "coach" : "trainee",
        displayName: profile?.display_name ?? null,
        caps: caps ?? { coach: false, owner: false, step_up: false },
        relationshipId,
      };
    },
  );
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
