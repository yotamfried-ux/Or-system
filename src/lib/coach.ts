import { ALERTS, contactsNow, needsCoach, situationOf, type ContactFacts, type MoreFacts, type Situation } from "./contact-rules";
import { asUser } from "@/server/trainee";
import type { PoolClient } from "pg";
import "server-only";
import { formatShortDate, localDate, localRangeToUtc, weekRange } from "./dates";
import { getSession } from "./session";
import { workoutName } from "@/server/coach-training";

export type Client = { relationshipId: string; traineeId: string; name: string; active: boolean };

const withDb = <T>(shared: PoolClient | undefined, fn: (client: PoolClient) => Promise<T>): Promise<T> =>
  shared ? fn(shared) : asUser(fn);

export type ClientFilter = "all" | "attention" | "ending" | "inactive";

/** Lightweight SQL aggregate counts for coach client roster under RLS. */
export async function coachClientCounts(sharedClient?: PoolClient): Promise<{ active: number; inactive: number; total: number }> {
  const session = await getSession();
  if (!session) return { active: 0, inactive: 0, total: 0 };
  return withDb(sharedClient, async (client) => {
    const { rows } = await client.query<{ active: number; inactive: number }>(
      `select count(*) filter (where active)::int as active,
              count(*) filter (where not active)::int as inactive
       from coach_trainees`,
    );
    const active = rows[0]?.active ?? 0;
    const inactive = rows[0]?.inactive ?? 0;
    return { active, inactive, total: active + inactive };
  });
}

/** SQL-paginated, server-filtered coach client list under runtime RLS. */
export async function coachClientPage(
  opts: { activeOnly?: boolean; filter?: ClientFilter; search?: string; limit?: number; offset?: number },
  sharedClient?: PoolClient,
): Promise<Client[]> {
  const session = await getSession();
  if (!session) return [];
  return withDb(sharedClient, async (client) => {
    const conds: string[] = [];
    const params: unknown[] = [];
    const filter = opts.filter ?? (opts.activeOnly ? "all" : undefined);
    if (filter === "inactive") {
      conds.push("not ct.active");
    } else if (opts.activeOnly || filter === "all" || filter === "attention" || filter === "ending") {
      conds.push("ct.active");
    }
    if (filter === "attention") {
      conds.push(`exists (
        select 1 from notifications n
        where n.relationship_id = ct.id
          and n.read_at is null
          and n.kind = any($${params.length + 1}::text[])
      )`);
      params.push(["pain_reported", "checkin_pain", "checkin_low_score"]);
    } else if (filter === "ending") {
      conds.push(`exists (
        select 1 from memberships m
        where m.relationship_id = ct.id
          and m.status = 'active'
          and (m.ends_on <= timezone('Asia/Jerusalem', now())::date + 14 or (m.remaining_sessions is not null and m.remaining_sessions <= 2))
      )`);
    }
    const q = opts.search?.trim();
    if (q) {
      conds.push(`coalesce(p.display_name, '') ilike '%' || $${params.length + 1} || '%'`);
      params.push(q);
    }
    const where = conds.length ? `where ${conds.join(" and ")}` : "";
    const limit = Math.max(1, Math.min(100, opts.limit ?? 25));
    const offset = Math.max(0, opts.offset ?? 0);
    params.push(limit, offset);
    const { rows } = await client.query<{ id: string; trainee_id: string; active: boolean; display_name: string | null }>(
      `select ct.id, ct.trainee_id, ct.active, p.display_name
       from coach_trainees ct
       left join profiles p on p.id = ct.trainee_id
       ${where}
       order by ct.created_at
       limit $${params.length - 1} offset $${params.length}`,
      params,
    );
    return rows.map((r) => ({
      relationshipId: r.id,
      traineeId: r.trainee_id,
      name: r.display_name ?? "מתאמנת",
      active: r.active,
    }));
  });
}

async function resolveRelNames(client: PoolClient, relIds: string[], preloaded?: Client[]): Promise<Map<string, Client>> {
  if (preloaded?.length) return new Map(preloaded.map((c) => [c.relationshipId, c]));
  const unique = [...new Set(relIds.filter(Boolean))];
  if (!unique.length) return new Map();
  const { rows } = await client.query<{ id: string; trainee_id: string; active: boolean; display_name: string | null }>(
    `select ct.id, ct.trainee_id, ct.active, p.display_name
     from coach_trainees ct
     left join profiles p on p.id = ct.trainee_id
     where ct.id = any($1::uuid[])`,
    [unique],
  );
  return new Map(rows.map((r) => [r.id, { relationshipId: r.id, traineeId: r.trainee_id, name: r.display_name ?? "מתאמנת", active: r.active }]));
}

