-- The coach reads the signed health declaration and decides what to do about it. The trainee is not asked for a medical
-- certificate by the application. Earlier forms promised that the coach would not see the answers, so only a declaration
-- that its trainee signed under the new text, or chose to share, is open to the coach.
create table or_private.shared_declarations (
  declaration_id uuid primary key references public.health_declarations(id) on delete cascade,
  shared_at timestamptz not null default clock_timestamp()
);
alter table or_private.shared_declarations enable row level security;
revoke all on or_private.shared_declarations from public,anon,authenticated;

create function or_private.share_declaration(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare d public.health_declarations;
begin
  select * into d from public.health_declarations h where h.id=p_id and or_private.is_relationship_trainee(h.relationship_id);
  if not found then raise exception using errcode='42501',message='relationship_unavailable'; end if;
  insert into or_private.shared_declarations(declaration_id) values(d.id) on conflict do nothing;
  -- The alert says only that there is something to read. The answers stay in the declaration.
  if found and d.clearance_required then
    perform or_private.notify(r.coach_id,r.id,'health_declared',d.id::text,'attention')
      from public.coach_trainees r where r.id=d.relationship_id;
  end if;
end;
$$;

create function or_private.declaration_shared(p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from or_private.shared_declarations s join public.health_declarations d on d.id=s.declaration_id
    where d.id=p_id and or_private.is_relationship_trainee(d.relationship_id))
$$;

-- The latest declaration. One that is not shared is reported without anything from it.
create function or_private.client_declaration(rel uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare d public.health_declarations;
begin
  if not coalesce(or_private.is_relationship_coach(rel),false) then
    raise exception using errcode='42501',message='relationship_unavailable';
  end if;
  select * into d from public.health_declarations h where h.relationship_id=rel order by h.signed_at desc,h.id desc limit 1;
  if d.id is null then return null; end if;
  if not exists(select from or_private.shared_declarations s where s.declaration_id=d.id) then
    return jsonb_build_object('shared',false);
  end if;
  return jsonb_build_object('shared',true,'signed_name',d.signed_name,'signed_at',d.signed_at,'expires_on',d.expires_on,
    'expired',d.expires_on<=or_private.today(),'positive',d.clearance_required,
    'details',(select n.details from public.declaration_details n where n.declaration_id=d.id),
    'answers',(select jsonb_agg(jsonb_build_object('text',q.value->>'text','yes',(d.answers->>(q.value->>'id'))::boolean) order by q.n)
      from public.content_versions c,jsonb_array_elements(c.content->'questions') with ordinality q(value,n)
      where c.id=d.content_version_id));
end;
$$;
revoke all on function or_private.share_declaration(uuid),or_private.declaration_shared(uuid),
  or_private.client_declaration(uuid) from public,anon;
grant execute on function or_private.share_declaration(uuid),or_private.declaration_shared(uuid),
  or_private.client_declaration(uuid) to authenticated;
