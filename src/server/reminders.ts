import "server-only";
import { formatDate, formatTime, localDate } from "../lib/dates";
import { withRequestContext } from "../lib/cloudsql-client";
import { signed, verified } from "./credentials.mjs";

const identity = { uid: null, role: "or_identity" } as const;

/** What the database says that a waiting message is about, read at the moment of sending (auth.reminder_content). */
type Reminder = { kind: "workout" | "checkin" | "weight" | "circumferences" | "photos"; id: string | null; at: string | null; self: boolean };
type Change = { kind: "moved" | "cancelled" | "restored"; id: string; was: string; wasTimed: boolean; at: string; timed: boolean; self: boolean; /** A move that the trainee asked for and Or did not approve. */ declined?: boolean };
export type ReminderContent = { email: string; user: string } & { items: (Reminder | Change)[] };
export type ComposedMail = { to: string; subject: string; text: string; unsubscribe: string | null };

const day = (at: string) => formatDate(at, { weekday: "long", day: "numeric", month: "numeric" });
const when = (at: string, timed = true) => day(at) + (timed ? ` בשעה ${formatTime(at)}` : "");
const shown = 8;

/** The page that turns reminders off. The code allows this one choice and signs nobody in. */
export function remindersLink(origin: string, user: string) {
  return `${origin}/reminders#code=${encodeURIComponent(signed("reminders", user))}`;
}

export function composeReminder(content: ReminderContent, origin: string, now = new Date()): ComposedMail {
  const { items } = content;
  if (items.some((x) => x.kind === "moved" || x.kind === "cancelled" || x.kind === "restored")) {
    return { to: content.email, unsubscribe: null, ...changes(items as Change[], origin) };
  }
  const off = remindersLink(origin, content.user);
  return { to: content.email, unsubscribe: `${origin}/api/v1/mail/reminders?code=${encodeURIComponent(signed("reminders", content.user))}`, ...reminders(items as Reminder[], origin, now, off) };
}

function reminders(items: Reminder[], origin: string, now: Date, off: string) {
  const today = localDate(now);
  const tomorrow = localDate(new Date(Date.parse(today + "T12:00:00Z") + 86_400_000));
  // Two reminders of one workout that are sent together say it once.
  const workouts = items.filter((x, i) => x.kind === "workout" && x.at && items.findIndex((y) => y.kind === "workout" && y.id === x.id) === i);
  const checkins = items.filter((x) => x.kind === "checkin");
  const measures = (["weight", "circumferences", "photos"] as const).filter((k) => items.some((x) => x.kind === k));
  const lines: string[] = [], links: [string, string][] = [], subjects: string[] = [];

  const named = (at: string) => { const date = localDate(at); return date === today ? "היום" : date === tomorrow ? "מחר" : null; };
  const words = new Set(workouts.map((w) => localDate(w.at!)));
  for (const w of workouts) {
    const word = named(w.at!);
    lines.push(`${word ? `${word}, ${when(w.at!)}` : `ב${when(w.at!)}`}, יש לך ${w.self ? "אימון" : "אימון פרונטלי"}.`);
    links.push([workouts.length === 1 ? "לפרטי האימון" : `לאימון של ${words.size > 1 ? when(w.at!) : formatTime(w.at!)}`, `/app/workout/${w.id}`]);
  }
  if (workouts.length) {
    const word = words.size > 1 ? "" : ` ${named(workouts[0].at!) ?? `ב${day(workouts[0].at!)}`}`;
    subjects.push(workouts.length === 1 ? `יש לך אימון${word} בשעה ${formatTime(workouts[0].at!)}` : `יש לך ${workouts.length} אימונים${word}`);
  }
  if (checkins.length) {
    lines.push(workouts.length ? "מחכה לך גם שאלון מעקב." : "שאלון המעקב שלך מוכן. התשובות עוזרות לאור להתאים לך את ההמשך.");
    links.push(["לשאלון המעקב", `/app/checkin/${checkins[0].id}`]);
    subjects.push("שאלון המעקב שלך מחכה");
  }
  if (measures.length) {
    // What is measured stays out of the message: the page behind the link says it.
    const photos = measures.includes("photos"), all = measures.length > 1;
    lines.push(`${lines.length ? "הגיע גם הזמן" : "הגיע הזמן"} ${!photos ? "למדידה" : all ? "למדידה ולתמונות התקדמות" : "לתמונות התקדמות"}. ממלאים בעמוד ההתקדמות.`);
    links.push([measures.length === 1 && measures[0] === "photos" ? "להוספת תמונות" : "לעמוד המדידות",
      measures[0] === "photos" ? "/app/progress?part=photos" : measures[0] === "circumferences" ? "/app/progress?part=measure&tape=1" : "/app/progress?part=measure"]);
    subjects.push("הגיע הזמן למדידה");
  }
  const subject = subjects.length === 1 || workouts.length ? subjects[0] : "שני דברים קטנים מחכים לך";
  const change = workouts.length ? "\nהמועד לא מתאים? כדאי לעדכן מראש, בלשונית התוכנית או בהודעה לאור." : "";
  return { subject, text: `היי,\n\n${lines.join("\n\n")}\n\n${links.map(([label, path]) => `${label}: ${origin}${path}`).join("\n\n")}\n${change}\n\nלהפסקת התזכורות: ${off}\n` };
}