export function coachClientById(id:string) {
  return asUser(async db => (await resolveRelNames(db,[id])).get(id));
}


/** Up to here the situation of every trainee is worked out at once. A longer list works out only the page on the screen,
 * and its count of who waits falls back to the open reports. */
const AT_ONCE = 500;

export async function contactFacts(client: PoolClient, only: string[] | null = null): Promise<ContactFacts> {
  const { rows: [r] } = await client.query<{ facts: ContactFacts; more: Record<string, MoreFacts> }>(
    "select or_private.contact_facts($1) facts, or_private.situation_facts($1) more", [only]);
  return { ...r.facts, people: r.facts.people.map((p) => ({ ...p, more: r.more[p.id] })) };
}

/** The situation of the given trainees, or of all of them, in one rule for the list, the card and the home page. */
export async function situations(client: PoolClient, owner: boolean, only: string[] | null = null): Promise<Situation[]> {
  const facts = await contactFacts(client, only);
  return facts.people.map((p) => situationOf(p, facts, owner));
}

/** Everybody's situation and the filter "דורשות טיפול" that follows from it, for the list and for its Excel file. */
export async function rosterSituations(client: PoolClient, coach: string, owner: boolean) {
  if ((await coachClientCounts(client)).active > AT_ONCE) return { all: null, attention: undefined };
  const all = await situations(client, owner);
  return { all, attention: { coach, ids: all.filter(needsCoach).map((s) => s.id).sort() } };
}

export type QueueItem = { key: string; kind: "pain" | "checkin_low" | "checkin_overdue" | "membership_ending" | "health_expired" | "health_clearance" | "inactivity" | "new_signup" | "booking" | "message" | "note" | "workout" | "cancellation"; urgent: boolean;
  relationshipId: string; who: string; what: string; when?: string; href: string; action: string; notificationIds: string[];
  /** A pain report that can be answered from the list. `about` is the workout it was sent from. */
  /** Waits for an answer in the calendar, so it cannot be marked as done here. */
  answer?: boolean;
  pain?: { notes: string; about: string | null; workoutHref: string | null } };

const dashboardSize = 25;

/** The lists of the home page: what needs care, finished workouts, messages, and packages that end. */
export const QUEUE_PARTS = ["care", "workouts", "messages", "ending"] as const;
export type QueuePart = (typeof QUEUE_PARTS)[number];

/** Rank all eligible items before paging, each list by itself. Keep each pain alert separate.
 * Group only ordinary reminders, at most 50 IDs per atomic acknowledgement. */
