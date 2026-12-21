-- LP03/04. Separate saved work from public rollback and bound history reads.
create or replace function or_private.restore_landing_version(p_request_id uuid, p_version integer, p_expected_state_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  src public.landing_versions; v public.landing_versions; st public.landing_state; d public.landing_drafts; next_version integer;
begin
  perform or_private.require_owner(false);
  if p_request_id is null or p_version is null then raise exception using errcode = '22023', message = 'invalid_landing_request'; end if;
  perform pg_advisory_xact_lock(hashtextextended('landing_publication', 0));
  select * into v from public.landing_versions where id = p_request_id;
  if found then
    if v.restored_from is distinct from p_version then
      raise exception using errcode = '23505', message = 'landing_request_conflict';
    end if;
    return or_private.landing_version_json(v);
  end if;
  select * into st from public.landing_state where id = 1 for update;
  if p_expected_state_revision is null or st.revision <> p_expected_state_revision then
    raise exception using errcode = '40001', message = 'stale_revision';
  end if;
  select * into src from public.landing_versions where version = p_version;
  if not found then raise exception using errcode = '42501', message = 'landing_version_unavailable'; end if;
  select * into d from public.landing_drafts where id = 1 for update;
  -- The latest published content can be replaced in the editor. An independent
  -- unpublished draft must survive even if the site was taken offline.
  if d.content = (select content from public.landing_versions order by version desc limit 1) then
    update public.landing_drafts set content = src.content, revision = revision + 1,
      updated_at = now(), updated_by = auth.uid() where id = 1 returning * into d;
  end if;
  select coalesce(max(version), 0) + 1 into next_version from public.landing_versions;
  insert into public.landing_versions(id, version, content, plans, content_sha256, draft_revision, restored_from, published_by)
    values (p_request_id, next_version, src.content, or_private.landing_plan_projection(src.content), src.content_sha256,
      case when d.content=src.content then d.revision else src.draft_revision end, src.version, auth.uid())
    returning * into v;
  update public.landing_state set live_version_id = v.id, revision = revision + 1, changed_at = now(), changed_by = auth.uid()
    where id = 1;
  perform or_private.audit('landing_restored', null, v.id);
  return or_private.landing_version_json(v);
end;
$$;

-- Only one selected snapshot and at most eleven summaries. The public
-- projection refreshes approved plan terms at publication, including restores.
create function or_private.landing_review(p_version integer, p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  d public.landing_drafts;
  st public.landing_state;
  live integer;
  selected jsonb;
  plans jsonb;
begin
  perform or_private.require_owner(false);
  if p_offset is null or p_offset<0 then raise exception using errcode='22023', message='invalid_offset'; end if;
  select * into d from public.landing_drafts where id=1;
  select * into st from public.landing_state where id=1;
  select version into live from public.landing_versions where id=st.live_version_id;
  if p_version is null then
    selected:=d.content;
  else
    select content into selected from public.landing_versions where version=p_version;
    if not found then raise exception using errcode='22023', message='landing_version_unavailable'; end if;
  end if;
  plans:=or_private.landing_plan_projection(selected);
  return jsonb_build_object(
    'draft',d.revision,'state',st.revision,'live',live,'content',selected,'plans',plans,
    'digest',encode(extensions.digest(convert_to(jsonb_build_array(selected,plans)::text,'UTF8'),'sha256'),'hex'),
    'items',coalesce((select jsonb_agg(to_jsonb(v) order by v.version desc) from (
      select version,published_at,restored_from,content->'hero'->>'title' title
      from public.landing_versions order by version desc limit 11 offset p_offset
    ) v),'[]'::jsonb));
end;
$$;

create function or_private.landing_transition(p_action text,p_request uuid,p_version integer,
  p_draft integer,p_state integer,p_digest text)
returns void language plpgsql security definer set search_path='' as $$
declare
  review jsonb;
  receipt jsonb;
begin
  perform or_private.require_owner(false);
  if p_request is null or p_action is null or p_action not in ('publish','restore','unpublish')
     or (p_action='restore') is distinct from (p_version is not null) then
    raise exception using errcode='22023', message='invalid_landing_request';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('landing_publication',0));
  perform 1 from public.landing_state where id=1 for update;
  perform 1 from public.landing_drafts where id=1 for update;
  review:=or_private.landing_review(p_version,0);
  if (review->>'draft')::integer is distinct from p_draft
    or (review->>'state')::integer is distinct from p_state
    or (review->>'digest') is distinct from p_digest then
    raise exception using errcode='40001',message='stale_revision';
  end if;
  if p_action='unpublish' then
    perform or_private.unpublish_landing(p_state);
    return;
  end if;
  if p_action='restore' then
    receipt:=or_private.restore_landing_version(p_request,p_version,p_state);
  else
    receipt:=or_private.publish_landing(p_request,p_draft);
  end if;
  if receipt->'content' is distinct from review->'content' or receipt->'plans' is distinct from review->'plans'
     or not exists(select from public.landing_state where id=1 and live_version_id=p_request) then
    raise exception using errcode='40001',message='stale_revision';
  end if;
end;
$$;

revoke all on function or_private.landing_transition(text,uuid,integer,integer,integer,text),
  or_private.landing_review(integer,integer) from public,anon;
grant execute on function or_private.landing_transition(text,uuid,integer,integer,integer,text),
  or_private.landing_review(integer,integer) to authenticated;
