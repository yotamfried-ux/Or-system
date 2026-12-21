-- B07/Q08. Return only whether this owner committed this operation. Serialize
-- with record_payment / record_refund, including while COMMIT is in flight.
create function or_private.ledger_receipt(p_kind text,p_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  perform or_private.require_owner(false);
  if p_kind not in ('payment','refund') or p_kind is null or p_id is null then
    raise sqlstate '22023' using message='invalid_operation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_kind||':'||p_id::text,0));
  if p_kind='payment' then
    return exists(select from public.payment_records where id=p_id and recorded_by=auth.uid());
  end if;
  return exists(select from public.payment_refunds where id=p_id and recorded_by=auth.uid());
end $$;
revoke all on function or_private.ledger_receipt(text,uuid) from public,anon,service_role;
grant execute on function or_private.ledger_receipt(text,uuid) to authenticated;
