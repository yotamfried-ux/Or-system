-- A coach knows the invitation token. It cannot prove ownership of the email.
-- Queue a separate, short-lived mailbox challenge. Only its digest is stored.
alter table auth.password_reset_tokens
 add column invitation_id uuid references or_private.invitations,
 add column delivered_at timestamptz;
grant update(email_confirmed_at) on auth.users to or_identity;
create function auth.queue_activation(mail text,invite text,request_id uuid,digest_hex text)
returns void language plpgsql security definer set search_path='' as $$
declare invitation or_private.invitations; account uuid;
begin
 select * into invitation from or_private.invitations
 where token_digest=extensions.digest(invite,'sha256') and email_digest=extensions.digest(mail,'sha256')
 and accepted_by is null and expires_at>now() for update;
 if not found then return; end if;
 insert into auth.users(email) values(mail) on conflict do nothing;
 select id into account from auth.users where lower(email)=mail and email_confirmed_at is null
 and password_hash is null and deleted_at is null and banned_until is null;
 if account is not null then
   insert into auth.password_reset_tokens(id,user_id,token_hash,expires_at,invitation_id)
   values(request_id,account,digest_hex,least(now()+interval '20 minutes',invitation.expires_at),invitation.id);
 end if;
end $$;
create function auth.activate_relationship(request_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare invitation or_private.invitations; account auth.users; relationship uuid;
begin
 select i.* into strict invitation from or_private.invitations i join auth.password_reset_tokens r on i.id=r.invitation_id
 where r.id=request_id and i.accepted_by is null and i.expires_at>now() and r.used_at is not null and r.expires_at>now() for update of i;
 select u.* into strict account from auth.users u join auth.password_reset_tokens r on u.id=r.user_id
 where r.id=request_id and u.email_confirmed_at is null and u.password_hash is null and u.deleted_at is null
 and u.banned_until is null and invitation.email_digest=extensions.digest(lower(u.email),'sha256');
 if not exists(select from public.profiles where id=invitation.coach_id and role='coach') then raise insufficient_privilege; end if;
 insert into public.coach_trainees(coach_id,trainee_id) values(invitation.coach_id,account.id) returning id into relationship;
 update or_private.invitations set relationship_id=relationship,accepted_by=account.id where id=invitation.id;
 update auth.users set email_confirmed_at=now() where id=account.id;
 perform or_private.audit('invitation_accepted',relationship,invitation.id);
end $$;
revoke all on function auth.queue_activation(text,text,uuid,text),auth.activate_relationship(uuid) from public,anon,authenticated,service_role;
grant execute on function auth.queue_activation(text,text,uuid,text),auth.activate_relationship(uuid) to or_identity;
revoke update(email_confirmed_at) on auth.users from or_identity;
