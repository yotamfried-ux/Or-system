/** Post-sign-in destination. A `next` value is honoured only when it is a same-origin path inside the area the
 *  account's server-side role may use; anything else (other role's area, external or protocol-relative URL,
 *  backslashes, control characters, encoded tricks) falls back to the role's home. Never grants access by itself:
 *  every destination still runs its own server-side role check. */
export type Role = "coach" | "trainee";

const areas: Record<Role, RegExp> = {
  coach: /^\/coach(?:[/?#]|$)/,
  trainee: /^\/(?:app|onboarding|join)(?:[/?#]|$)/,
};

/** The area a page address belongs to, or null for pages that are not of one role. */
export function areaOf(path: string): Role | null {
  return areas.coach.test(path) ? "coach" : areas.trainee.test(path) ? "trainee" : null;
}

export function homePath(role: Role) {
  return role === "coach" ? "/coach" : "/app";
}

export function safeNext(next: unknown, role: Role): string {
  const home = homePath(role);
  if (typeof next !== "string" || next.length === 0 || next.length > 512) return home;
  // oxlint-disable-next-line eslint/no-control-regex -- Reject control characters in the redirect destination before URL parsing.
  if (!next.startsWith("/") || next.startsWith("//") || /[\\\s\u0000-\u001f\u007f]/.test(next) || /%(?:2e|2f|5c|7f|0[0-9a-f]|1[0-9a-f])/i.test(next)) return home;
  if (next.includes("/../") || next.endsWith("/..") || next.includes("/./")) return home;
  return areas[role].test(next) ? next : home;
}