export async function attentionQueue(client: PoolClient, page: number, urgentOnly=false) {
  type Row = {
    kind:string; relationship_id:string; who:string; ids:string[]; dedupe:string|null;
    created_at:Date|null; notes:string|null; ends:string|null; remaining:number|null;
    part:QueuePart; total:number; urgent:number; calendar:string|null; workout:string|null; message:string|null; exercise:string|null; waiting:boolean;
  };
  const {rows}=await client.query<Row>(`
    with ranked as (
      select k.kind,n.id,n.relationship_id,n.created_at,n.dedupe_key,
             (row_number() over (partition by k.kind,n.relationship_id order by n.created_at desc,n.id)-1)
               / case when n.kind in ('pain_reported','checkin_pain','booking_moved','booking_cancelled','group_asked') then 1 else 50 end as batch
      from notifications n join coach_trainees t on t.id=n.relationship_id
      cross join lateral (select case when n.kind in ('workout_completed','workout_partial') then 'workout_finished' else n.kind end as kind) k
      where n.read_at is null and (n.snoozed_until is null or n.snoozed_until<=now()) and n.recipient_id=t.coach_id and t.active
        and (n.kind not in ('workout_completed','workout_partial') or n.created_at>now()-interval '14 days')
        and n.kind in ('chat_message','exercise_note','workout_completed','workout_partial','pain_reported','checkin_pain','checkin_low_score','checkin_overdue','self_signup_ready','inactivity','health_declared','certificate_attached','cancellation_requested','booking_moved','booking_cancelled','group_asked')
        and (not $4::boolean or n.kind in ('pain_reported','checkin_pain'))
    ), candidates as materialized (
      select kind, relationship_id, max(created_at) as created_at,
             array_agg(id order by created_at desc,id) as ids,
             (array_agg(dedupe_key order by created_at desc,id))[1] as dedupe,
             null::date as ends,null::integer as remaining,
             case kind when 'pain_reported' then 0 when 'checkin_pain' then 0
                       when 'chat_message' then 1 when 'exercise_note' then 1 when 'checkin_low_score' then 1 when 'health_declared' then 1 when 'certificate_attached' then 1 when 'cancellation_requested' then 1 when 'booking_moved' then 2 when 'booking_cancelled' then 2 when 'group_asked' then 2 when 'self_signup_ready' then 3 when 'workout_finished' then 5 else 4 end as priority
      from ranked group by kind,relationship_id,batch
      union all
      select 'ending',m.relationship_id,null,
             case when n.read_at is null and n.id is not null then array[n.id] else '{}'::uuid[] end,
             null,m.ends_on,m.remaining_sessions,2
      from memberships m join coach_trainees t on t.id=m.relationship_id
      left join notifications n on n.recipient_id=t.coach_id and n.relationship_id=m.relationship_id
        and n.kind='membership_renewal_due'
        and n.dedupe_key='membership-due:'||m.id||':'||m.ends_on
      where not $4::boolean and m.status='active' and t.active
        and (n.id is null or (n.read_at is null and (n.snoozed_until is null or n.snoozed_until<=now())))
        and (n.id is not null or m.ends_on <= $1::date+14 or m.remaining_sessions<=2)
        -- Put off in the list of who to contact.
        and not exists (select from notifications x where x.recipient_id=t.coach_id and x.relationship_id=m.relationship_id
          and x.kind='contact_later' and x.dedupe_key='contact:ending' and x.snoozed_until>now())
    ), parted as (
      select *,case kind when 'chat_message' then 'messages' when 'ending' then 'ending' when 'workout_finished' then 'workouts' else 'care' end as part from candidates
    ), counted as (
      select *,count(*) over(partition by part)::int as total,(count(*) filter(where priority=0) over())::int as urgent,
        row_number() over(partition by part order by priority,created_at desc nulls last,ends,relationship_id,ids) as place
      from parted
    ), visible as (
      -- A page after the last one is the last one, in each list by itself.
      select * from counted where (place-1)/$2::bigint=least($3::bigint/$2::bigint,(total-1)/$2::bigint)
    )
    select v.part,v.kind,v.relationship_id,v.ids,v.dedupe,v.created_at,v.total,v.urgent,v.ends::text,v.remaining,
           coalesce(p.display_name,'מתאמנת') as who,coalesce(r.notes,ck.pain_notes) as notes,c.id as calendar,
           case when c.id is not null then ${workoutName("a","c")} end as workout,
           v.kind='booking_moved' and exists(select from calendar_workouts w where w.relationship_id=v.relationship_id and w.id::text=split_part(v.dedupe,':',2)
             and w.move_state='waiting' and w.state='planned' and w.scheduled_at>now()) as waiting,xn.exercise_name as exercise,
           case when v.kind='chat_message' then (select left(m.body,120) from chat_messages m where m.relationship_id=v.relationship_id
             and m.sender_id<>t.coach_id order by m.created_at desc,m.id desc limit 1) else left(xn.body,120) end as message
    from visible v join coach_trainees t on t.id=v.relationship_id
    left join profiles p on p.id=t.trainee_id
    left join pain_reports r on v.kind='pain_reported' and r.relationship_id=v.relationship_id
       and r.id::text=split_part(v.dedupe,':',2)
    left join exercise_notes xn on v.kind='exercise_note' and xn.relationship_id=v.relationship_id and xn.id::text=split_part(v.dedupe,':',2)
    left join checkins ck on v.kind='checkin_pain' and ck.relationship_id=v.relationship_id and ck.id::text=split_part(v.dedupe,':',2)
    left join workout_sessions ws on v.kind='workout_finished' and ws.relationship_id=v.relationship_id and ws.id::text=v.dedupe
    left join calendar_workouts c on c.id=coalesce(r.calendar_workout_id,ws.calendar_workout_id)
    left join program_assignments a on a.id=c.assignment_id
    order by v.priority,v.created_at desc nulls last,v.ends,v.relationship_id,v.ids`,
    [localDate(new Date()),dashboardSize,(page-1)*dashboardSize,urgentOnly]);
  const items=rows.map((n):QueueItem&{part:QueuePart}=>{
    const rel=n.relationship_id, profile="/coach/clients/"+rel;
    const base={part:n.part,key:[n.kind,rel,n.ids[0]].join(":"),relationshipId:rel,who:n.who,notificationIds:n.ids,
      urgent:false,when:n.created_at?.toISOString()};
    const said=ALERTS[n.waiting?"move_waiting":n.kind]?.(rel,n.dedupe), go={href:said?.step[0]??profile,action:said?.step[1]??""};
    const workoutHref=n.calendar&&profile+"?tab=training&workout="+n.calendar+"#record", many=n.ids.length;
    const pain=n.notes?{notes:n.notes,about:n.workout,workoutHref}:undefined;
    switch(n.kind) {
      case "chat_message": return {...base,kind:"message",what:(many>1?`${many} הודעות חדשות: `:"הודעה חדשה: ")+(n.message?`״${n.message}״`:""),
        href:"/coach/messages/"+rel,action:"לתשובה"};
      case "exercise_note": return {...base,kind:"note",what:(many>1?`${many} הערות על תרגילים, האחרונה על ${n.exercise}: `:`הערה על ${n.exercise}: `)+`״${n.message}״`,
        ...(many>1?{href:profile+"?tab=tracking#cpv-w",action:"להערות"}:go)};
      case "workout_finished": return {...base,kind:"workout",what:many>1?`סיום ${many} אימונים, האחרון: ${n.workout??"אימון"}`:`סיום אימון: ${n.workout??"אימון"}`,
        href:workoutHref??profile+"?tab=training",action:"מה בוצע"};
      case "pain_reported": return {...base,pain,kind:"pain",urgent:true,what:"דיווח כאב: "+(n.notes??"פרטים בדיווח"),...go};
      case "checkin_pain": return {...base,pain,kind:"pain",urgent:true,what:said!.text+(n.notes?": "+n.notes:""),...go};
      case "checkin_low_score": return {...base,kind:"checkin_low",what:said!.text,...go};
      case "health_declared": case "certificate_attached": return {...base,kind:"health_clearance",what:said!.text,...go};
      case "cancellation_requested": return {...base,kind:"cancellation",what:said!.text,...go};
      // A request is answered in the calendar, so it cannot be marked as done here.
      case "booking_moved": case "booking_cancelled": return {...base,kind:"booking",what:said!.text,...go,...(n.waiting?{answer:true}:{})};
      case "group_asked": return {...base,kind:"booking",what:said!.text,...go,answer:true};
      case "self_signup_ready": return {...base,kind:"new_signup",what:"נרשמה בעצמה והשלימה את שאלון ההיכרות · ממתינה לבחירת מסלול",
        href:profile+"?tab=membership",action:"לבחירת מסלול"};
      case "inactivity": return {...base,kind:"inactivity",what:"ללא פעילות בתקופת המעקב",
        href:profile+"?tab=training",action:"להיסטוריית האימונים"};
      case "ending": return {...base,kind:"membership_ending",what:[
        n.ids.length ? "תזכורת לחידוש המסגרת" : "",
        n.ends ? "המסגרת מסתיימת ב-"+formatShortDate(n.ends) : "",
        n.remaining!==null ? "נותרו "+n.remaining+" אימונים" : "",
      ].filter(Boolean).join(" · "),href:profile+"?tab=membership",action:"למסגרת"};
      default: return {...base,kind:"checkin_overdue",what:"שאלון המעקב לא מולא במועד",href:"/coach/messages/"+rel,action:"לשליחת הודעה"};
    }
  });
  const list=(part:QueuePart)=>({items:items.filter(q=>q.part===part),total:rows.find(r=>r.part===part)?.total??0});
  return {care:list("care"),workouts:list("workouts"),messages:list("messages"),ending:list("ending"),urgent:rows[0]?.urgent??0};
}

