import "server-only";
import { cache } from "react";
import { requestIdentity, type Area } from "@/server/auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { areaOf, homePath } from "@/lib/auth/next";
import { withRequestContext } from "@/lib/cloudsql-client";

export type Capabilities = { coach: boolean; owner: boolean; step_up: boolean };
export type SessionContext = {
  userId: string;
  email: string | null;
  role: "coach" | "trainee";
  displayName: string | null;
  caps: Capabilities;
  relationshipId: string | null; // trainee's active relationship with the coach
  access: ServiceAccess | null; // paid-service entitlement for that relationship, decided by the database (service_access_v1)
  mustChangePassword: boolean; // signed in with an operator-issued temporary password
};

// One authoritative read per request. Role and owner capability come from the
// database (profiles + my_capabilities_v1), never from client state.
const sessionAny = cache(async (area?: Area): Promise<SessionContext | null> => {
  const identity=await requestIdentity(area);
  const {data:{user}}=await identity.auth.getUser();
  if(!user) return null;
  return withRequestContext(
    identity.contextFor(user),
    async (client) => {
      // Asked together, so that every page waits once for who is visiting and what is open to them.
      const [{ rows: [profile] }, { rows: [{ caps }] }, { rows: [own] }] = await Promise.all([
        client.query<{ role: string | null; display_name: string | null }>(
          "select role, display_name from public.profiles where id = $1",
          [user.id],
        ),
        client.query<{ caps: Capabilities | null }>(
          "select public.my_capabilities_v1() as caps",
        ),
        client.query<{ id: string; access: ServiceAccess | null }>(
          "select r.id, public.service_access_v1(r.id) as access from (select id from public.coach_trainees where trainee_id = $1 and active = true limit 1) r",
          [user.id],
        ),
      ]);

      return {
        userId: user.id,
        email: user.email ?? null,
        role: profile?.role === "coach" ? "coach" : "trainee",
        displayName: profile?.display_name ?? null,
        caps: caps ?? { coach: false, owner: false, step_up: false },
        relationshipId: profile?.role === "coach" ? null : own?.id ?? null,
        access: profile?.role === "coach" ? null : own?.access ?? null,
        mustChangePassword: !!user.must_change_password,
      };
    },
    { readOnly: true },
  );
});

/** Signed-in account including one still on its temporary password (used only for routing decisions). */
export const getAnySession = sessionAny;

// An account still on its temporary password counts as signed out everywhere except the coach account page.
export const getSession = cache(async (): Promise<SessionContext | null> => {
  const s = await sessionAny();
  return s && !s.mustChangePassword ? s : null;
});

export const FIRST_PASSWORD_PATH = "/coach/account?first=1";

/** Where to sign in to an area. It is named only while the browser is still signed in to the other one: otherwise the
 *  sign-in page would send the visitor straight back to the account that is connected. */
export async function loginPath(area: Area) {
  const { auth } = await requestIdentity();
  return (await auth.live()).length ? `/login?area=${area}` : "/login";
}

/** The sign-in page that leads back to the page that was asked for, such as the one an e-mail opened. The address comes
 *  from src/proxy.ts, and safeNext checks it again after the sign-in. */
async function signInFirst(area: Area): Promise<never> {
  const login = await loginPath(area), asked = (await headers()).get("x-or-page") ?? "";
  // The front page of an area is where a sign-in ends anyway.
  if (areaOf(asked) !== area || asked === homePath(area)) redirect(login);
  return redirect(`${login}${login.includes("?") ? "&" : "?"}next=${encodeURIComponent(asked)}`);
}

/** `passwordChange`: only the coach layout, the account page and its change-password action may run while the
 *  temporary password is still in use; everything else is sent to the password form. */
export async function requireCoach(opts?: { passwordChange?: boolean }) {
  const s = await sessionAny();
  if (!s) return signInFirst("coach");
  if (s.mustChangePassword && !opts?.passwordChange) redirect(FIRST_PASSWORD_PATH);
  return s;
}

/** The same gate for the coach's layout. It holds back every page except the password form before anything is sent,
 *  because a page's own redirect comes only after the loading placeholder. */
export async function requireCoachArea() {
  const s = await requireCoach({ passwordChange: true });
  const page = FIRST_PASSWORD_PATH.split("?")[0], asked = ((await headers()).get("x-or-page") ?? "").split("?")[0];
  if (s.mustChangePassword && asked && asked !== page) redirect(FIRST_PASSWORD_PATH);
  return s;
}

export async function requireTrainee() {
  const s = await sessionAny();
  if (!s) return signInFirst("trainee");
  if (s.mustChangePassword) redirect("/login");
  return s;
}

export function homeFor(s: SessionContext) {
  if (s.mustChangePassword) return FIRST_PASSWORD_PATH;
  return s.role === "coach" ? "/coach" : "/app";
}

export type ServiceAccess = { origin: "invitation" | "self_registration"; entitled: boolean; membership_tier: string | null; onboarding_completed: boolean };

/** Paid-service entitlement for the trainee's relationship. */
export const serviceAccess = async (): Promise<ServiceAccess | null> => (await getSession())?.access ?? null;

/** Coaching-service pages (workouts, calendar, progress, messages, check-ins) for entitled trainees only. */
export async function requireService() {
  const s = await requireTrainee();
  const access = await serviceAccess();
  if (!access?.entitled) redirect("/app");
  return s;
}
