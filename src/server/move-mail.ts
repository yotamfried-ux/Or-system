import "server-only";
import { formatDate, formatTime, localDate } from "../lib/dates";
import { withRequestContext } from "../lib/cloudsql-client";
import type { ComposedMail } from "./reminders";

const identity = { uid: null, role: "or_identity" } as const;

/** What still waits for the coach, read at the moment of sending (auth.move_request_content). */
export type MoveContent = { email: string; items: { id: string; name: string; was: string; at: string }[] };
const when = (at: string) => `${formatDate(at, { weekday: "long", day: "numeric", month: "numeric" })} בשעה ${formatTime(at)}`;
const shown = 10;

/** Each request has its own link, to the workout in the calendar with both answers on it. */
export function composeMoves({ email, items }: MoveContent, origin: string): ComposedMail {
  const one = items.length === 1;
  const lines = items.slice(0, shown).map((x) => `בקשה של ${x.name}: להעביר אימון מ${when(x.was)} ל${when(x.at)}.\n\n${one ? "לאישור או לסירוב" : `לתשובה ל${x.name}`}: ${origin}/coach/calendar?w=${localDate(x.at)}&item=${x.id}`);
  if (items.length > shown) lines.push(`ועוד ${items.length - shown}. כולן מופיעות באפליקציה.`);
  return { to: email, unsubscribe: null,
    subject: one ? `בקשה של ${items[0].name} להעברת אימון` : `${items.length} בקשות להעברת אימון מחכות לך`,
    text: `היי אור,\n\n${lines.join("\n\n")}\n\nעד שתעני, ${one ? "האימון עומד במועד החדש והשעה שמורה" : "האימונים עומדים במועדים החדשים והשעות שמורות"}.\n` };
}

/** Puts in the queue what has not been written to the coach yet. Safe to run twice. */
export async function stageMoveRequests(limit = 50): Promise<number> {
  return withRequestContext(identity, async (db) => (await db.query<{ n: number }>("select auth.stage_move_requests($1) as n", [limit])).rows[0].n);
}

/** The message as it is true now, or null when everything in it was answered. */
export async function composeMoveRequests(id: string, origin: string): Promise<ComposedMail | null> {
  const content = await withRequestContext(identity, async (db) =>
    (await db.query<{ c: MoveContent | null }>("select auth.move_request_content($1) as c", [id])).rows[0]?.c ?? null);
  return content && composeMoves(content, origin);
}
