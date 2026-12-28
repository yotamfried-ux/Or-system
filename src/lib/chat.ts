import "server-only";
import { asUser } from "@/server/trainee";
import { demoFor } from "@/lib/demos";
import { workoutName } from "@/server/coach-training";
import type { Mention } from "@/components/chat/mentions";

export type ChatMessage = { id: string; body: string; createdAt: string; mine: boolean; mentions: Mention[] };
type Row = Omit<ChatMessage,"mentions"> & {mentions:(Mention & {en?:string})[]};
export type ThreadQuery = {before?: string; after?: string; note?: string; workout?: string};
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Keep the full timestamp precision in PG, including ties from imported histories. */
export async function loadThread(relationshipId: string, userId: string, query: ThreadQuery = {}) {
  const anchor = query.before ?? query.after;
  const cursor = typeof anchor === "string" && uuid.test(anchor) ? anchor : null;
  const forward = !!cursor && !query.before;
  // Each branch keeps a simple index range. Only bound parameters come from the request.
  const history =
    `select id, body, to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt", sender_id=$2 as mine,
       coalesce((select jsonb_agg(ref order by ordinal) from (
         -- Row security leaves out whatever this reader may not open, so a removed target shows nothing.
         select c.ordinal,jsonb_build_object('kind',c.kind,'id',e.id,'title',e.name,'en',e.name_en,'instructions',e.instructions) ref
           from chat_mentions c join exercises e on e.id=c.exercise_id where c.message_id=chat_messages.id
         union all
         select c.ordinal,jsonb_build_object('kind',c.kind,'id',w.id,'at',to_char(w.scheduled_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
             'title',coalesce((select item->>'name' from program_assignments a join program_versions v on (v.program_id,v.version)=(a.program_id,a.program_version),
               jsonb_array_elements(v.workouts) item where a.id=w.assignment_id and item->>'key'=w.workout_key limit 1),'אימון '||w.workout_key,'אימון פרונטלי'))
           from chat_mentions c join calendar_workouts w on w.id=c.calendar_workout_id where c.message_id=chat_messages.id
         union all
         select c.ordinal,jsonb_build_object('kind',c.kind,'id',n.id,'title',n.exercise_name,'text',n.body,'at',to_char(n.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'))
           from chat_mentions c join exercise_notes n on n.id=c.note_id where c.message_id=chat_messages.id
       ) refs),'[]') as mentions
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
    ? db.query<Row>(forward ? later : earlier, [relationshipId,userId,cursor])
    : db.query<Row>(latest, [relationshipId,userId]));
  const messages = rows.slice(0,80).map(m => ({...m, mentions: m.mentions.map(({en,...x}) => ({...x, demo: x.kind==="exercise" ? demoFor(en, x.title) : null}))}));
  if (!forward) messages.reverse();
  return {
    messages,
    earlier: (forward || rows.length>80) ? messages[0]?.id : undefined,
    later: (forward ? rows.length>80 : !!cursor) ? messages.at(-1)?.id : undefined,
    browsing: !!cursor,
  };
}

/** What the address asks to attach: a note that waits for an answer, or one workout. Anything else attaches nothing. */
export async function loadAttached(relationshipId: string, {note, workout}: ThreadQuery): Promise<Mention[]> {
  const pick = (v: unknown) => typeof v === "string" && uuid.test(v) ? v : null;
  if (!pick(note) && !pick(workout)) return [];
  return asUser(async db => (await db.query<Mention>(`
    select 'note' kind,n.id,n.exercise_name title,to_char(n.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') "at",n.body "text" from exercise_notes n where n.id=$2 and n.relationship_id=$1
    union all
    select 'workout',c.id,${workoutName("a","c")},to_char(c.scheduled_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),null
      from calendar_workouts c left join program_assignments a on a.id=c.assignment_id where c.id=$3 and c.relationship_id=$1`, [relationshipId,pick(note),pick(workout)])).rows);
}

/** Resolve the newest receipt separately for each relationship. Fetch bodies
 * only for the displayed rows. A busy thread must not hide other conversations. */
export async function loadInbox(userId: string, search: string, page: number) {
  type Row = {relationshipId:string; messageId:string|null; unread:boolean; name:string; createdAt:string|null; mine:boolean; body:string|null};
  const {rows} = await asUser(db => db.query<Row>(
    `with visible as materialized (
       select r.id as rel,coalesce(p.display_name,'מתאמנת') as name,last_message.id,last_message.created_at,
              exists(select from notifications n where n.recipient_id=$1 and n.relationship_id=r.id and n.kind='chat_message' and n.read_at is null) as unread
       from coach_trainees r
       left join profiles p on p.id=r.trainee_id
       left join lateral (
         select m.id,m.created_at from chat_messages m where m.relationship_id=r.id
         order by m.created_at desc,m.id desc limit 1
       ) last_message on true
       where r.coach_id=$1 and r.active and ($2='' or strpos(lower(p.display_name),lower($2))>0)
       order by unread desc,last_message.created_at desc nulls last,r.id limit 26 offset $3
     )
     select v.rel as "relationshipId",v.id as "messageId",v.name,
            v.unread,to_char(v.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt",
            m.sender_id=$1 as mine,left(m.body,160) as body
     from visible v left join chat_messages m on m.id=v.id
     order by v.unread desc,v.created_at desc nulls last,v.rel`,[userId,search,(page-1)*25]));
  return {rows:rows.slice(0,25),more:rows.length>25};
}

/** Everybody the coach may write to now, by name. */
export async function activeClients(): Promise<{id:string;name:string}[]> {
  return asUser(async db => (await db.query<{id:string;name:string}>(
    `select r.id,coalesce(nullif(btrim(p.display_name),''),'מתאמנת') as name from coach_trainees r left join profiles p on p.id=r.trainee_id
     where r.coach_id=auth.uid() and r.active order by name,r.id limit 500`)).rows);
}
