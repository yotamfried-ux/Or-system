-- What a period costs is worked out from the price of the package and its dates. It
-- becomes a debt only after the owner says so: until she confirms that it was paid
-- or that it was not, it waits for her and is counted nowhere.
alter table public.membership_charges alter column asked_at set default now();
-- Later payments answer the periods that are open today. The time of the charge keeps
-- them apart from the ones that began before payments were followed here.
update public.membership_charges set asked_at = created_at where asked_at is null;

do $$
declare
  change record;
  body text;
begin
  for change in select * from (values
    ('or_private.membership_balances_internal(date)', 'l.asked and l.remaining_minor > 0)', 'l.asked and l.remaining_minor > 0 and l.due_on <= p_as_of)'),
    ('or_private.charges_page(uuid)', 'm.status as membership_status,',
      'm.status as membership_status, m.price_basis,'),
    ('or_private.charges_page(uuid)', 'w.unknown_reason is null and not w.asked and w.due_on > today', 'w.unknown_reason is null and w.due_on > today'),
    ('or_private.charges_page(uuid)', 'w.unknown_reason is not null and not w.asked and', 'w.unknown_reason is not null and'),
    ('or_private.charges_page(uuid)', 'from waiting w where w.asked)', 'from waiting w where w.asked and w.unknown_reason is null and w.due_on <= today)'),
    ('or_private.dismiss_charge(uuid,uuid,integer)', 'לפני המעקב אחרי תשלומים, אין מה לגבות', 'אין מה לגבות על התקופה')
  ) x(signature, was, becomes) loop
    body := pg_get_functiondef(change.signature::regprocedure);
    if (length(body) - length(replace(body, change.was, ''))) <> length(change.was) then
      raise exception 'expected one place to change in %', change.signature;
    end if;
    execute replace(body, change.was, change.becomes);
  end loop;
end $$;
