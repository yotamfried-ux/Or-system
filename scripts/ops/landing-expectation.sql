-- Read the visitor projection only. No need for draft data or private media.
begin read only;
set local statement_timeout = '5s';
with page as materialized (select public.landing_page_v1() as p)
select jsonb_build_object('published',p->'published','version',p->'version','title',p#>'{content,hero,title}') from page;
commit;
