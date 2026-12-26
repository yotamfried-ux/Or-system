import "server-only";
import { formatDate, formatTime, localDate } from "../lib/dates";
import { withRequestContext } from "../lib/cloudsql-client";
import type { ComposedMail } from "./reminders";

const identity = { uid: null, role: "or_identity" } as const;

/** What is still true about group workouts, read at the moment of sending (auth.group_mail_content).
 *  `asked` goes to the coach and has a name. The others go to the trainee, and never name anybody else. */
export type GroupContent = { email: string; items: { kind: "asked" | "offered" | "declined" | "closed"; group: string; label: string; at: string; until: string | null; name?: string }[] };
type Item = GroupContent["items"][number];
const when = (at: string) => `${formatDate(at, { weekday: "long", day: "numeric", month: "numeric" })} בשעה ${formatTime(at)}`;
const shown = 10;
const said: Record<Item["kind"], (x: Item, origin: string) => string> = {
  asked: (x, origin) => `בקשה של ${x.name} להצטרף ל״${x.label}״, ${when(x.at)}.\n\nלתשובה ל${x.name}: ${origin}/coach/calendar?w=${localDate(x.at)}&group=${x.group}`,
  offered: (x) => `התפנה מקום ב״${x.label}״, ${when(x.at)}. המקום שמור לך עד ${when(x.until!)}. בלי תשובה הוא עובר הלאה ברשימה.`,
  declined: (x) => `הבקשה להצטרף ל״${x.label}״, ${when(x.at)}, לא אושרה.`,
  closed: (x) => `״${x.label}״, ${when(x.at)}, בוטל. הבקשה או ההמתנה שלך לאימון הזה הסתיימה.`,
};
const subjects: Record<Item["kind"], string> = { asked: "", offered: "התפנה מקום באימון קבוצתי", declined: "הבקשה לאימון הקבוצתי לא אושרה", closed: "האימון הקבוצתי בוטל" };

export function composeGroups({ email, items }: GroupContent, origin: string): ComposedMail {
  const [first] = items, coach = first.kind === "asked", offer = items.some((x) => x.kind === "offered");
  const lines = items.slice(0, shown).map((x) => said[x.kind](x, origin));
  if (items.length > shown) lines.push(`ועוד ${items.length - shown}. הכול מופיע באפליקציה.`);
  if (!coach) lines.push(`${offer ? "לאישור או לוויתור" : "לכל האימונים הקבוצתיים"}: ${origin}/app/groups`);
  return { to: email, unsubscribe: null,
    subject: coach ? items.length === 1 ? `בקשה של ${first.name} להצטרף לאימון קבוצתי` : `${items.length} בקשות להצטרף לאימונים קבוצתיים` : offer ? subjects.offered : items.length === 1 ? subjects[first.kind] : "עדכון על אימונים קבוצתיים",
    text: `היי${coach ? " אור" : ""},\n\n${lines.join("\n\n")}\n${coach ? `\nעד שתעני, ${items.length === 1 ? "המקום שמור" : "המקומות שמורים"}.\n` : ""}` };
}

/** Moves offers that ran out to the next in line, and puts in the queue what nobody was told yet. Safe to run twice. */
export async function stageGroupMail(limit = 50): Promise<number> {
  return withRequestContext(identity, async (db) => (await db.query<{ n: number }>("select auth.stage_group_mail($1) as n", [limit])).rows[0].n);
}

/** The message as it is true now, or null when nothing in it holds any more. */
export async function composeGroupMail(id: string, origin: string): Promise<ComposedMail | null> {
  const content = await withRequestContext(identity, async (db) =>
    (await db.query<{ c: GroupContent | null }>("select auth.group_mail_content($1) as c", [id])).rows[0]?.c ?? null);
  return content && composeGroups(content, origin);
}
