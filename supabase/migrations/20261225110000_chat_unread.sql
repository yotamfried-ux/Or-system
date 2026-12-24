-- A message counts as new until its reader opens the conversation. Conversations the reader already answered are not new.
create function or_private.read_chat(p_relationship_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if or_private.can_access(p_relationship_id) is not true then
    raise exception using errcode='42501',message='relationship_unavailable';
  end if;
  update public.notifications set read_at=now()
    where relationship_id=p_relationship_id and recipient_id=auth.uid() and kind='chat_message' and read_at is null;
end;
$$;
revoke all on function or_private.read_chat(uuid) from public,anon;
grant execute on function or_private.read_chat(uuid) to authenticated;

update public.notifications n set read_at=now()
  where n.kind='chat_message' and n.read_at is null
    and exists(select from public.chat_messages m where m.relationship_id=n.relationship_id
      and m.sender_id=n.recipient_id and m.created_at>=n.created_at);

create index notifications_unread_chat on public.notifications(recipient_id,relationship_id)
  where kind='chat_message' and read_at is null;
