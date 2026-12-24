-- One follow-up rhythm for every trainee, by plan: a monthly questionnaire, and a weekly one as well on PREMIUM.
-- A personal schedule still wins, also when it is switched off.
create function or_private.set_followup_default(anchor_day date,local_hour time,enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
declare plan_tier text; schedule public.checkin_schedules;
begin
  foreach plan_tier in array array['basic','premium','personal','group'] loop
    schedule:=or_private.configure_checkin(null,plan_tier,case when plan_tier='premium' then 'weekly' else 'monthly' end,
      anchor_day,local_hour,'Asia/Jerusalem',enabled,48);
    update public.checkin_schedules set also_monthly=(plan_tier='premium') where id=schedule.id;
  end loop;
end $$;
revoke all on function or_private.set_followup_default(date,time,boolean) from public,anon,service_role;
grant execute on function or_private.set_followup_default(date,time,boolean) to authenticated;

-- Mailed invitations that were not used for three days and still have at least a day left. The address and the link
-- exist only in the delivered message. A newer invitation to the same address replaces the older one.
create function auth.due_invitation_reminders(p_limit integer)
returns table(id uuid,recipient_email text,link text)
language sql stable security definer set search_path='' as $$
  select i.id,o.recipient_email,substring(o.body_text from 'https?://[^[:space:]]+/auth/invitation#[^[:space:]]+')
  from or_private.invitations i
  join auth.email_outbox o on o.idempotency_key='invitation:'||i.id
  where i.accepted_by is null
    and i.created_at<=now()-interval '3 days' and i.expires_at>now()+interval '1 day'
    and o.status='sent' and coalesce(o.delivery_status,'') not in ('bounced','complained','failed')
    and not exists (select from or_private.invitations n
      where n.coach_id=i.coach_id and n.email_digest=i.email_digest and n.created_at>i.created_at)
    and not exists (select from auth.email_outbox r where r.idempotency_key='invitation-reminder:'||i.id)
  order by i.created_at limit greatest(1,least(p_limit,100))
$$;
revoke all on function auth.due_invitation_reminders(integer) from public,anon,authenticated,service_role;
grant execute on function auth.due_invitation_reminders(integer) to or_identity;
