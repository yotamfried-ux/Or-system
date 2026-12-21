-- A saved proposal is never a program version. Only a reviewed snapshot
-- can be published, and both operations are serialized on the same ID.
alter table public.template_tags add constraint template_category_v2
  check(category in ('נשים','גברים','Full Body','Upper/Lower','Push/Pull/Legs','היפרטרופיה','כוח','מתחילים','אימון ביתי','חדר כושר')) not valid;
alter table public.template_tags validate constraint template_category_v2;
alter table public.template_tags drop constraint template_tags_category_check;

create table or_private.training_drafts(
  id uuid primary key,
  coach uuid not null references public.profiles(id),
  name text not null check(char_length(btrim(name)) between 1 and 160),
  audience text not null check(audience in ('אישה','גבר')),
  category text not null check(category in ('נשים','גברים','Full Body','Upper/Lower','Push/Pull/Legs','היפרטרופיה','כוח','מתחילים','אימון ביתי','חדר כושר')),
  revision integer not null check(revision>0),
  workouts jsonb not null check(jsonb_typeof(workouts)='array' and octet_length(workouts::text)<=524288),
  updated_at timestamptz not null default clock_timestamp(),
  approved_at timestamptz,
  approved_by uuid references public.profiles(id),
  check ((approved_at is null)=(approved_by is null))
);
alter table or_private.training_drafts enable row level security;
revoke all on or_private.training_drafts from public,anon,authenticated,service_role;
create index training_draft_owner on or_private.training_drafts(coach,updated_at desc,id) where approved_at is null;

create function or_private.protect_template_id()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('training_draft:'||new.id,0));
  if exists(select from or_private.training_drafts where id=new.id and approved_at is null) then
    raise sqlstate '42501' using message='template_review_required';
  end if;
  return new;
end $$;
revoke all on function or_private.protect_template_id() from public,anon,authenticated,service_role;
create trigger protect_template_id before insert on public.programs for each row execute function or_private.protect_template_id();

create function or_private.save_training_draft(p_id uuid,p_expected integer,p_name text,p_workouts jsonb,p_who text,p_kind text)
returns int language plpgsql security definer set search_path='' as $$
declare next_rev int; body jsonb;
begin
  if not coalesce(or_private.is_coach(),false) then raise sqlstate '42501' using message='coach_required'; end if;
  perform or_private.consume_rate('save_training_draft',60);
  perform pg_advisory_xact_lock(hashtextextended('training_draft:'||p_id,0));
  if exists(select from public.programs where id=p_id) then raise sqlstate '40001' using message='stale_revision'; end if;
  body:=or_private.snapshot_program_recipe(p_workouts,auth.uid());
  if p_expected=0 then
    insert into or_private.training_drafts(id,coach,name,workouts,audience,category,revision)
      values(p_id,auth.uid(),btrim(p_name),body,p_who,p_kind,1)
      on conflict do nothing returning revision into next_rev;
  else
    update or_private.training_drafts set name=btrim(p_name),workouts=body,updated_at=clock_timestamp(),revision=revision+1
      where id=p_id and coach=auth.uid() and approved_at is null and revision=p_expected
      returning revision into next_rev;
  end if;
  if next_rev is null then raise sqlstate '40001' using message='stale_revision'; end if;
  perform or_private.audit_details(auth.uid(),'training_draft_saved',p_id,jsonb_build_object('revision',next_rev));
  return next_rev;
end $$;

create function or_private.training_draft_page(p_id uuid,p_offset int)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not coalesce(or_private.is_coach(),false) then raise sqlstate '42501' using message='coach_required'; end if;
  if p_id is not null then
    return (select to_jsonb(d)-'coach' from or_private.training_drafts d where id=p_id and coach=auth.uid() and approved_at is null);
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(d) order by updated_at desc,id),'[]') from (
    select id,name,revision,updated_at from or_private.training_drafts where coach=auth.uid() and approved_at is null
    order by updated_at desc,id limit 21 offset greatest(0,p_offset)) d);
end $$;

create function or_private.publish_training_draft(p_id uuid,p_revision int,p_approved boolean)
returns void language plpgsql security definer set search_path='' as $$
declare d or_private.training_drafts; published public.program_versions;
begin
  if p_approved is not true or not coalesce(or_private.is_coach(),false) then
    raise sqlstate '42501' using message='template_review_required';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('training_draft:'||p_id,0));
  update or_private.training_drafts set approved_at=clock_timestamp(),approved_by=auth.uid()
    where id=p_id and coach=auth.uid() and revision=p_revision and approved_at is null returning * into d;
  if not found then raise sqlstate '40001' using message='stale_revision'; end if;
  published:=or_private.publish_program_v1(d.id,d.name,0,d.workouts);
  if published.workouts is distinct from d.workouts then
    raise sqlstate '40001' using message='exercise_changed_review_again';
  end if;
  perform or_private.tag_template(d.id,d.audience,d.category);
  perform or_private.audit_details(auth.uid(),'training_draft_approved',d.id,jsonb_build_object('revision',d.revision,'version',published.version));
end $$;

revoke all on function or_private.save_training_draft(uuid,int,text,jsonb,text,text),
  or_private.training_draft_page(uuid,int),or_private.publish_training_draft(uuid,int,boolean)
  from public,anon,service_role;
grant execute on function or_private.save_training_draft(uuid,int,text,jsonb,text,text),
  or_private.training_draft_page(uuid,int),or_private.publish_training_draft(uuid,int,boolean)
  to authenticated;
