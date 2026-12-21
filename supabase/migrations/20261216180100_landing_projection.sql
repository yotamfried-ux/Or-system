-- An approved snapshot also records private editor settings. Only deliver
-- visible sections, displayed assets and the frozen approved plan projection.
create or replace function or_private.landing_page()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v public.landing_versions;
  c jsonb;
  parts jsonb;
begin
  select lv.* into v from public.landing_state st
    join public.landing_versions lv on lv.id = st.live_version_id where st.id = 1;
  if not found then return jsonb_build_object('published',false); end if;
  c := v.content - 'plans';
  parts := coalesce(c->'sections','["about","services","plans","gallery","contact"]'::jsonb);
  if not (parts ? 'contact') then c := c - 'contact'; end if;
  if not (parts ? 'about') then c := c - 'about'; end if;
  if not (parts ? 'services') then
    c := c - 'services';
  elsif c ? 'services' then
    c:=jsonb_set(c,'{services}',coalesce((select jsonb_agg(item order by pos)
      from jsonb_array_elements(c->'services') with ordinality a(item,pos)
      where item->'visible' is distinct from 'false'::jsonb),'[]'::jsonb));
  end if;
  if c ? 'photos' then
    c:=jsonb_set(c,'{photos}',coalesce((select jsonb_agg(item order by pos)
      from jsonb_array_elements(c->'photos') with ordinality a(item,pos)
      where item->>'slot'='hero' or parts ? (item->>'slot')),'[]'::jsonb));
  end if;
  return jsonb_build_object('published',true,'version',v.version,'published_at',v.published_at,
    'content',c,'plans',case when parts ? 'plans' then v.plans else '[]'::jsonb end);
end;
$$;
