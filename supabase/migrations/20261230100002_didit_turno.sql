-- TASK-057 A1: didit-sesion checked (attempts, state, budget) and wrote only after Didit answered, so requests sent at
-- once all passed and one account could spend the month's budget. Now a request takes the person's turn first.
create table public.didit_turnos (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  tomado_at timestamptz not null default now()
);
alter table public.didit_turnos enable row level security;
revoke all on public.didit_turnos from public, anon, authenticated, service_role;

-- null: go ahead, and give the turn back with didit_turno_soltar. Otherwise the reason. A turn nobody gave back (the
-- function died) is free after 5 minutes. 6 sessions in 30 days is our own number, like the 3 a day of didit-sesion.
create function public.didit_turno_tomar(p_user uuid) returns text
  language plpgsql security definer set search_path = '' as
$$
begin
  if (select count(*) from public.registro_legal where user_id = p_user and documento = 'autorizacion_didit' and aceptado_at > now() - interval '30 days')
     + (select count(*) from public.reverificaciones where user_id = p_user and creada_at > now() - interval '30 days') >= 6 then
    return 'limite_mes';
  end if;
  insert into public.didit_turnos as t (user_id) values (p_user)
    on conflict (user_id) do update set tomado_at = now() where t.tomado_at < now() - interval '5 minutes';
  return case when found then null else 'en_curso' end;
end;
$$;

create function public.didit_turno_soltar(p_user uuid) returns void
  language sql security definer set search_path = '' as
$$ delete from public.didit_turnos where user_id = p_user $$;

revoke execute on function public.didit_turno_tomar(uuid), public.didit_turno_soltar(uuid) from public, anon, authenticated;
grant execute on function public.didit_turno_tomar(uuid), public.didit_turno_soltar(uuid) to service_role;

-- 20261216100001 body plus the turns of others (one of them is the caller's own), at the higher price.
create or replace function public.didit_cupo(p_facial boolean) returns boolean
  language sql stable security definer set search_path = '' as
$$
  select p.tope_usd is null
      or public.didit_gasto_mes() + case when p_facial then p.costo_facial else p.costo_documento end
         + greatest((select count(*) from public.didit_turnos where tomado_at > now() - interval '5 minutes') - 1, 0) * p.costo_facial <= p.tope_usd
    from public.didit_presupuesto p
$$;
