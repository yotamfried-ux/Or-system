-- The application signs a declaration and stores its additional private
-- answers in one transaction. A retry must agree with both parts.
create or replace function or_private.declaration_notes(declaration uuid,limitations text,details text)
returns void language plpgsql security definer set search_path='' as $$
declare
  positive boolean;
  saved public.declaration_details;
begin
  select h.clearance_required into positive from public.health_declarations h
    where h.id=declaration and or_private.is_relationship_trainee(h.relationship_id)
    for update;
  if not found then raise insufficient_privilege; end if;
  select * into saved from public.declaration_details where declaration_id=declaration;
  if found then
    if saved.limitations is distinct from limitations or saved.details is distinct from details then
      raise exception using errcode='23505',message='health_request_conflict';
    end if;
    return;
  end if;
  if positive and nullif(btrim(details),'') is null then
    raise exception using errcode='22023',message='details_required';
  end if;
  insert into public.declaration_details(declaration_id,limitations,details) values(declaration,limitations,details);
end;
$$;
