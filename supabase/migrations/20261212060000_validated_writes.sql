-- Preserve the catalog invariant that application roles cannot write tables directly.
revoke insert,update,delete on public.trainee_preferences,public.declaration_details,
 public.training_defaults,public.template_tags,public.deload_approvals from authenticated;

create function or_private.remember_guide(rel uuid,finished boolean) returns void
 language plpgsql security definer set search_path='' as $$
begin
 if or_private.is_relationship_trainee(rel) is not true then raise insufficient_privilege; end if;
 insert into public.trainee_preferences as p(relationship_id,welcome_seen,tour_seen)
 values(rel,true,finished) on conflict(relationship_id) do update set welcome_seen=true,tour_seen=p.tour_seen or excluded.tour_seen;
end $$;

create function or_private.measurement_sides(rel uuid,arm_side text,leg_side text) returns void
 language plpgsql security definer set search_path='' as $$
begin
 if or_private.is_relationship_trainee(rel) is not true or arm_side is null or leg_side is null then raise insufficient_privilege; end if;
 insert into public.trainee_preferences as p(relationship_id,arm,leg)
 values(rel,arm_side,leg_side) on conflict(relationship_id) do update set arm=excluded.arm,leg=excluded.leg
 where p.arm is null and p.leg is null;
end $$;

create function or_private.declaration_notes(declaration uuid,limitations text,details text) returns void
 language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from public.health_declarations h where h.id=declaration and or_private.is_relationship_trainee(h.relationship_id))
 then raise insufficient_privilege; end if;
 insert into public.declaration_details values(declaration,limitations,details) on conflict do nothing;
end $$;

create function or_private.save_training_defaults(integer,integer,integer,integer,integer,integer,integer) returns void
 language plpgsql security definer set search_path='' as $$
begin
 if or_private.is_coach() is not true then raise insufficient_privilege; end if;
 insert into public.training_defaults values(auth.uid(),$1,$2,$3,$4,$5,$6,$7)
 on conflict(coach_id) do update set rep_min=$1,rep_max=$2,rest=$3,accessory=$4,sets=$5,rir=$6,weeks=$7;
end $$;

create function or_private.tag_template(program uuid,who text,kind text) returns void
 language plpgsql security definer set search_path='' as $$
begin
 if or_private.is_coach() is not true or not exists(select from public.programs where id=program and coach_id=auth.uid())
 then raise insufficient_privilege; end if;
 if who is null and kind is null then delete from public.template_tags where program_id=program;
 else insert into public.template_tags values(program,who,kind)
 on conflict(program_id) do update set audience=who,category=kind;
 end if;
end $$;

create function or_private.approve_deload(program uuid,revision integer) returns void
 language plpgsql security definer set search_path='' as $$
begin
 if or_private.is_coach() is not true or not exists(select from public.programs where id=program and coach_id=auth.uid() and latest_version=revision)
 then raise insufficient_privilege; end if;
 insert into public.deload_approvals(program_id,version,coach_id) values(program,revision,auth.uid());
end $$;

grant execute on function or_private.remember_guide(uuid,boolean),or_private.measurement_sides(uuid,text,text),
 or_private.declaration_notes(uuid,text,text),or_private.save_training_defaults(integer,integer,integer,integer,integer,integer,integer),
 or_private.tag_template(uuid,text,text),or_private.approve_deload(uuid,integer) to authenticated;
