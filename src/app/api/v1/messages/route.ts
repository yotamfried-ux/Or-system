import { z } from "zod";
import { getSession } from "@/lib/session";
import { sameOrigin } from "@/server/auth";
import { asUser } from "@/server/trainee";

const headers = { "cache-control": "private, no-store" };
type State = { latest: string | null; unread: number };

const state = (userId: string, role: string) => asUser(async (db) => (await db.query<State>(
  `select (select m.id from coach_trainees r cross join lateral (
      select id,created_at from chat_messages where relationship_id=r.id order by created_at desc,id desc limit 1) m
     where r.active and ${role === "coach" ? "r.coach_id" : "r.trainee_id"}=$1 order by m.created_at desc,m.id desc limit 1) as latest,
    (select count(distinct n.relationship_id)::int from notifications n join coach_trainees r on r.id=n.relationship_id and r.active
     where n.recipient_id=$1 and n.kind='chat_message' and n.read_at is null) as unread`, [userId])).rows[0]);

/** What an open screen needs to know: whether a message arrived, and how many conversations wait to be read. */
export async function GET() {
  const s = await getSession();
  if (!s) return new Response(null, { status: 401, headers });
  return Response.json(await state(s.userId, s.role), { headers });
}

/** The conversation is on the reader's screen. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return new Response(null, { status: 403, headers });
  const s = await getSession();
  if (!s) return new Response(null, { status: 401, headers });
  const body = z.object({ relationshipId: z.uuid() }).safeParse(await request.json().catch(() => null));
  if (!body.success) return new Response(null, { status: 400, headers });
  try {
    await asUser((db) => db.query("select or_private.read_chat($1)", [body.data.relationshipId]));
  } catch (error) {
    if ((error as { code?: string }).code === "42501") return new Response(null, { status: 403, headers });
    throw error;
  }
  return Response.json(await state(s.userId, s.role), { headers });
}
