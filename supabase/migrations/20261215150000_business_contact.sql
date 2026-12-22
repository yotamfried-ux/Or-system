-- The owner must also coach this active relationship. Only the four
-- business-contact fields are writable. Account identity, declarations,
-- signatures, consent, answers and completion status remain untouched.
create function or_private.edit_contact(p_rel uuid,p_revision int,p_name text,p_email text,p_phone text,p_city text)
returns integer language plpgsql security definer set search_path='' as $$
declare next_revision int;
begin
  perform or_private.require_owner(false);
  perform 1 from public.coach_trainees where id=p_rel and active and coach_id=auth.uid() for share;
  if not found or not coalesce(or_private.is_relationship_coach(p_rel),false) then
    raise sqlstate '42501' using message='relationship_unavailable';
  end if;
  if nullif(btrim(p_name),'') is null then raise sqlstate '22023' using message='invalid_contact'; end if;
  update public.onboarding set full_name=btrim(p_name),email=nullif(btrim(p_email),''),
    phone=nullif(btrim(p_phone),''),city=nullif(btrim(p_city),''),
    updated_at=clock_timestamp(),revision=revision+1
    where relationship_id=p_rel and revision=p_revision
      and (completed_at is null or (nullif(btrim(p_email),'') is not null and nullif(btrim(p_phone),'') is not null and nullif(btrim(p_city),'') is not null))
    returning revision into next_revision;
  if not found then
    if exists(select from public.onboarding where relationship_id=p_rel and revision=p_revision) then
      raise sqlstate '22023' using message='invalid_contact';
    end if;
    raise sqlstate '40001' using message='stale_revision';
  end if;
  perform or_private.audit_details(auth.uid(),'customer_contact_changed',p_rel,jsonb_build_object('revision',next_revision));
  return next_revision;
exception when check_violation then raise sqlstate '22023' using message='invalid_contact';
end $$;

-- Read just one assigned customer. Never build the global roster or hydrate
-- unrelated membership histories when a customer opens a payment page.
create index booking_active_by_relationship on public.booking_restrictions(relationship_id,starts_at desc,id)
  where lifted_at is null;
create function or_private.customer_business_page(p_rel uuid,p_payment int,p_restriction int)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  perform or_private.require_owner(false);
  if not coalesce(or_private.is_relationship_coach(p_rel),false) then
    raise sqlstate '42501' using message='relationship_unavailable';
  end if;
  if p_payment is null or p_payment<0 or p_restriction is null or p_restriction<0 then
    raise sqlstate '22023' using message='invalid_page';
  end if;
  select jsonb_build_object(
    'payments',coalesce((select jsonb_agg(or_private.payment_json(p) order by p.received_on desc,p.id)
      from (select * from public.payment_records where relationship_id=p_rel
        order by received_on desc,id limit 21 offset p_payment) p),'[]'),
    'restrictions',coalesce((select jsonb_agg(to_jsonb(b) order by b.starts_at desc,b.id)
      from (select id,actions,reason,starts_at,ends_at from public.booking_restrictions
        where relationship_id=p_rel and lifted_at is null and (ends_at is null or ends_at>now())
        order by starts_at desc,id limit 21 offset p_restriction) b),'[]')
  ) into result;
  perform or_private.audit_details(auth.uid(),'customer_detail_viewed',p_rel,
     jsonb_build_object('payment_offset',p_payment,'restriction_offset',p_restriction));
  return result;
end $$;

revoke all on function or_private.edit_contact(uuid,int,text,text,text,text),
  or_private.customer_business_page(uuid,int,int) from public,anon,service_role;
grant execute on function or_private.edit_contact(uuid,int,text,text,text,text),
  or_private.customer_business_page(uuid,int,int) to authenticated;

-- Reasons stay separate from operational logs. Associate each with the
-- immutable cancellation receipt, without changing prior events.
create table or_private.membership_end_notes (
  event_id uuid primary key references public.membership_events(id),
  actor uuid not null references public.profiles(id),
  reason text not null check (length(btrim(reason)) between 1 and 500)
);
alter table or_private.membership_end_notes enable row level security;
revoke all on or_private.membership_end_notes from public,anon,authenticated,service_role;

create function or_private.finish_membership(p_rel uuid,p_member uuid,p_request uuid,p_revision int,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare receipt uuid;
begin
  perform or_private.require_owner(false);
  if not coalesce(or_private.is_relationship_coach(p_rel),false) or not exists(
    select from public.memberships where id=p_member and relationship_id=p_rel
  ) then raise sqlstate '42501' using message='relationship_unavailable'; end if;
  perform or_private.change_membership(p_member,p_request,p_revision,'cancel','{}');
  select id into strict receipt from public.membership_events
    where membership_id=p_member and request_id=p_request and kind='cancelled';
  insert into or_private.membership_end_notes values(receipt,auth.uid(),btrim(p_reason))
    on conflict(event_id) do nothing;
  if not exists(select from or_private.membership_end_notes
    where event_id=receipt and actor=auth.uid() and reason=btrim(p_reason))
  then raise sqlstate '23505' using message='request_conflict'; end if;
end $$;
revoke all on function or_private.finish_membership(uuid,uuid,uuid,int,text) from public,anon,service_role;
grant execute on function or_private.finish_membership(uuid,uuid,uuid,int,text) to authenticated;