export type HandledItem = { ids: string[]; who: string; what: string };
const handledWords: Record<string,string> = {
  exercise_note:"הערה על תרגיל",pain_reported:"דיווח כאב",checkin_pain:"כאב בשאלון",checkin_low_score:"ציון נמוך בשאלון",checkin_overdue:"שאלון שלא מולא",
  self_signup_ready:"הרשמה עצמית",inactivity:"ללא פעילות",health_declared:"הצהרת בריאות",certificate_attached:"אישור רפואי",
  booking_moved:"שינוי מועד",booking_cancelled:"ביטול אימון",workout_completed:"סיום אימון",workout_partial:"סיום אימון",membership_renewal_due:"חידוש מסגרת",cancellation_requested:"בקשת סיום",
};

/** What was marked as handled or put off today, so that a mistake can be undone later as well. */
export async function handledToday(client: PoolClient): Promise<(HandledItem & { later: boolean })[]> {
  const today=localDate(new Date());
  const {rows}=await client.query<{ids:string[];who:string;kind:string;later:boolean}>(`
    select (array_agg(n.id order by n.id))[1:50] as ids,coalesce(p.display_name,'מתאמנת') as who,min(n.kind) as kind,n.read_at is null as later
    from notifications n join coach_trainees t on t.id=n.relationship_id and t.active and t.coach_id=n.recipient_id
    left join profiles p on p.id=t.trainee_id
    where n.kind=any($1::text[]) and (n.read_at>=$2 or (n.read_at is null and n.snoozed_until>now()))
    group by n.relationship_id,p.display_name,n.kind,n.read_at,n.snoozed_until
    order by coalesce(n.read_at,n.snoozed_until) desc limit 30`,[Object.keys(handledWords),localRangeToUtc(today,today).from]);
  return rows.map(r=>({ids:r.ids,who:r.who,what:handledWords[r.kind],later:r.later}));
}

