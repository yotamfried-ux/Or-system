-- OR-P1-06/07. No changes to historical agreements or policy activation.
alter table public.onboarding
 add column priorities text check(length(priorities)<=4000),
 add column success_criteria text check(length(success_criteria)<=4000),
 add column consistency text check(length(consistency)<=4000),
 add column body_focus text check(length(body_focus)<=4000),
 add column goal_choices text[] check(goal_choices <@ array['composition','weight','performance','habits']);

-- Private details follow the declaration, never the coach-visible onboarding record.
create table public.declaration_details (
 declaration_id uuid primary key references public.health_declarations(id) on delete cascade,
 limitations text check(length(limitations)<=4000),
 details text check(length(details)<=4000)
);
alter table public.declaration_details enable row level security;
grant select,insert on public.declaration_details to authenticated;
create policy declaration_owner on public.declaration_details to authenticated
 using (exists(select from public.health_declarations h where h.id=declaration_id and or_private.is_relationship_trainee(h.relationship_id)));

create table public.trainee_preferences (
 relationship_id uuid primary key references public.coach_trainees(id),
 welcome_seen boolean not null default false, tour_seen boolean not null default false,
 arm text check(arm in ('right','left')), leg text check(leg in ('right','left'))
);
alter table public.trainee_preferences enable row level security;
grant select,insert,update on public.trainee_preferences to authenticated;
create policy preferences_owner on public.trainee_preferences to authenticated
 using(or_private.is_relationship_trainee(relationship_id));
create policy preferences_read on public.trainee_preferences for select to authenticated
 using(or_private.can_access(relationship_id));

-- Enforce entitlements even on direct function calls. The reservation function
-- already locks the relationship. Include pending slots to prevent races.
create function or_private.premium_video_limit() returns trigger
 language plpgsql security definer set search_path='' as $$
declare
 week_start timestamp := date_trunc('week', (now() at time zone 'Asia/Jerusalem') + interval '1 day') - interval '1 day';
begin
 if new.kind <> 'technique_video' then return new; end if;
 perform 1 from public.coach_trainees where id=new.relationship_id for update;
 if or_private.current_tier(new.relationship_id) is distinct from 'premium' then
   raise insufficient_privilege using message='premium_required';
 end if;
 if (select count(*) from public.private_media m where m.relationship_id=new.relationship_id
     and m.kind='technique_video' and m.id<>new.id
     and (m.uploaded_at >= week_start at time zone 'Asia/Jerusalem' or (m.state='reserved' and m.reserved_until>now()))) >=3 then
   raise sqlstate 'PT429' using message='weekly_video_limit';
 end if;
 return new;
end $$;
create trigger premium_video_reservation before insert on public.private_media
 for each row execute function or_private.premium_video_limit();
create trigger premium_video_ready before update of state on public.private_media
 for each row when (new.state='ready' and old.state='reserved') execute function or_private.premium_video_limit();

create function or_private.weekly_entitlement() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if new.scheduled_date-new.period_start=7 and or_private.current_tier(new.relationship_id) is distinct from 'premium' then
   if tg_op='INSERT' then return null; end if;
   if new.status='submitted' then raise insufficient_privilege using message='premium_required'; end if;
 end if;
 return new;
end $$;
create trigger weekly_only before insert or update of status on public.checkins
 for each row execute function or_private.weekly_entitlement();

alter table public.checkins add column outlook text check(length(outlook)<=2000),
 add column preparation text check(length(preparation)<=2000),
 add column protein_goal text check(length(protein_goal)<=2000),
 add column measurements jsonb check(or_private.valid_circumferences(measurements));

create or replace function or_private.save_onboarding(
  p_relationship_id uuid,p_expected_revision integer,p_patch jsonb,p_complete boolean
)
returns public.onboarding
language plpgsql security definer set search_path = ''
as $$
declare
  draft public.onboarding;
  existing public.onboarding;
  assigned_tier text;
