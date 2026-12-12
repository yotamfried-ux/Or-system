create table public.training_defaults (
 coach_id uuid primary key references public.profiles,
 rep_min integer not null check(rep_min between 1 and 1000),
 rep_max integer not null check(rep_max between rep_min and 1000),
 rest integer not null check(rest between 0 and 3600),
 accessory integer not null check(accessory between 0 and 3600),
 sets integer not null check(sets between 1 and 50),
 rir integer check(rir between 0 and 20),
 weeks integer check(weeks between 1 and 104)
);
alter table public.training_defaults enable row level security;
grant select,insert,update on public.training_defaults to authenticated;
create policy personal_defaults on public.training_defaults to authenticated
 using(coach_id=auth.uid() and or_private.is_coach());

create table public.template_tags (
 program_id uuid primary key references public.programs,
 audience text not null check(audience in ('גבר','אישה')),
 category text not null check(category in ('Full Body','Upper/Lower','Push/Pull/Legs','היפרטרופיה','כוח','מתחילים','אימון ביתי','חדר כושר'))
);
alter table public.template_tags enable row level security;
grant select,insert,update,delete on public.template_tags to authenticated;
create policy own_templates on public.template_tags to authenticated
 using(or_private.is_coach() and exists(select from public.programs p where p.id=program_id and p.coach_id=auth.uid()));

create table public.deload_approvals (
 program_id uuid, version integer, coach_id uuid not null references public.profiles,
 approved_at timestamptz not null default now(),
 primary key(program_id,version), foreign key(program_id,version) references public.program_versions
);
alter table public.deload_approvals enable row level security;
grant select,insert on public.deload_approvals to authenticated;
create policy own_approvals on public.deload_approvals to authenticated
 using(or_private.is_coach() and coach_id=auth.uid() and exists(select from public.programs p where p.id=program_id and p.coach_id=auth.uid()));
