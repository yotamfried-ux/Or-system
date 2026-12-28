-- What a trainee writes to Or about one exercise of a workout ("the last set was too heavy").
-- Or sees it on the home page, in the workout and in the trainee's progress, and answers with the note attached to her message.
-- Approved by the product owner on 2026-12-28 (docs/design/owner-feedback-2026-12-28.md).
create table public.exercise_notes (
  id uuid primary key default gen_random_uuid(),
  relationship_id uuid not null references public.coach_trainees(id) on delete restrict,
  operation_id uuid not null,
  session_id uuid not null,
  item_id uuid not null,
  -- The name at the time of writing: the exercise may still be replaced by another one in the same workout.
  exercise_name text not null,
  body text not null check (length(body) between 1 and 1000 and btrim(body) <> ''),
  created_at timestamptz not null default now(),
  unique (relationship_id, operation_id),
  unique (id, relationship_id),
  foreign key (session_id, item_id) references public.workout_items(session_id, id)
);
create index exercise_notes_history on public.exercise_notes(relationship_id, created_at desc, id desc);
create index exercise_notes_item on public.exercise_notes(session_id, item_id, created_at);
alter table public.exercise_notes enable row level security;
revoke all on public.exercise_notes from public, anon, authenticated, service_role;
grant select on public.exercise_notes to authenticated;
create policy exercise_notes_read on public.exercise_notes for select to authenticated using (or_private.can_access(relationship_id));
-- The same conditions as a message.
create trigger exercise_note_collection_notice before insert on public.exercise_notes for each row execute function or_private.require_collection_notice('chat');
create trigger exercise_note_service_entitlement before insert on public.exercise_notes for each row execute function or_private.require_service_entitlement();