begin
  if not coalesce(or_private.is_relationship_trainee(p_relationship_id),false) then
    raise exception using errcode = '42501', message = 'relationship_unavailable';
  end if;
  if p_expected_revision is null or p_expected_revision < 0 or p_complete is null
    or jsonb_typeof(p_patch) is distinct from 'object' or pg_column_size(p_patch)>32768 then
    raise exception using errcode = '22023', message = 'invalid_onboarding_input';
  end if;
  if exists (
    select 1 from jsonb_each(p_patch) e
    where e.key not in (
      'full_name','birth_date','age_years','email','phone','preferred_address','city','tier',
      'motivation','daily_routine','previous_experience','training_levels','workouts_per_week',
      'workout_minutes','training_location','equipment','goals','exercise_preferences','preferred_training_times','priorities','success_criteria','consistency','body_focus','goal_choices'
    )
    or (jsonb_typeof(e.value) <> 'null' and jsonb_typeof(e.value) <> case
      when e.key in ('age_years','workouts_per_week','workout_minutes') then 'number'
      when e.key in ('training_levels','equipment','goals','goal_choices') then 'array'
      else 'string' end)
  ) then
    raise exception using errcode = '22023', message = 'invalid_onboarding_input';
  end if;
  if exists (
    select 1 from jsonb_each(p_patch) e
    cross join lateral jsonb_array_elements(case when jsonb_typeof(e.value) = 'array' then e.value else '[]'::jsonb end) as option(item)
    where jsonb_typeof(option.item) <> 'string'
  ) then
    raise exception using errcode = '22023', message = 'invalid_onboarding_options';
  end if;

  perform 1 from public.coach_trainees r where r.id = p_relationship_id and r.active for update;
  if not found then raise exception using errcode = '42501', message = 'relationship_unavailable'; end if;

  select * into existing from public.onboarding o where o.relationship_id = p_relationship_id;
  if coalesce(existing.revision,0) <> p_expected_revision then
    raise exception using errcode = '40001', message = 'stale_onboarding_revision';
  end if;
  draft := jsonb_populate_record(existing,p_patch);
  draft.relationship_id := p_relationship_id;
  draft.revision := p_expected_revision + 1;
  draft.updated_at := now();
  draft.completed_at := existing.completed_at;
  draft.full_name := btrim(draft.full_name);

  select m.tier into assigned_tier from public.memberships m
  where m.relationship_id = p_relationship_id and m.status = 'active';

  if draft.birth_date > or_private.today() or draft.birth_date < (or_private.today() - interval '130 years')::date
    or (assigned_tier is not null and draft.tier is not null and draft.tier <> assigned_tier) then
    raise exception using errcode = '22023', message = 'invalid_onboarding_input';
  end if;

  if p_complete or existing.completed_at is not null then
    if draft.full_name is null or (draft.birth_date is null and draft.age_years is null)
      or draft.email is null or draft.phone is null or draft.preferred_address is null or draft.city is null
      or draft.tier is null or nullif(btrim(draft.motivation),'') is null
      or nullif(btrim(draft.daily_routine),'') is null or nullif(btrim(draft.previous_experience),'') is null
      or draft.training_levels is null or draft.workouts_per_week is null or draft.workout_minutes is null
      or draft.training_location is null or draft.goals is null then
      raise exception using errcode = '22023', message = 'onboarding_fields_required';
    end if;

    if p_complete and (
      not exists (
        select 1 from public.health_declarations h where h.relationship_id = p_relationship_id
          and h.expires_on > or_private.today()
          and h.content_version_id = or_private.active_content('health',null)
      ) or not exists (
        select 1 from public.consents c where c.relationship_id = p_relationship_id
          and c.content_version_id = or_private.active_content('terms',draft.tier)
      )
    ) then
      raise exception using errcode = '22023', message = 'onboarding_consents_required';
    end if;
    draft.completed_at := coalesce(existing.completed_at,now());
  end if;

  insert into public.onboarding select (draft).*
  on conflict (relationship_id) do update set
    revision = excluded.revision, full_name = excluded.full_name, birth_date = excluded.birth_date,
    age_years = excluded.age_years, email = excluded.email, phone = excluded.phone,
    preferred_address = excluded.preferred_address, city = excluded.city, tier = excluded.tier,
    motivation = excluded.motivation, daily_routine = excluded.daily_routine,
    previous_experience = excluded.previous_experience, training_levels = excluded.training_levels,
    workouts_per_week = excluded.workouts_per_week, workout_minutes = excluded.workout_minutes,
    training_location = excluded.training_location, equipment = excluded.equipment, goals = excluded.goals,
    exercise_preferences = excluded.exercise_preferences, preferred_training_times = excluded.preferred_training_times,
    priorities = excluded.priorities, success_criteria = excluded.success_criteria, consistency = excluded.consistency, body_focus = excluded.body_focus, goal_choices = excluded.goal_choices,
    updated_at = excluded.updated_at, completed_at = excluded.completed_at;
  return draft;
end;
$$;

