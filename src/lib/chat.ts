import "server-only";
import { asUser } from "@/server/trainee";

export type ChatMessage = { id: string; body: string; createdAt: string; mine: boolean };
export type ThreadQuery = {before?: string; after?: string};
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Keep the full timestamp precision in PG, including ties from imported histories. */
export async function loadThread(relationshipId: string, userId: string, query: ThreadQuery = {}) {
  const anchor = query.before ?? query.after;
  const cursor = typeof anchor === "string" && uuid.test(anchor) ? anchor : null;
  const forward = !!cursor && !query.before;
  // Each branch keeps a simple index range. Only bound parameters come from the request.
  const history =
    `select id, body, to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt", sender_id=$2 as mine
     from chat_messages
     where relationship_id=$1`;
  const latest = history + " order by created_at desc,id desc limit 81";
  const earlier = history + `
       and (created_at,id) < (
         select created_at,id from chat_messages where relationship_id=$1 and id=$3
       )
     order by created_at desc,id desc limit 81`;
  const later = history + `
       and (created_at,id) > (
         select created_at,id from chat_messages where relationship_id=$1 and id=$3
       )
     order by created_at asc,id asc limit 81`;
  const {rows} = await asUser(db => cursor
    ? db.query<ChatMessage>(forward ? later : earlier, [relationshipId,userId,cursor])
    : db.query<ChatMessage>(latest, [relationshipId,userId]));
  const messages = rows.slice(0,80);
  if (!forward) messages.reverse();
  return {
    messages,
    earlier: (forward || rows.length>80) ? messages[0]?.id : undefined,
    later: (forward ? rows.length>80 : !!cursor) ? messages.at(-1)?.id : undefined,
    browsing: !!cursor,
  };
}

/** Resolve the newest receipt separately for each relationship. Fetch bodies
 * only for the displayed rows. A busy thread must not hide other conversations. */
export async function loadInbox(userId: string, search: string, page: number) {
  type Row = {relationshipId:string; messageId:string|null; unread:boolean; name:string; createdAt:string|null; mine:boolean; body:string|null};
  const {rows} = await asUser(db => db.query<Row>(
    `with visible as materialized (
       select r.id as rel,coalesce(p.display_name,'מתאמנת') as name,last_message.id,last_message.created_at
       from coach_trainees r
       left join profiles p on p.id=r.trainee_id
       left join lateral (
         select m.id,m.created_at from chat_messages m where m.relationship_id=r.id
         order by m.created_at desc,m.id desc limit 1
       ) last_message on true
       where r.coach_id=$1 and r.active and ($2='' or strpos(lower(p.display_name),lower($2))>0)
       order by last_message.created_at desc nulls last,r.id limit 26 offset $3
     )
     select v.rel as "relationshipId",v.id as "messageId",v.name,
            exists(select from notifications n where n.recipient_id=$1 and n.relationship_id=v.rel and n.kind='chat_message' and n.read_at is null) as unread,to_char(v.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt",
            m.sender_id=$1 as mine,left(m.body,160) as body
     from visible v left join chat_messages m on m.id=v.id
     order by v.created_at desc nulls last,v.rel`,[userId,search,(page-1)*25]));
  return {rows:rows.slice(0,25),more:rows.length>25};
}