/** What no single alert says: new people from the site, invitations that ran out, and trainees who miss something only the coach can give. */
export async function openEnds(client: PoolClient, owner: boolean, active: number) {
  const nothing={rows:[]};
  const [{rows:[r]},{rows:[newLeads]},{rows:[requests]},{rows:signups},facts]=await Promise.all([client.query<{pending:number;expired:number;booked:boolean;program:boolean;invited:boolean}>(`
    select exists(select from calendar_workouts c join coach_trainees t on t.id=c.relationship_id where t.coach_id=auth.uid()) as booked,
      exists(select from programs p where p.coach_id=auth.uid()) as program,
      exists(select from coach_trainees t where t.coach_id=auth.uid()) or exists(select from or_private.my_invitations()) as invited,
      (select count(*)::int from or_private.my_invitations()) as pending,
      (select count(*)::int from or_private.my_invitations() i where i.expires_at<=now() and i.expires_at>now()-interval '30 days') as expired`),
    owner?client.query<{n:number}>("select (landing_leads_v1('new',0,1)->>'total')::int as n"):nothing,
    owner?client.query<{n:number}>("select or_private.open_privacy_requests() as n"):nothing,
    client.query<{id:string}>("select relationship_id as id from notifications where kind='self_signup_ready' and read_at is null and (snoozed_until is null or snoozed_until<=now()) and recipient_id=auth.uid()"),
    // The same facts and the same rule as in the client list and the reports.
    active>0&&active<=AT_ONCE?contactFacts(client):null]);
  const leads=newLeads?.n??0,privacy=requests?.n??0,signed=new Set(signups.map(x=>x.id));
  // Here only a line leads to the contact list, without what this page already says by itself.
  const contact=owner&&facts?contactsNow(facts).filter(c=>c.reasons.some(r=>!["message","ending","checkin","setup"].includes(r.rule))).length:0;
  const missing=facts?facts.people.map(p=>situationOf(p,facts,owner)).filter(x=>needsCoach(x)&&x.key in MISSING&&!(x.key==="membership"&&signed.has(x.id)))
    .sort((a,b)=>Object.keys(MISSING).indexOf(a.key)-Object.keys(MISSING).indexOf(b.key)||a.name.localeCompare(b.name,"he")):[];
  return {leads,privacy,contact,pending:r.pending,expired:r.expired,missing:missing.length,names:missing.slice(0,3).map(x=>({id:x.id,name:x.name,what:MISSING[x.key],href:x.href??"/coach/clients/"+x.id})),
    /** The first steps, until the first workout is planned. */
    start:r.booked?null:{program:r.program,invited:r.invited}};
}
/** The situations of the list that the home page names, the first one first. */
const MISSING: Record<string,string> = {membership:"אין מסגרת ל",program:"אין תוכנית אימון ל",unbooked:"לא נקבע אימון הבא ל"};

