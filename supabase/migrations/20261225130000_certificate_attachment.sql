-- The client's declaration says that a "yes" needs a medical certificate issued within the last three months. The trainee
-- attaches it to the signed declaration and the trainee's own coach reads it. Nothing is approved, refused or blocked
-- here: what follows from a certificate, or from its absence, is not written in the client's document
-- (docs/runbooks/open-cloud-gaps.md, "Procedures missing from the client's document").
create table or_private.certificates (
  id uuid primary key,
  declaration_id uuid not null references public.health_declarations(id) on delete cascade,
  issued_on date not null check (isfinite(issued_on)),
  content_type text not null check (content_type in ('image/jpeg','image/png','application/pdf')),
  file bytea not null check (octet_length(file) between 16 and 10485760),
  added_at timestamptz not null default clock_timestamp()
);
create index certificates_declaration on or_private.certificates(declaration_id,added_at);
-- Pictures and PDFs are compressed already.
alter table or_private.certificates alter column file set storage external;
alter table or_private.certificates enable row level security;
revoke all on or_private.certificates from public,anon,authenticated;

create function or_private.latest_declaration(rel uuid)
returns public.health_declarations language sql stable security definer set search_path='' as $$
  select h from public.health_declarations h where h.relationship_id=rel order by h.signed_at desc,h.id desc limit 1
$$;
revoke all on function or_private.latest_declaration(uuid) from public,anon,authenticated;

create function or_private.attach_certificate(rel uuid,p_id uuid,p_issued date,p_type text,p_file bytea)
returns void language plpgsql security definer set search_path='' as $$
declare d public.health_declarations; saved or_private.certificates;
begin
  if or_private.is_relationship_trainee(rel) is not true then
    raise exception using errcode='42501',message='relationship_unavailable';
  end if;
  perform 1 from public.coach_trainees where id=rel and active for update;
  if not found then raise exception using errcode='42501',message='relationship_unavailable'; end if;
  select * into saved from or_private.certificates where id=p_id;
  if found then
    if saved.file=p_file and saved.issued_on=p_issued
      and exists(select from public.health_declarations h where h.id=saved.declaration_id and h.relationship_id=rel) then return; end if;
    raise exception using errcode='22023',message='invalid_certificate';
  end if;
  d:=or_private.latest_declaration(rel);
  if d.id is null or not d.clearance_required or d.expires_on<=or_private.today() then
    raise exception using errcode='PT409',message='certificate_not_needed';
  end if;
  if p_issued is null or not isfinite(p_issued) or p_issued>or_private.today()
    or (p_issued+interval '3 months')::date<or_private.today() then
    raise exception using errcode='22023',message='certificate_date';
  end if;
  if (select count(*) from or_private.certificates c where c.declaration_id=d.id)>=5 then
    raise exception using errcode='PT409',message='certificate_limit';
  end if;
  insert into or_private.certificates(id,declaration_id,issued_on,content_type,file) values(p_id,d.id,p_issued,p_type,p_file);
  -- The alert says only that there is something to read.
  perform or_private.notify(r.coach_id,r.id,'certificate_attached','certificate:'||p_id,'attention')
    from public.coach_trainees r where r.id=rel;
end;
$$;

-- For the trainee and the trainee's own coach: whether the latest declaration has a "yes", and what was attached to it.
-- The coach learns about the "yes" only from a declaration that is open to the coach.
create function or_private.certificate_state(rel uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare d public.health_declarations; mine boolean:=coalesce(or_private.is_relationship_trainee(rel),false);
begin
  if not mine and not coalesce(or_private.is_relationship_coach(rel),false) then
    raise exception using errcode='42501',message='relationship_unavailable';
  end if;
  d:=or_private.latest_declaration(rel);
  return jsonb_build_object(
    'needed',d.id is not null and d.clearance_required and d.expires_on>or_private.today()
      and (mine or exists(select from or_private.shared_declarations s where s.declaration_id=d.id)),
    'files',(select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'issued_on',c.issued_on,'added_at',c.added_at,
        'pdf',c.content_type='application/pdf') order by c.added_at,c.id),'[]')
      from or_private.certificates c where c.declaration_id=d.id));
end;
$$;

create function or_private.certificate_file(p_id uuid)
returns table(content_type text,file bytea) language sql stable security definer set search_path='' as $$
  select c.content_type,c.file from or_private.certificates c join public.health_declarations h on h.id=c.declaration_id
  where c.id=p_id and (or_private.is_relationship_trainee(h.relationship_id) or or_private.is_relationship_coach(h.relationship_id))
$$;

-- A trainee who attached the wrong file takes it out. Its bytes and the coach's unread alert go with it.
create function or_private.remove_certificate(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare rel uuid;
begin
  delete from or_private.certificates c using public.health_declarations h
    where c.id=p_id and h.id=c.declaration_id and or_private.is_relationship_trainee(h.relationship_id)
    returning h.relationship_id into rel;
  if rel is null then raise exception using errcode='42501',message='relationship_unavailable'; end if;
  update public.notifications set read_at=clock_timestamp()
    where relationship_id=rel and kind='certificate_attached' and dedupe_key='certificate:'||p_id and read_at is null;
end;
$$;
revoke all on function or_private.attach_certificate(uuid,uuid,date,text,bytea),or_private.certificate_state(uuid),
  or_private.certificate_file(uuid),or_private.remove_certificate(uuid) from public,anon;
grant execute on function or_private.attach_certificate(uuid,uuid,date,text,bytea),or_private.certificate_state(uuid),
  or_private.certificate_file(uuid),or_private.remove_certificate(uuid) to authenticated;
