-- Runs on the seeded, disposable database before it is copied to the demo site. Never on production.
\set ON_ERROR_STOP on
do $$ begin
  if current_database() <> 'or_verify' then raise exception 'Expected the disposable database'; end if;
end $$;
-- The provider's own test mailbox, so a message to an invented person never bounces.
update auth.users set email='delivered+'||split_part(email,'@',1)||'@resend.dev';
update auth.users set email='delivered+coach@resend.dev' where email='delivered+or@resend.dev';
select or_private.install_starter_exercises(profile_id) from or_private.owner_grants where revoked_at is null;
delete from auth.sessions;
delete from or_private.rate_windows;
drop extension pgtap;
