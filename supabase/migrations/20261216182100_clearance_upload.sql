-- Keep medical evidence separate from the progress gallery, including the
-- purpose of the notice acknowledged at collection. No policy is activated.
create or replace trigger media_collection_notice before insert on public.private_media
for each row when (new.kind <> 'medical_document')
execute function or_private.require_collection_notice('progress_media');
create trigger medical_document_notice before insert on public.private_media
for each row when (new.kind = 'medical_document')
execute function or_private.require_collection_notice('health');

create function or_private.clearance_upload_context(rel uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  status jsonb;
  policy or_private.medical_policies;
  notice jsonb;
begin
  status:=or_private.health_status(rel);
  policy:=or_private.active_medical_policy();
  notice:=or_private.published_content('collection_notice','health');
  if policy.version is null or notice is null
    or status->>'state' not in ('clearance_required','clearance_expired')
    or not exists(select from public.health_declarations d
       where d.id=(status->>'declaration_id')::uuid and d.relationship_id=rel
       and d.content_version_id=or_private.active_content('health',null))
  then return null; end if;
  return jsonb_build_object('declaration',status->>'declaration_id','policy',policy.version,
    'notice',notice->>'id','today',or_private.today(),
    'months',least(3,policy.certificate_max_age_months));
end;
$$;

-- Check the same eligibility under a relationship lock at reservation and at
-- completion. Ready media and a pending review are committed together.
create function or_private.clearance_upload(rel uuid,declaration uuid,policy integer,notice uuid,
  issued date,asset uuid,finish boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
  context jsonb;
  media public.private_media;
begin
  if or_private.is_relationship_trainee(rel) is not true then raise insufficient_privilege; end if;
  perform 1 from public.coach_trainees where id=rel and active for update;
  if not found then raise insufficient_privilege; end if;
  context:=or_private.clearance_upload_context(rel);
  if context is null or finish is null or asset is null
    or (context->>'declaration')::uuid is distinct from declaration
    or (context->>'policy')::integer is distinct from policy
    or (context->>'notice')::uuid is distinct from notice
    or or_private.pending_collection_notice('health') is not null then
    raise exception using errcode='PT409',message='clearance_context_changed';
  end if;
  if issued is null or not isfinite(issued) or issued>or_private.today()
     or (issued+make_interval(months=>(context->>'months')::integer))::date<=or_private.today() then
    raise exception using errcode='22023',message='invalid_clearance_date';
  end if;
  if not finish then
    perform or_private.reserve_private_media(asset,rel,'medical_document',null,null,false);
    return;
  end if;
  media:=or_private.lock_owned_media(asset);
  if media.relationship_id<>rel or media.kind<>'medical_document' or media.share_with_coach
    or media.state<>'reserved' or media.reserved_until<=now() then raise insufficient_privilege; end if;
  perform or_private.finalize_private_media(asset);
  perform or_private.submit_medical_clearance(rel,declaration,asset,issued);
end;
$$;
revoke all on function or_private.clearance_upload_context(uuid),
  or_private.clearance_upload(uuid,uuid,integer,uuid,date,uuid,boolean) from public,anon;
grant execute on function or_private.clearance_upload_context(uuid),
  or_private.clearance_upload(uuid,uuid,integer,uuid,date,uuid,boolean) to authenticated;
