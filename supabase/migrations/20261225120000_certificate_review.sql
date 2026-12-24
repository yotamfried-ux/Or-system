-- Who checks a medical certificate is the business owner's decision, so it is part of the medical policy and is off
-- until a policy that names the coach is approved. No policy is added or approved here, and a certificate handed in
-- under a policy without it stays closed to the coach, as its trainee was told.
alter table or_private.medical_policies add column coach_reviews boolean not null default false;

create function or_private.coach_reviews_certificate(c public.medical_clearances)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(or_private.is_relationship_coach(c.relationship_id),false) and exists(
    select from or_private.medical_policies p where p.version=c.submitted_policy_version and p.coach_reviews)
$$;
revoke all on function or_private.coach_reviews_certificate(public.medical_clearances) from public,anon,authenticated;

create function or_private.certificate_for_review(rel uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',c.id,'state',c.review_state,'issued',c.issued_on,'valid_until',c.valid_until,
      'latest',least((c.issued_on+make_interval(months=>p.renewal_interval_months))::date,c.physician_limit_on,
        case when not c.separate_renewal then (c.issued_on+make_interval(months=>p.certificate_max_age_months))::date end))
  from public.medical_clearances c join or_private.medical_policies p on p.version=c.submitted_policy_version
  where c.relationship_id=rel and or_private.coach_reviews_certificate(c)
  order by c.submitted_at desc,c.id desc limit 1
$$;

create function or_private.certificate_file(p_id uuid)
returns table(bucket_id text,object_name text) language plpgsql security definer set search_path='' as $$
declare c public.medical_clearances;
begin
  select * into c from public.medical_clearances where id=p_id;
  if not found or not or_private.coach_reviews_certificate(c) then
    raise exception using errcode='42501',message='relationship_unavailable';
  end if;
  perform or_private.consume_rate('media_download',90);
  perform or_private.audit('medical_document_viewed',c.relationship_id,c.id);
  return query select m.bucket_id,m.object_name from public.private_media m
    where m.id=c.media_id and m.kind='medical_document' and m.state='ready';
end;
$$;

create function or_private.decide_certificate(p_id uuid,p_approved boolean,p_valid_until date)
returns void language plpgsql security definer set search_path='' as $$
declare c public.medical_clearances;
begin
  select * into c from public.medical_clearances where id=p_id;
  if not found or not or_private.coach_reviews_certificate(c) then
    raise exception using errcode='42501',message='relationship_unavailable';
  end if;
  perform or_private.review_medical_clearance(p_id,p_approved,p_valid_until);
end;
$$;
revoke all on function or_private.certificate_for_review(uuid),or_private.certificate_file(uuid),
  or_private.decide_certificate(uuid,boolean,date) from public,anon;
grant execute on function or_private.certificate_for_review(uuid),or_private.certificate_file(uuid),
  or_private.decide_certificate(uuid,boolean,date) to authenticated;

-- The upload form says who will see the document, and whether an earlier one was refused.
create or replace function or_private.clearance_upload_context(rel uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  status jsonb;
  policy or_private.medical_policies;
  notice jsonb;
begin
  status:=or_private.health_status(rel);
  policy:=or_private.active_medical_policy();
  notice:=or_private.published_content('collection_notice','health');
  if policy.validity_basis is null or notice is null
    or status->>'state' not in ('clearance_required','clearance_expired')
    or not exists(select from public.health_declarations d
       where d.id=(status->>'declaration_id')::uuid and d.relationship_id=rel
       and d.content_version_id=or_private.active_content('health',null))
  then return null; end if;
  return jsonb_build_object('declaration',status->>'declaration_id','policy',policy.version,
    'notice',notice->>'id','today',or_private.today(),
    'months',policy.certificate_max_age_months,'coach',policy.coach_reviews,
    'rejected',coalesce((select c.review_state='rejected' from public.medical_clearances c
      where c.declaration_id=(status->>'declaration_id')::uuid order by c.submitted_at desc,c.id desc limit 1),false));
end;
$$;
