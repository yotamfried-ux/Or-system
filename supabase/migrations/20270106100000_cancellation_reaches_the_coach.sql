-- A trainee's request to end the membership was only written on the coach's card of that trainee.
-- It now waits on the home page and in the list of trainees, like every other request, until it is handled or withdrawn.
create function or_private.tell_cancellation() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.cancellation_requested_on is not null and new.status='active' then
    perform or_private.notify(r.coach_id,r.id,'cancellation_requested','cancellation:'||new.id||':'||new.revision)
      from public.coach_trainees r where r.id=new.relationship_id;
  else
    -- Withdrawn, or the membership has ended: there is nothing left to answer.
    update public.notifications set read_at=now() where relationship_id=new.relationship_id and kind='cancellation_requested'
      and split_part(dedupe_key,':',2)=new.id::text and read_at is null;
  end if;
  return null;
end $$;
revoke all on function or_private.tell_cancellation() from public,anon,authenticated,service_role;
create trigger membership_cancellation_told after update on public.memberships for each row
  when (old.cancellation_requested_on is distinct from new.cancellation_requested_on
    or (new.cancellation_requested_on is not null and old.status is distinct from new.status))
  execute function or_private.tell_cancellation();

-- Requests that are waiting already.
select or_private.notify(r.coach_id,r.id,'cancellation_requested','cancellation:'||m.id||':'||m.revision)
  from public.memberships m join public.coach_trainees r on r.id=m.relationship_id
  where m.cancellation_requested_on is not null and m.status='active';

do $do$
declare part text[]; before text; after text;
begin
  foreach part slice 1 in array array[
    ['situation_facts(uuid[])', $$'certificate_attached', 'chat_message'$$, $$'certificate_attached', 'cancellation_requested', 'chat_message'$$],
    -- A workout of today without an hour stands at the end of the day, and still counts from the moment it was done.
    ['contact_facts(uuid[])', $$'lastDone', (select max(timezone('Asia/Jerusalem', x.scheduled_at)::date) from$$, $$'lastDone', (select max(least(timezone('Asia/Jerusalem', x.scheduled_at)::date, today)) from$$],
    ['contact_facts(uuid[])', $$x.state in ('completed', 'partial') and x.scheduled_at <= now())$$, $$x.state in ('completed', 'partial'))$$]] loop
    before := pg_get_functiondef(('or_private.'||part[1])::regprocedure);
    after := replace(before, part[2], part[3]);
    if after = before then raise exception 'nothing to replace in %', part[1]; end if;
    execute after;
  end loop;
end $do$;
