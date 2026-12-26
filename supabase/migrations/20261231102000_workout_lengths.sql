-- The lengths that the coach uses, next to the usual one, in the booking settings.
create function or_private.valid_lengths(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p) <> 'array' or jsonb_array_length(p) not between 1 and 12 then false
    else not exists (select 1 from jsonb_array_elements(p) x
      where case when jsonb_typeof(x) = 'number' then (x::text)::numeric not between 15 and 240 or (x::text)::numeric % 1 <> 0 else true end) end
$$;
revoke all on function or_private.valid_lengths(jsonb) from public, anon, authenticated, service_role;
do $$
declare change record; body text;
begin
  for change in select * from (values
    ('or_private.validate_settings(text,jsonb)', '''no_show'',''session_minutes'']', '''no_show'',''session_minutes'',''session_lengths'']'),
    ('or_private.validate_settings(text,jsonb)', 'or (p_settings ? ''no_show'' and (jsonb_typeof',
     'or (p_settings ? ''session_lengths'' and not or_private.valid_lengths(p_settings->''session_lengths''))
      or (p_settings ? ''no_show'' and (jsonb_typeof')
  ) c(signature, was, becomes) loop
    body := pg_get_functiondef(change.signature::regprocedure);
    if length(body) - length(replace(body, change.was, '')) <> length(change.was) then
      raise exception 'expected one place to change in %', change.signature;
    end if;
    execute replace(body, change.was, change.becomes);
  end loop;
end $$;