function changes(all: Change[], origin: string) {
  const count = (kind: Change["kind"]) => all.filter((x) => x.kind === kind).length;
  const one = (x: Change) => {
    // In a list each line begins with the old time, so that the days are easy to scan.
    const refused = x.kind === "moved" && x.declined;
    if (refused) return `המעבר ל${when(x.was, x.wasTimed)} לא אושר. האימון נשאר ב${when(x.at, x.timed)}.`;
    if (all.length > 1) return `${when(x.was, x.wasTimed)} ${x.kind === "cancelled" ? "בוטל" : x.kind === "restored" ? "חזר לתוכנית" : `עבר ל${when(x.at, x.timed)}`}.`;
    const it = x.self ? "האימון" : "האימון הפרונטלי";
    if (x.kind === "cancelled") return `${it} ב${when(x.was, x.wasTimed)} בוטל.`;
    if (x.kind === "restored") return `${it} ב${when(x.at, x.timed)} חזר לתוכנית.`;
    return `${it} שהיה ב${when(x.was, x.wasTimed)} עבר ל${when(x.at, x.timed)}.`;
  };
  const single = all.length === 1 ? all[0] : null;
  const subject = single?.kind === "moved" && single.declined ? "האימון שלך נשאר במועד הקודם" : single ? { moved: "אור הזיזה את האימון שלך", cancelled: "אור ביטלה אימון שלך", restored: "האימון שלך חזר לתוכנית" }[single.kind]
    : count("moved") === all.length && !all.some((x) => x.declined) ? `אור הזיזה ${all.length} אימונים שלך`
    : count("cancelled") === all.length ? `אור ביטלה ${all.length} אימונים שלך` : "אור עדכנה את האימונים שלך";
  const lines = all.slice(0, shown).map(one);
  if (all.length > shown) lines.push(`ועוד ${all.length - shown}. כל המועדים מופיעים בתוכנית.`);
  const link = single && single.kind !== "cancelled" ? `לפרטי האימון: ${origin}/app/workout/${single.id}` : `לתוכנית: ${origin}/app/program`;
  const end = count("cancelled") === all.length ? "יש שאלה? אפשר לכתוב לאור בהודעות." : "המועד לא מתאים? אפשר לכתוב לאור בהודעות.";
  return { subject, text: `היי,\n\n${lines.join("\n\n")}\n\n${link}\n\n${end}\n` };
}

/** Puts in the queue what is due now. Safe to run twice: the database mentions each thing to a person once. */
export async function stageReminderMail(limit = 200): Promise<number> {
  return withRequestContext(identity, async (db) => {
    const changed = (await db.query<{ n: number }>("select auth.stage_workout_changes($1) as n", [limit])).rows[0].n;
    return changed + (await db.query<{ n: number }>("select auth.stage_reminders($1) as n", [limit])).rows[0].n;
  });
}

/** The message as it is true now, or null when there is nothing left to say. */
export async function composeWaiting(id: string, origin: string): Promise<ComposedMail | null> {
  const content = await withRequestContext(identity, async (db) =>
    (await db.query<{ c: ReminderContent | null }>("select auth.reminder_content($1) as c", [id])).rows[0]?.c ?? null);
  return content && composeReminder(content, origin);
}

/** Null when the code is not ours. */
export async function setReminders(code: string | null, on: boolean): Promise<boolean | null> {
  const user = verified("reminders", code);
  if (!user) return null;
  return withRequestContext(identity, async (db) =>
    (await db.query<{ ok: boolean }>("select auth.set_reminders($1,$2) as ok", [user, on])).rows[0].ok ? on : null);
}
