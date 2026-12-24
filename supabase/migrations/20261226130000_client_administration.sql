-- Pending invitations, one message to several clients and a two-week questionnaire rhythm.

-- Cancelling ends the invitation now, so every existing check of expires_at refuses the link without further changes.
alter table or_private.invitations add column cancelled_at timestamptz;

-- The coach's own invitations that nobody used, the latest one for each address. The address itself exists only in the
-- message that was mailed (auth.email_outbox); an invitation whose mail was never queued has no address here.
create function or_private.my_invitations()
returns table(id uuid,email text,created_at timestamptz,expires_at timestamptz,returned boolean)
language sql stable security definer set search_path='' as $$
  select i.id,o.recipient_email,i.created_at,i.expires_at,
    coalesce(o.delivery_status in ('bounced','complained','failed') or o.status='dead_letter',false)
  from (
    select distinct on (n.email_digest) n.* from or_private.invitations n
    where n.coach_id=auth.uid() and (select or_private.is_coach())
    order by n.email_digest,n.created_at desc,n.id
  ) i
  left join auth.email_outbox o on o.idempotency_key='invitation:'||i.id
  where i.accepted_by is null and i.cancelled_at is null
    and not exists (
      select from public.coach_trainees r join auth.users u on u.id=r.trainee_id
      where r.coach_id=i.coach_id and r.active and extensions.digest(lower(u.email),'sha256')=i.email_digest
    )
  order by i.expires_at<=now(),i.created_at desc limit 100
$$;

-- Every unused link to the same address stops working, not only the latest one.
create function or_private.cancel_invitation(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare target or_private.invitations;
begin
  if not or_private.is_coach() then raise exception using errcode='42501',message='coach_required'; end if;
  select * into target from or_private.invitations where id=p_id and coach_id=auth.uid() for update;
  if not found then raise exception using errcode='42501',message='invitation_missing'; end if;
  if target.accepted_by is not null then raise exception using errcode='55000',message='invitation_accepted'; end if;
  if target.cancelled_at is not null then return; end if;
  update or_private.invitations set cancelled_at=clock_timestamp(),expires_at=least(expires_at,now())
    where coach_id=target.coach_id and email_digest=target.email_digest and accepted_by is null and cancelled_at is null;
  perform or_private.audit('invitation_cancelled',null,target.id);
end $$;

-- What the coach may already know about an address: her own, or that of a person she coaches now. Anything else is null,
-- also when the address belongs to another coach or to somebody else's client.
create function or_private.invitee_known(p_email text)
returns jsonb language sql stable security definer set search_path='' as $$
  select case when u.id=auth.uid() then '{"self":true}'::jsonb
    else jsonb_build_object('relationship',r.id,'name',p.display_name) end
  from auth.users u
  left join public.coach_trainees r on r.trainee_id=u.id and r.coach_id=auth.uid() and r.active
  left join public.profiles p on p.id=u.id
  where or_private.is_coach() and lower(u.email)=lower(btrim(p_email)) and (u.id=auth.uid() or r.id is not null)
  limit 1
$$;

-- One text, a private message in each conversation. Everything is saved or nothing is. The batch id makes a repeated
-- request safe: a conversation that already received this batch keeps its single message.
create function or_private.send_chat_to_many(p_batch uuid,p_relationships uuid[],p_body text)
returns integer language plpgsql security definer set search_path='' as $$
declare rel uuid; sent integer:=0;
begin
  if not or_private.is_coach() then raise exception using errcode='42501',message='coach_required'; end if;
  if p_batch is null or coalesce(cardinality(p_relationships),0) not between 1 and 60
    or array_position(p_relationships,null) is not null then
    raise exception using errcode='22023',message='invalid_recipients';
  end if;
  for rel in select distinct r from unnest(p_relationships) r order by r loop
    if not or_private.is_relationship_coach(rel) then
      raise exception using errcode='42501',message='recipient_unavailable';
    end if;
    perform or_private.send_chat_message(rel,md5(p_batch::text||':'||rel::text)::uuid,p_body,'[]');
    sent:=sent+1;
  end loop;
  return sent;
end $$;

-- R22: weekly, every two weeks or monthly. The weekly questionnaire stays part of PREMIUM and keeps its monthly companion.
create function or_private.set_followup_cadence(p_rel uuid,p_day date,p_hour time,p_cadence text,p_enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
declare schedule public.checkin_schedules;
begin
  if or_private.is_relationship_coach(p_rel) is not true or p_cadence is null
    or (p_cadence='weekly' and or_private.current_tier(p_rel) is distinct from 'premium') then
    raise insufficient_privilege using message='invalid_followup';
  end if;
  schedule:=or_private.configure_checkin(p_rel,null,p_cadence,p_day,p_hour,'Asia/Jerusalem',p_enabled,48);
  update public.checkin_schedules set also_monthly=(p_cadence='weekly') where id=schedule.id;
end $$;

create function or_private.set_followup_rhythm(p_day date,p_hour time,p_cadence text,p_enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
declare plan_tier text; schedule public.checkin_schedules;
begin
  if p_cadence is null or p_cadence not in ('fortnightly','monthly') then
    raise exception using errcode='22023',message='invalid_followup';
  end if;
  foreach plan_tier in array array['basic','premium','personal','group'] loop
    schedule:=or_private.configure_checkin(null,plan_tier,case when plan_tier='premium' then 'weekly' else p_cadence end,
      p_day,p_hour,'Asia/Jerusalem',p_enabled,48);
    update public.checkin_schedules set also_monthly=(plan_tier='premium') where id=schedule.id;
  end loop;
end $$;

revoke all on function or_private.my_invitations(),or_private.cancel_invitation(uuid),or_private.invitee_known(text),
  or_private.send_chat_to_many(uuid,uuid[],text),or_private.set_followup_cadence(uuid,date,time,text,boolean),
  or_private.set_followup_rhythm(date,time,text,boolean) from public,anon,service_role;
grant execute on function or_private.my_invitations(),or_private.cancel_invitation(uuid),or_private.invitee_known(text),
  or_private.send_chat_to_many(uuid,uuid[],text),or_private.set_followup_cadence(uuid,date,time,text,boolean),
  or_private.set_followup_rhythm(date,time,text,boolean) to authenticated;
