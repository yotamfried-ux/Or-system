import { z } from "zod";
import { getSession } from "@/lib/session";
import { sameOrigin } from "@/server/auth";
import { asUser } from "@/server/trainee";

const headers = { "cache-control": "private, no-store" };
type State = { latest: string | null; unread: number; mark: string; moves?: unknown[]; invites?: number };

const state = (userId: string, role: string) => asUser(async (db) => (await db.query<State>(
  `select (select m.id from coach_trainees r cross join lateral (
      select id,created_at from chat_messages where relationship_id=r.id order by created_at desc,id desc limit 1) m
     where r.active and ${role === "coach" ? "r.coach_id" : "r.trainee_id"}=$1 order by m.created_at desc,m.id desc limit 1) as latest,
    (select count(distinct n.relationship_id)::int from notifications n join coach_trainees r on r.id=n.relationship_id and r.active
     where n.recipient_id=$1 and n.kind='chat_message' and n.read_at is null) as unread,
    or_private.other_side_mark() as mark${role === "coach" ? `,
    coalesce((select jsonb_agg(m) from (
      select c.id,r.id as rel,coalesce(p.display_name,'מתאמנת') as name,c.revision,c.move_from as was,c.scheduled_at as at
      from calendar_workouts c join coach_trainees r on r.id=c.relationship_id and r.active left join profiles p on p.id=r.trainee_id
      where r.coach_id=$1 and c.move_state='waiting' and c.state='planned' and c.scheduled_at>now()
      order by c.scheduled_at,c.id limit 20) m),'[]') as moves,
    (select count(*)::int from or_private.my_invitations()) as invites` : ""}`, [userId])).rows[0]);

/** What an open screen needs to know: whether the other side saved something, whether a message arrived, how many conversations wait to be read, and for the coach which moved workouts and how many invitations wait. */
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