-- Only the trainee, only in a workout of her own. Sending the same note again saves nothing twice.
create function or_private.write_exercise_note(p_operation_id uuid, p_session_id uuid, p_item_id uuid, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  relationship public.coach_trainees;
  v_name text;
  v_body text := btrim(p_body);
  saved public.exercise_notes;
begin
  select r.* into relationship from public.workout_sessions s join public.coach_trainees r on r.id = s.relationship_id
    where s.id = p_session_id and r.trainee_id = auth.uid() and or_private.can_access(r.id);
  if not found then raise exception using errcode = '42501', message = 'workout_unavailable'; end if;
  if p_operation_id is null or v_body is null or length(v_body) not between 1 and 1000 then
    raise exception using errcode = '22023', message = 'invalid_exercise_note';
  end if;
  select i.display_name into v_name from public.workout_items i where i.session_id = p_session_id and i.id = p_item_id;
  if not found then raise exception using errcode = '42501', message = 'workout_unavailable'; end if;
  perform or_private.consume_rate('exercise_note', 60);
  insert into public.exercise_notes(relationship_id, operation_id, session_id, item_id, exercise_name, body)
    values (relationship.id, p_operation_id, p_session_id, p_item_id, v_name, v_body)
    on conflict (relationship_id, operation_id) do nothing returning * into saved;
  if found then
    perform or_private.notify(relationship.coach_id, relationship.id, 'exercise_note', 'exercise-note:' || saved.id::text);
    return saved.id;
  end if;
  select * into saved from public.exercise_notes where relationship_id = relationship.id and operation_id = p_operation_id;
  if (saved.session_id, saved.item_id, saved.body) is distinct from (p_session_id, p_item_id, v_body) then
    raise exception using errcode = '23505', message = 'operation_already_used';
  end if;
  return saved.id;
end $$;
revoke all on function or_private.write_exercise_note(uuid, uuid, uuid, text) from public, anon, service_role;
grant execute on function or_private.write_exercise_note(uuid, uuid, uuid, text) to authenticated;

-- A message may point to a note, as it points to a workout or to an exercise.
alter table public.chat_mentions add column note_id uuid,
  add constraint chat_mentions_note_fkey foreign key (note_id, relationship_id) references public.exercise_notes(id, relationship_id) on delete cascade,
  drop constraint chat_mentions_kind_check, add constraint chat_mentions_kind_check check (kind in ('exercise', 'workout', 'note')),
  drop constraint chat_mentions_check, add constraint chat_mentions_check check (case kind
    when 'exercise' then exercise_id is not null and calendar_workout_id is null and note_id is null
    when 'workout' then exercise_id is null and calendar_workout_id is not null and note_id is null
    else exercise_id is null and calendar_workout_id is null and note_id is not null end);
create index chat_mentions_note_fk on public.chat_mentions(note_id) where note_id is not null;
drop policy chat_available_mentions on public.chat_mentions;
create policy chat_available_mentions on public.chat_mentions for select to authenticated using (or_private.can_access(relationship_id) and (
  (kind = 'exercise' and or_private.relationship_can_mention_exercise(relationship_id, exercise_id))
  or (kind = 'workout' and exists (select from public.calendar_workouts w where w.id = calendar_workout_id and w.relationship_id = chat_mentions.relationship_id))
  or kind = 'note'));

-- The newest definitions, with the note added.
CREATE OR REPLACE FUNCTION or_private.send_chat_message(p_relationship_id uuid, p_client_message_id uuid, p_body text, p_mentions jsonb)
 RETURNS chat_messages
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  actor uuid := auth.uid();
  relationship public.coach_trainees;
  sent public.chat_messages;
  requested_mention record;
  mention_target uuid;
  mention_kind text;
  normalized_body text := btrim(p_body);
begin
  select * into relationship from public.coach_trainees
    where id = p_relationship_id and or_private.can_access(id);
  if not found then raise exception 'relationship_unavailable' using errcode = '42501'; end if;
  if p_client_message_id is null or normalized_body is null or length(normalized_body) not between 1 and 4000
    or p_mentions is null or jsonb_typeof(p_mentions) <> 'array' or octet_length(p_mentions::text) > 4000
  then
    raise exception 'invalid_message' using errcode = '22023';
  end if;
  if jsonb_array_length(p_mentions) > 20 then
    raise exception 'too_many_mentions' using errcode = '22023';
  end if;
  perform or_private.consume_rate('send_chat', 90);

  insert into public.chat_messages(relationship_id,sender_id,client_message_id,body)
    values (p_relationship_id,actor,p_client_message_id,normalized_body)
    on conflict (relationship_id,sender_id,client_message_id) do nothing
    returning * into sent;
  if not found then
    select * into sent from public.chat_messages
    where relationship_id = p_relationship_id and sender_id = actor and client_message_id = p_client_message_id;
    if sent.body is distinct from normalized_body or not exists (
      select from or_private.chat_message_receipts where message_id = sent.id and mentions = p_mentions
    ) then
      raise exception 'message_id_already_used' using errcode = '23505';
    end if;
    return sent;
  end if;

  for requested_mention in select * from jsonb_array_elements(p_mentions) with ordinality as item(value,ordinal)
  loop
    if jsonb_typeof(requested_mention.value) <> 'object' then
      raise exception 'invalid_mention' using errcode = '22023';
    end if;
    if (requested_mention.value - array['kind','id']) <> '{}'::jsonb
      or jsonb_typeof(requested_mention.value->'kind') is distinct from 'string'
      or jsonb_typeof(requested_mention.value->'id') is distinct from 'string'
      or (requested_mention.value->>'id') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    then
      raise exception 'invalid_mention' using errcode = '22023';
    end if;
    mention_kind := requested_mention.value->>'kind';
    mention_target := (requested_mention.value->>'id')::uuid;
    case mention_kind
      when 'exercise' then
        if not or_private.relationship_can_mention_exercise(p_relationship_id,mention_target) then
          raise exception 'mention_unavailable' using errcode = '42501';
        end if;
        insert into public.chat_mentions(message_id,relationship_id,ordinal,kind,exercise_id)
          values (sent.id,p_relationship_id,requested_mention.ordinal,mention_kind,mention_target);
      when 'workout' then
        perform 1 from public.calendar_workouts where id = mention_target and relationship_id = p_relationship_id for key share;
        if not found then raise exception 'mention_unavailable' using errcode = '42501'; end if;
        insert into public.chat_mentions(message_id,relationship_id,ordinal,kind,calendar_workout_id)
          values (sent.id,p_relationship_id,requested_mention.ordinal,mention_kind,mention_target);
      when 'note' then
        perform 1 from public.exercise_notes where id = mention_target and relationship_id = p_relationship_id for key share;
        if not found then raise exception 'mention_unavailable' using errcode = '42501'; end if;
        insert into public.chat_mentions(message_id,relationship_id,ordinal,kind,note_id)
          values (sent.id,p_relationship_id,requested_mention.ordinal,mention_kind,mention_target);
        -- An answer to a note is what the coach was asked for, so the note no longer waits.
        update public.notifications set read_at = now()
          where recipient_id = actor and relationship_id = p_relationship_id and kind = 'exercise_note'
            and dedupe_key = 'exercise-note:' || mention_target::text and read_at is null;
      else
        raise exception 'invalid_mention' using errcode = '22023';
    end case;
  end loop;
  insert into or_private.chat_message_receipts(message_id,mentions) values (sent.id,p_mentions);
  perform or_private.notify(
    case when actor = relationship.coach_id then relationship.trainee_id else relationship.coach_id end,
    p_relationship_id,'chat_message','chat-message:' || sent.id::text
  );
  return sent;
end;
$$;

CREATE OR REPLACE FUNCTION or_private.situation_facts(p_only uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  today date := or_private.today();
begin
  if not or_private.is_coach() then raise exception using errcode = '42501', message = 'coach_required'; end if;
  return (select coalesce(jsonb_object_agg(r.id, jsonb_build_object(
      'form', exists (select from public.onboarding o where o.relationship_id = r.id and o.completed_at is not null),
      'tier', m.tier,
      'begins', case when m.starts_on > today then m.starts_on end,
      'booked', (select jsonb_build_object('at', c.scheduled_at, 'alone', c.kind = 'self') from public.calendar_workouts c
        where c.relationship_id = r.id and c.scheduled_at > now() and c.state in ('planned', 'in_progress') order by c.scheduled_at, c.id limit 1),
      'unsigned', m.id is not null and exists (select from jsonb_each_text(or_private.missing_documents(r.id)) d where d.value = 'true'),
      'certificate', coalesce((select h.clearance_required and h.expires_on > today
          and exists (select from or_private.shared_declarations s where s.declaration_id = h.id)
          and not exists (select from or_private.certificates f where f.declaration_id = h.id)
        from or_private.latest_declaration(r.id) h), false),
      'alerts', (select coalesce(jsonb_agg(jsonb_build_array(
          -- A moved workout that waits for an answer is a request, and not only news.
          case when n.kind = 'booking_moved' and exists (select from public.calendar_workouts w where w.relationship_id = r.id
            and w.id::text = split_part(n.dedupe_key, ':', 2) and w.move_state = 'waiting' and w.state = 'planned' and w.scheduled_at > now())
          then 'move_waiting' else n.kind end, n.dedupe_key) order by n.created_at desc, n.id), '[]') from public.notifications n
        where n.relationship_id = r.id and n.recipient_id = r.coach_id and n.read_at is null and (n.snoozed_until is null or n.snoozed_until <= now())
          and n.kind in ('pain_reported', 'checkin_pain', 'checkin_low_score', 'health_declared', 'certificate_attached', 'chat_message', 'exercise_note',
            'booking_moved', 'booking_cancelled', 'group_asked', 'checkin_overdue', 'inactivity')))), '{}')
    from public.coach_trainees r left join public.memberships m on m.relationship_id = r.id and m.status = 'active' and m.ends_on > today
    where r.active and r.coach_id = auth.uid() and (p_only is null or r.id = any(p_only)));
end $$;

CREATE OR REPLACE FUNCTION or_private.subject_access_payload(p_subject uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  with rel as (select id from public.coach_trainees where trainee_id = p_subject)
  select jsonb_build_object(
    'profile', (select jsonb_agg(jsonb_build_object('display_name', p.display_name, 'created_at', p.created_at)) from public.profiles p where p.id = p_subject),
    'onboarding', (select jsonb_agg(to_jsonb(o) - 'relationship_id' - 'revision') from public.onboarding o where o.relationship_id in (select id from rel)),
    'memberships', (select jsonb_agg(jsonb_build_object('tier', m.tier, 'status', m.status, 'starts_on', m.starts_on, 'ends_on', m.ends_on,
      'remaining_sessions', m.remaining_sessions, 'price_minor', m.price_minor, 'currency', m.currency)) from public.memberships m where m.relationship_id in (select id from rel)),
    'payments', (select jsonb_agg(jsonb_build_object('received_on', p.received_on, 'amount_minor', p.amount_minor, 'currency', p.currency,
      'method', p.method, 'reversed', p.reversed_at is not null)) from public.payment_records p where p.relationship_id in (select id from rel)),
    'charges', (select jsonb_agg(jsonb_build_object('period_from', c.period_from, 'period_to', c.period_to,
      'due_on', c.due_on, 'amount_minor', c.amount_minor, 'currency', c.currency, 'cancelled', c.cancelled_at is not null) order by c.due_on)
      from public.membership_charges c where c.relationship_id in (select id from rel)),
    'consents', (select jsonb_agg(jsonb_build_object('purpose', c.purpose, 'decision', c.decision, 'recorded_at', c.recorded_at)) from public.purpose_consents c where c.profile_id = p_subject),
    'terms_signatures', (select jsonb_agg(jsonb_build_object('content_version_id', c.content_version_id, 'signed_name', c.signed_name, 'signed_at', c.signed_at)) from public.consents c where c.relationship_id in (select id from rel)),
    'health_declarations', (select jsonb_agg(jsonb_build_object('signed_at', h.signed_at, 'expires_on', h.expires_on, 'answers', h.answers,
      'clearance_required', h.clearance_required)) from public.health_declarations h where h.relationship_id in (select id from rel)),
    'progress_metrics', (select jsonb_agg(to_jsonb(x) - 'relationship_id') from public.progress_metrics x where x.relationship_id in (select id from rel)),
    'protein_entries', (select jsonb_agg(to_jsonb(x) - 'relationship_id') from public.protein_entries x where x.relationship_id in (select id from rel)),
    'checkins', (select jsonb_agg(to_jsonb(x) - 'relationship_id' - 'schedule_id' - 'technique_media_id') from public.checkins x where x.relationship_id in (select id from rel)),
    'pain_reports', (select jsonb_agg(jsonb_build_object('notes', x.notes, 'created_at', x.created_at)) from public.pain_reports x where x.relationship_id in (select id from rel)),
    'exercise_notes', (select jsonb_agg(jsonb_build_object('exercise', x.exercise_name, 'note', x.body, 'created_at', x.created_at) order by x.created_at) from public.exercise_notes x where x.relationship_id in (select id from rel)),
    'workouts', (select jsonb_agg(jsonb_build_object('scheduled_at', c.scheduled_at, 'state', c.state)) from public.calendar_workouts c where c.relationship_id in (select id from rel)),
    'chat_messages', (select jsonb_agg(jsonb_build_object('from_me', m.sender_id = p_subject, 'body', m.body, 'created_at', m.created_at) order by m.created_at) from public.chat_messages m where m.relationship_id in (select id from rel)),
    'media_files', (select jsonb_agg(jsonb_build_object('kind', m.kind, 'state', m.state, 'photo_month', m.photo_month, 'photo_angle', m.photo_angle, 'created_at', m.created_at)) from public.private_media m where m.owner_id = p_subject),
    'privacy_requests', (select jsonb_agg(jsonb_build_object('kind', r.kind, 'state', r.state, 'created_at', r.created_at)) from public.privacy_requests r where r.requester_id = p_subject)
  )
$$;

-- One wording everywhere: a workout with Or is frontal, a workout alone is online.
CREATE OR REPLACE FUNCTION or_private.calendar_item_name(p_assignment_id uuid, p_workout_key text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select coalesce((select w ->> 'name' from public.program_assignments a
    join public.program_versions v on v.program_id = a.program_id and v.version = a.program_version
    cross join lateral jsonb_array_elements(v.workouts) w
    where a.id = p_assignment_id and w ->> 'key' = p_workout_key limit 1), case when p_assignment_id is null then 'אימון פרונטלי' else 'אימון' end)
$$;

CREATE OR REPLACE FUNCTION or_private.report_workouts(p_from date, p_to date)
 RETURNS TABLE(id uuid, relationship_id uuid, name text, on_date date, workout text, state text, done boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select c.id, c.relationship_id, coalesce(o.full_name, p.display_name), timezone('Asia/Jerusalem', c.scheduled_at)::date,
    coalesce((select w ->> 'name' from public.program_versions v, jsonb_array_elements(v.workouts) w
      where v.program_id = a.program_id and v.version = a.program_version and w ->> 'key' = c.workout_key limit 1), 'אימון ' || c.workout_key, 'אימון פרונטלי'),
    c.state, c.state in ('completed', 'partial')
  from public.calendar_workouts c
  join public.coach_trainees r on r.id = c.relationship_id
  join public.profiles p on p.id = r.trainee_id
  left join public.onboarding o on o.relationship_id = r.id
  left join public.program_assignments a on a.id = c.assignment_id
  where c.scheduled_at >= timezone('Asia/Jerusalem', p_from::timestamp) and c.scheduled_at < timezone('Asia/Jerusalem', (p_to + 1)::timestamp)
    and c.state <> 'cancelled' and (c.state in ('completed', 'partial') or c.scheduled_at < now())
$$;