create or replace function or_private.submit_checkin(p_checkin_id uuid, p_answers jsonb)
returns public.checkins language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  target public.checkins;
  relationship public.coach_trainees;
  weight numeric;
  steps numeric;
  protein numeric;
  mode text;
  pain_flag boolean;
  film_id uuid;
  digest bytea;
  ratings jsonb;
  previous_weight numeric;
  planned_count integer;
  completed_count integer;
  partial_count integer;
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or octet_length(p_answers::text) > 16000 then
    raise exception 'invalid_checkin_answers' using errcode = '22023';
  end if;
  digest := extensions.digest(p_answers::text, 'sha256');
  select * into target from public.checkins c
    where c.id = p_checkin_id and or_private.can_access(c.relationship_id) for update;
  select * into relationship from public.coach_trainees where id = target.relationship_id;
  if actor is null or relationship.trainee_id is distinct from actor then
    raise exception 'checkin_unavailable' using errcode = '42501';
  end if;
  if target.status = 'submitted' then
    if exists (select from or_private.checkin_receipts where checkin_id = target.id and request_digest = digest)
      then return target;
    end if;
    raise exception 'checkin_already_submitted' using errcode = '23505';
  end if;

  perform or_private.consume_rate('submit_checkin', 30);
  if (p_answers - array['weight_kg','average_steps','protein_grams','energy','sleep','load','recovery',
      'hunger','fullness','habits','pain','pain_notes','technique_media_id','worked','challenge','outlook','preparation','protein_goal','measurements']) <> '{}'::jsonb
    or jsonb_typeof(p_answers->'weight_kg') is distinct from 'number'
    or coalesce(jsonb_typeof(p_answers->'average_steps'),'null') not in ('number','null')
    or coalesce(jsonb_typeof(p_answers->'protein_grams'),'null') not in ('number','null')
    or jsonb_typeof(p_answers->'pain') is distinct from 'boolean'
    or coalesce(jsonb_typeof(p_answers->'pain_notes'),'null') not in ('string','null')
    or coalesce(jsonb_typeof(p_answers->'technique_media_id'),'null') not in ('string','null')
    or jsonb_typeof(p_answers->'worked') is distinct from 'string'
    or jsonb_typeof(p_answers->'challenge') is distinct from 'string'
    or length(p_answers->>'pain_notes') > 2000
    or length(btrim(p_answers->>'worked')) not between 1 and 2000
    or length(btrim(p_answers->>'challenge')) not between 1 and 2000
  then
    raise exception 'invalid_checkin_answers' using errcode = '22023';
  end if;
  if exists (
    select from unnest(array['energy','sleep','load','recovery','hunger','fullness','habits']) as scale(key)
    where jsonb_typeof(p_answers->scale.key) is distinct from 'number'
      or p_answers->>scale.key not in ('1','2','3','4','5')
  ) then
    raise exception 'invalid_checkin_scores' using errcode = '22023';
  end if;
  ratings := p_answers - array['weight_kg','average_steps','protein_grams','pain','pain_notes','technique_media_id','worked','challenge','outlook','preparation','protein_goal','measurements'];
  if (p_answers ? 'measurements' and (target.scheduled_date-target.period_start<28
      or not coalesce(or_private.valid_circumferences(p_answers->'measurements'),false)))
    or exists(select from jsonb_each(p_answers) e where e.key in ('outlook','preparation','protein_goal')
         and (jsonb_typeof(e.value)<>'string' or length(e.value#>>'{}')>2000))
    or (target.scheduled_date-target.period_start<>7 and (p_answers ? 'preparation' or p_answers ? 'protein_goal'))
  then raise exception 'invalid_checkin_answers' using errcode='22023'; end if;
  weight := (p_answers->>'weight_kg')::numeric;
  steps := (p_answers->>'average_steps')::numeric;
  protein := (p_answers->>'protein_grams')::numeric;
  pain_flag := (p_answers->>'pain')::boolean;
  if weight <= 0 or steps < 0 or protein < 0
    or (not pain_flag and nullif(btrim(p_answers->>'pain_notes'),'') is not null)
  then
    raise exception 'invalid_checkin_answers' using errcode = '22023';
  end if;

  mode := or_private.protein_mode(relationship.id);
  if mode = 'hidden' and protein is not null then
    raise exception 'protein_unavailable' using errcode = '22023';
  elsif mode in ('required','optional') and protein is null then
    select avg(p.grams) into protein from public.protein_entries p
    where p.relationship_id = relationship.id and p.consumed_on >= target.period_start and p.consumed_on < target.scheduled_date;
  end if;
  if mode = 'required' and protein is null then
    raise exception 'protein_required' using errcode = '22023';
  end if;

  if p_answers->>'technique_media_id' is not null then
    if (p_answers->>'technique_media_id') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      raise exception 'invalid_technique_media' using errcode = '22023';
    end if;
    if not (select s.technique_video_available from or_private.nutrition_settings(relationship.id) s) then
      raise exception 'technique_media_unavailable' using errcode = '42501';
    end if;
    film_id := (p_answers->>'technique_media_id')::uuid;
    perform 1 from public.private_media m
    where m.id = film_id and m.relationship_id = relationship.id and m.owner_id = actor
      and m.kind = 'technique_video' and m.state = 'ready' and m.share_with_coach
    for share;
    if not found then raise exception 'technique_media_unavailable' using errcode = '42501'; end if;
  end if;

  if steps is null then
    select avg(m.steps) into steps from public.progress_metrics m
    where m.relationship_id = relationship.id and m.measured_on >= target.period_start and m.measured_on < target.scheduled_date;
  end if;
  select source.weight_kg into previous_weight
  from (
    select m.weight_kg, m.measured_on as measured_date, 0 as source_priority
    from public.progress_metrics m where m.relationship_id = relationship.id and m.measured_on < target.scheduled_date
    union all
    select c.weight_kg, (c.submitted_at at time zone target.timezone)::date, 1
    from public.checkins c where c.relationship_id = relationship.id and c.status = 'submitted'
      and c.scheduled_at < target.scheduled_at and (c.submitted_at at time zone target.timezone)::date < target.scheduled_date
  ) source
  where source.weight_kg is not null
  order by source.measured_date desc, source.source_priority desc limit 1;

  select count(*) filter (where w.state <> 'cancelled'),
    count(*) filter (where w.state = 'completed'), count(*) filter (where w.state = 'partial')
  into planned_count, completed_count, partial_count
  from public.calendar_workouts w where w.relationship_id = relationship.id
    and w.scheduled_at >= (target.period_start::timestamp at time zone target.timezone)
    and w.scheduled_at < (target.scheduled_date::timestamp at time zone target.timezone);

  update public.checkins set status = 'submitted', submitted_at = now(), weight_kg = weight,
    previous_weight_kg = previous_weight, average_steps = steps, protein_grams = protein, scores = ratings,
    planned_workouts = planned_count, completed_workouts = completed_count, partial_workouts = partial_count,
    pain = pain_flag, pain_notes = nullif(btrim(p_answers->>'pain_notes'),''),
    outlook = p_answers->>'outlook', preparation=p_answers->>'preparation',
    protein_goal=p_answers->>'protein_goal', measurements=p_answers->'measurements',
    worked = btrim(p_answers->>'worked'), challenge = btrim(p_answers->>'challenge'), technique_media_id = film_id
  where id = target.id returning * into target;
  insert into or_private.checkin_receipts(checkin_id, request_digest) values (target.id, digest);
  if target.scheduled_date-target.period_start>=28 then
    perform or_private.record_progress_metrics(relationship.id,or_private.today(),weight,null,null,
      coalesce(p_answers->'measurements','{}'::jsonb),false);
  end if;
  perform or_private.audit('submit_checkin', relationship.id, target.id);

  perform or_private.notify(relationship.coach_id,relationship.id,'checkin_submitted','checkin-submitted:' || target.id::text);
  if exists (select from jsonb_each_text(ratings) rating where rating.value in ('1','2')) then
    perform or_private.notify(relationship.coach_id,relationship.id,'checkin_low_score','checkin-low-score:' || target.id::text,'attention');
  end if;
  if pain_flag then
    perform or_private.notify(relationship.coach_id,relationship.id,'checkin_pain','checkin-pain:' || target.id::text,'urgent');
  end if;
  return target;
end;
$$;

-- Metadata only. GCS payloads are private. Only the server can attest upload
-- or removal after the object API succeeds.
create function or_private.media_receipt(bucket text, object_key text, receipt jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
 if receipt is null then
   delete from storage.objects where bucket_id=bucket and name=object_key;
 elsif exists(select from public.private_media m where m.bucket_id=bucket and m.object_name=object_key
       and m.state='reserved' and m.reserved_until>now()) then
   insert into storage.objects(bucket_id,name,metadata) values(bucket,object_key,receipt);
 else
   raise insufficient_privilege using message='reservation_required';
 end if;
end $$;
revoke all on function or_private.media_receipt(text,text,jsonb) from public,anon,authenticated;
grant execute on function or_private.media_receipt(text,text,jsonb) to service_role;

create or replace function or_private.nutrition_settings(p_relationship_id uuid)
returns table(protein_mode text, daily_protein_target_grams numeric, technique_video_available boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(or_private.can_access(p_relationship_id), false) then
    raise insufficient_privilege using message = 'relationship_unavailable';
  end if;
  return query
  select mode.value,
    case when mode.value <> 'hidden' then p.daily_protein_target_grams end,
    coalesce(tier.value = 'premium', false)
  from (select or_private.protein_mode(p_relationship_id) as value) mode
  cross join (select or_private.current_tier(p_relationship_id) as value) tier
  left join public.nutrition_preferences p on p.relationship_id = p_relationship_id;
end;
$$;
