import "server-only";
import { cache } from "react";
import { withRequestContext } from "@/lib/cloudsql-client";
import { emailConfigured } from "./email";

export type RegistrationGate = { open: boolean; noticeId: string | null; reasons: ("switch_off" | "email_unconfigured" | "business_ambiguous" | "privacy_notice_unapproved")[] };

/** Public self-registration is operational only when every condition holds; each is checked on the server for
 *  every page render and every registration request:
 *  - PUBLIC_REGISTRATION=on (deploy-time owner switch; off by default),
 *  - authorized email delivery is configured (ownership of the address must be provable),
 *  - the database finds exactly one active owner coach (who the trainee is registering with),
 *  - an approved privacy notice is published (what the visitor acknowledges). */
export const registrationGate = cache(async (): Promise<RegistrationGate> => {
  const reasons: RegistrationGate["reasons"] = [];
  if (process.env.PUBLIC_REGISTRATION !== "on") reasons.push("switch_off");
  if (!emailConfigured()) reasons.push("email_unconfigured");
  let noticeId: string | null = null;
  try {
    const status = await withRequestContext({ uid: null, role: "or_identity" }, async (db) =>
      (await db.query<{ s: { coach: boolean; privacy_notice_id: string | null } }>("select auth.registration_status() as s")).rows[0]?.s);
    if (!status?.coach) reasons.push("business_ambiguous");
    noticeId = status?.privacy_notice_id ?? null;
    if (!noticeId) reasons.push("privacy_notice_unapproved");
  } catch {
    reasons.push("business_ambiguous");
  }
  return { open: reasons.length === 0, noticeId, reasons };
});