export async function todayAgenda(client:PoolClient,page:number) {
  const today=localDate(new Date());
  const r=localRangeToUtc(today,today);
  type Event={id:string;at:Date;title:string;kind:"individual"|"group";state:string;rel:string|null;alone:boolean;total:number};
  // Each participant of a group has a workout of her own, so this counts people and not meetings.
  const {rows:[{people}]}=await client.query<{people:number}>(`select count(distinct relationship_id)::int as people from calendar_workouts
    where scheduled_at >= $1 and scheduled_at < $2 and state<>'cancelled'`,[r.from,r.to]);
  const {rows}=await client.query<Event>(`
    with events as materialized (
      select id,scheduled_at,relationship_id as rel,state,'individual' as kind,null::text as label,kind='self' as alone
      from calendar_workouts where scheduled_at >= $1 and scheduled_at < $2 and state<>'cancelled'
        and not exists(select 1 from group_session_participants gp where gp.calendar_workout_id=calendar_workouts.id and gp.removed_at is null)
      union all
      select id,scheduled_at,null,state,'group',label,false
      from group_sessions where scheduled_at >= $1 and scheduled_at < $2 and state='planned'
    ), visible as (
      select *,count(*) over()::int as total from events
      order by scheduled_at<now()-interval '90 minutes',scheduled_at,kind,id
      limit $3::bigint offset least($4::bigint,(select greatest(0,(count(*)-1)/$3)*$3 from events))
    )
    select v.id,v.scheduled_at as at,v.rel,v.state,v.kind,v.alone,v.total,coalesce(v.label,p.display_name,'מתאמנת') as title
    from visible v left join coach_trainees t on t.id=v.rel left join profiles p on p.id=t.trainee_id
    order by v.scheduled_at<now()-interval '90 minutes',v.scheduled_at,v.kind,v.id`,[r.from,r.to,dashboardSize,(page-1)*dashboardSize]);
  return {people,total:rows[0]?.total??0,items:rows.map(e=>({...e,at:e.at.toISOString(),href:e.rel?
    "/coach/clients/"+e.rel+"?tab=training"+(["in_progress","completed","partial"].includes(e.state)?"&workout="+e.id+"#record":""):"/coach/calendar?group="+e.id}))};
}

export async function weekSnapshot(clients?: Client[], sharedClient?: PoolClient, activeCount?: number) {
  const session = await getSession();
  const w = weekRange();
  if (!session) {
    return {
      planned: 0,
      completed: 0,
      partial: 0,
      active: 0,
      checkinsOpen: 0,
      days: w.days.map((date) => ({ date, planned: 0, completed: 0, partial: 0, isToday: date === w.today, isPast: date < w.today })),
    };
  }
  return withDb(sharedClient, async (client) => {
    const r = localRangeToUtc(w.start, w.end);
    const { rows: calAgg } = await client.query<{ day: string; state: string; cnt: number }>(
      `select to_char(scheduled_at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD') as day, state, count(*)::int as cnt
       from calendar_workouts
       where scheduled_at >= $1 and scheduled_at < $2 and state <> 'cancelled'
       group by 1, 2`,
      [r.from, r.to],
    );
    const { rows: countRows } = await client.query<{ count: string }>(
      "select count(*) from checkins where status <> $1",
      ["submitted"],
    );
    const checkinsOpen = Number(countRows[0]?.count ?? 0);
    const byDay = new Map<string, { planned: number; completed: number; partial: number }>();
    let planned = 0, completed = 0, partial = 0;
    for (const row of calAgg) {
      if (!w.days.includes(row.day)) continue;
      const cur = byDay.get(row.day) ?? { planned: 0, completed: 0, partial: 0 };
      cur.planned += row.cnt;
      planned += row.cnt;
      if (row.state === "completed") { cur.completed += row.cnt; completed += row.cnt; }
      else if (row.state === "partial") { cur.partial += row.cnt; partial += row.cnt; }
      byDay.set(row.day, cur);
    }
    const days = w.days.map((date) => {
      const cur = byDay.get(date) ?? { planned: 0, completed: 0, partial: 0 };
      return { date, planned: cur.planned, completed: cur.completed, partial: cur.partial, isToday: date === w.today, isPast: date < w.today };
    });
    const active = activeCount ?? (clients ? clients.filter((c) => c.active).length : Number((await client.query<{ count: string }>("select count(*) from coach_trainees where active")).rows[0]?.count ?? 0));
    return { planned, completed, partial, active, checkinsOpen, days };
  });
}
