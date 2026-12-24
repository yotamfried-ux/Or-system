-- Once the health declaration and the terms are published they are required from everyone: from new trainees when they
-- join, and from those who joined earlier before they start their next workout. Nothing is required before that.
-- A signed agreement stays valid when a later version of the same plan's terms is published.
create function or_private.agreed_terms(p_relationship_id uuid,p_terms_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  -- One signature covers every plan that has exactly the same terms, so a change of plan asks again only when they differ.
  select exists(select from public.consents s
    join public.content_versions signed on signed.id=s.content_version_id and signed.kind='terms'
    join public.content_versions wanted on wanted.id=p_terms_id and wanted.kind='terms'
    where s.relationship_id=p_relationship_id and signed.content=wanted.content)
$$;
revoke all on function or_private.agreed_terms(uuid,uuid) from public,anon,authenticated;

create or replace function or_private.signed_v2(m public.memberships)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from public.membership_policies p
    join public.content_versions c on c.id=p.terms_id
    where p.id=m.policy_id and p.approved_at<=now() and c.kind='terms' and c.tier=m.tier
      and c.approved_at<=now() and c.content->>'service_policy'='v2'
      and or_private.agreed_terms(m.relationship_id,c.id))
$$;

create function or_private.missing_documents(p_relationship_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  with plan as (
    select coalesce(
      (select m.tier from public.memberships m where m.relationship_id=p_relationship_id and m.status='active'),
      (select o.tier from public.onboarding o where o.relationship_id=p_relationship_id)) as tier
  )
  select jsonb_build_object(
    'health', or_private.active_content('health',null) is not null and not exists(
      select from public.health_declarations d where d.relationship_id=p_relationship_id and d.expires_on>or_private.today()),
    'terms', or_private.active_content('terms',plan.tier) is not null and not exists(
      select from public.consents s join public.content_versions c on c.id=s.content_version_id
      where s.relationship_id=p_relationship_id and c.kind='terms' and c.tier=plan.tier)
      and not or_private.agreed_terms(p_relationship_id,or_private.active_content('terms',plan.tier)))
  from plan
$$;
revoke all on function or_private.missing_documents(uuid) from public,anon,authenticated;

create function or_private.my_missing_documents(p_relationship_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not coalesce(or_private.is_relationship_trainee(p_relationship_id),false) then
    raise exception using errcode='42501',message='relationship_unavailable';
  end if;
  return or_private.missing_documents(p_relationship_id);
end;
$$;
revoke all on function or_private.my_missing_documents(uuid) from public,anon;
grant execute on function or_private.my_missing_documents(uuid) to authenticated;

-- Only the creation of a session is restricted, as before. A workout that is already open can always be finished.
create or replace function or_private.check_workout_health()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  missing jsonb:=or_private.missing_documents(new.relationship_id);
begin
  if (missing->>'health')::boolean or (missing->>'terms')::boolean then
    raise exception using errcode='PT409',message='documents_required';
  end if;
  if (or_private.active_medical_policy()).enforce_workout_start is true then
    perform 1 from public.coach_trainees where id=new.relationship_id and active for share;
    if not found or or_private.health_status(new.relationship_id)->>'state' is distinct from 'current' then
      raise exception using errcode='PT409',message='health_review_required';
    end if;
  end if;
  return new;
end;
$$;
