-- Business closures (docs/sdd/TASK-030.md, phase A). The owner sets the days the whole business does not work;
-- an employee walker no longer sets days off of his own, and the independent walker's days off are the closures of
-- his own business. Inside a closure no walk is created (agenda_materializar, mover_perro), booked, rescheduled or
-- set back to programado (trigger); adding one cancels the editable walks already there (history kept,
-- cancelado_por = 'cierre') and removing it gives them back.
--   negocios.cierres  [{desde, hasta, nota}]  written only by the RPCs (column update is not granted, p3a)
--   negocio_cierre_agregar(desde, hasta, nota) -> walks cancelled · negocio_cierre_quitar(desde) -> walks restored
--   Both owner only (is_owner(): the company owner and the independent walker).

alter table public.negocios add column cierres jsonb not null default '[]'::jsonb;

create function public.negocio_cerrado(p_neg uuid, p_fecha date) returns boolean
  language sql stable security definer set search_path = '' as
$$
  select exists (select 1 from public.negocios n, jsonb_array_elements(n.cierres) c
                  where n.id = p_neg and p_fecha between (c->>'desde')::date and (c->>'hasta')::date)
$$;

-- Every way a walk lands on a closed date as programado (reservar, reserva_reprogramar, mover_perro, the owner's
-- direct writes, a cancelled walk set back to programado). Products, finished monthly charges (mensualidades_generar)
-- and cancellations pass.
create function public.prestacion_cierre_guard() returns trigger
  language plpgsql security definer set search_path = '' as
$$
begin
  if new.estado <> 'programado' or new.tipo in ('comida', 'accesorio') then return new; end if;
  if tg_op = 'UPDATE' and old.fecha is not distinct from new.fecha and old.estado is not distinct from new.estado then
    return new;
  end if;
  if public.negocio_cerrado(new.negocio_id, new.fecha) then
    raise exception 'negocio_cerrado' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger trg_prestacion_cierre before insert or update of fecha, estado on public.prestaciones
  for each row execute function public.prestacion_cierre_guard();

-- Cancels the editable walks of a business in a range (internal). Paid walks are not editable and stay.
create function public.cierre_cancelar(p_neg uuid, p_desde date, p_hasta date) returns integer
  language sql security definer set search_path = '' as
$$
  with c as (
    update public.prestaciones p
       set estado = 'cancelado',
           detalle = coalesce(p.detalle, '{}'::jsonb) || jsonb_build_object('cancelado_por', 'cierre', 'cancelado_at', now())
     where p.negocio_id = p_neg and p.fecha between p_desde and p_hasta and p.tipo not in ('comida', 'accesorio')
       and public.agenda_editable(p)
    returning 1)
  select count(*)::integer from c
$$;

create function public.negocio_cierre_agregar(p_desde date, p_hasta date, p_nota text default '') returns integer
  language plpgsql security definer set search_path = '' as
$$
declare
  v_neg uuid := public.my_negocio();
  v_hoy date := (now() at time zone 'America/Bogota')::date;
begin
  if auth.uid() is null or v_neg is null or not public.is_owner() then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_desde < v_hoy or p_hasta - p_desde >= 365 then
    raise exception 'rango_invalido';
  end if;
  if char_length(coalesce(p_nota, '')) > 120 then raise exception 'nota_larga'; end if;
  perform 1 from public.negocios where id = v_neg for update;
  if exists (select 1 from public.negocios n, jsonb_array_elements(n.cierres) c
              where n.id = v_neg and (c->>'desde')::date <= p_hasta and (c->>'hasta')::date >= p_desde) then
    raise exception 'cierre_solapado';
  end if;
  update public.negocios
     set cierres = cierres || jsonb_build_array(jsonb_build_object('desde', p_desde, 'hasta', p_hasta, 'nota', coalesce(p_nota, '')))
   where id = v_neg;
  return public.cierre_cancelar(v_neg, p_desde, p_hasta);
end;
$$;

-- Removing a closure gives back the walks it cancelled, one by one (a full outing keeps that one cancelled instead
-- of failing the rest; a date the client booked again, or still inside another closure, stays as it is), and lets
-- the outings fill the free dates again.
create function public.negocio_cierre_quitar(p_desde date) returns integer
  language plpgsql security definer set search_path = '' as
$$
declare
  v_neg   uuid := public.my_negocio();
  v_hasta date;
  v_n     integer := 0;
  w record;
  m record;
begin
  if auth.uid() is null or v_neg is null or not public.is_owner() then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  perform 1 from public.negocios where id = v_neg for update;
  select (c->>'hasta')::date into v_hasta
    from public.negocios n, jsonb_array_elements(n.cierres) c where n.id = v_neg and (c->>'desde')::date = p_desde;
  if v_hasta is null then raise exception 'cierre_no_existe'; end if;
  update public.negocios
     set cierres = coalesce((select jsonb_agg(c) from jsonb_array_elements(cierres) c where (c->>'desde')::date <> p_desde), '[]'::jsonb)
   where id = v_neg;
  for w in select p.id from public.prestaciones p
            where p.negocio_id = v_neg and p.estado = 'cancelado' and p.detalle->>'cancelado_por' = 'cierre'
              and p.fecha between greatest(p_desde, (now() at time zone 'America/Bogota')::date) and v_hasta
              and not public.negocio_cerrado(v_neg, p.fecha)
              and not exists (select 1 from public.prestaciones x where x.perro_id = p.perro_id and x.fecha = p.fecha
                               and x.grupo_id is not distinct from p.grupo_id and x.estado <> 'cancelado')
  loop
    begin
      update public.prestaciones set estado = 'programado', detalle = detalle - 'cancelado_por' - 'cancelado_at' where id = w.id;
      v_n := v_n + 1;
    exception when check_violation then
      null;
    end;
  end loop;
  for m in select gm.id from public.grupo_membresias gm join public.grupos g on g.id = gm.grupo_id
            where g.negocio_id = v_neg and coalesce(gm.activo, true) and coalesce(g.activo, true)
  loop
    perform public.agenda_materializar(m.id);
  end loop;
  return v_n;
end;
$$;

-- agenda_materializar (20261029100001_agenda.sql) + skip a closed date.
create or replace function public.agenda_materializar(p_membresia uuid, out creados integer, out llenos integer)
  language plpgsql security definer set search_path = '' as
$$
declare
  v_hoy   date := (now() at time zone 'America/Bogota')::date;
  v_ahora text := to_char(now() at time zone 'America/Bogota', 'HH24:MI');
  r record;
  d date;
begin
  creados := 0; llenos := 0;
  select m.perro_id, m.recurrencia, m.fecha_desde, m.fecha_hasta, g.id as grupo_id, g.negocio_id, g.servicio_id,
         g.cuidador_id, g.hora, g.duracion_min, g.zona, coalesce(s.tipo, 'paseo') as tipo
    into r
    from public.grupo_membresias m
    join public.grupos g on g.id = m.grupo_id
    join public.perros p on p.id = m.perro_id and p.negocio_id = g.negocio_id
    left join public.servicios s on s.id = g.servicio_id
   where m.id = p_membresia and coalesce(m.activo, true) and coalesce(g.activo, true) and coalesce(p.activo, true);
  if not found then return; end if;
  perform set_config('dd.precio_catalogo', 'on', true);

  for d in select v_hoy + i from generate_series(0, 56) as gs(i) loop
    continue when d = v_hoy and r.hora <= v_ahora;
    continue when (r.fecha_desde is not null and d < r.fecha_desde) or (r.fecha_hasta is not null and d > r.fecha_hasta);
    continue when not public.recurrencia_aplica(r.recurrencia, d);
    continue when public.negocio_cerrado(r.negocio_id, d);
    continue when exists (select 1 from public.prestaciones x where x.perro_id = r.perro_id and x.grupo_id = r.grupo_id and x.fecha = d);
    begin
      insert into public.prestaciones (negocio_id, perro_id, servicio_id, grupo_id, tipo, cuidador_id, fecha, estado, detalle)
        values (r.negocio_id, r.perro_id, r.servicio_id, r.grupo_id, r.tipo, r.cuidador_id, d, 'programado',
                jsonb_build_object('hora', r.hora, 'duracion', r.duracion_min, 'direccion', coalesce(r.zona, '')));
      creados := creados + 1;
    exception when check_violation then
      if sqlerrm <> 'paseador_lleno' then raise; end if;
      llenos := llenos + 1;
    end;
  end loop;
end;
$$;

-- mover_perro (20261013110001_s2a_guards.sql) + 'siempre' skips closed dates: its single INSERT ... SELECT would
-- otherwise hit the closure trigger and fail the whole move.
create or replace function public.mover_perro(p_perro uuid, p_grupo uuid, p_modo text, p_fecha date)
  returns void language plpgsql security definer set search_path = '' as
$$
declare
  v_neg  uuid; v_serv uuid; v_hora text; v_dur int; v_cuid uuid;
  v_hoy  date := (now() at time zone 'America/Bogota')::date;
begin
  select negocio_id, servicio_id, hora, duracion_min, cuidador_id
    into v_neg, v_serv, v_hora, v_dur, v_cuid
    from public.grupos where id = p_grupo;
  perform public.assert_gestor(v_neg);  -- also refuses an unknown group, with the same error
  if p_modo is null or p_modo not in ('hoy', 'siempre') then raise exception 'modo_invalido'; end if;
  if p_fecha is null or p_fecha < v_hoy then raise exception 'fecha_invalida'; end if;
  if not exists (select 1 from public.perros where id = p_perro and negocio_id = v_neg) then
    raise exception 'perro_invalido';
  end if;

  if p_modo = 'siempre' then
    update public.grupo_membresias set grupo_id = p_grupo
      where perro_id = p_perro
        and grupo_id in (select id from public.grupos where negocio_id = v_neg);
    if not found then
      insert into public.grupo_membresias (grupo_id, perro_id, recurrencia)
        values (p_grupo, p_perro, '{"tipo":"diario"}'::jsonb)
        on conflict (grupo_id, perro_id) do nothing;
    end if;
    -- Replace only future, still-programado, unpaid, group-generated walks.
    delete from public.prestaciones
      where perro_id = p_perro and negocio_id = v_neg
        and fecha >= p_fecha and estado = 'programado' and not exists (select 1 from public.cobros c where c.prestacion_id = prestaciones.id and c.cobrado)
        and tipo = 'paseo' and grupo_id is not null;
    -- Skip dates that already hold a walk (kept en_curso / paid / client-booked rows) and closed dates.
    insert into public.prestaciones (negocio_id, perro_id, servicio_id, grupo_id, tipo, cuidador_id, fecha, estado, detalle)
    select v_neg, m.perro_id, g.servicio_id, g.id, 'paseo', g.cuidador_id, (p_fecha + gs.i), 'programado',
           jsonb_build_object('hora', g.hora, 'duracion', g.duracion_min, 'direccion', coalesce(g.zona, ''))
    from public.grupo_membresias m
    join public.grupos g on g.id = m.grupo_id
    cross join generate_series(0, 56) as gs(i)
    where m.perro_id = p_perro and g.negocio_id = v_neg and m.activo
      and public.recurrencia_aplica(m.recurrencia, (p_fecha + gs.i))
      and not public.negocio_cerrado(v_neg, (p_fecha + gs.i))
      and not exists (
        select 1 from public.prestaciones x
        where x.perro_id = m.perro_id and x.negocio_id = v_neg and x.tipo = 'paseo' and x.fecha = (p_fecha + gs.i)
      );
  else
    update public.prestaciones
      set grupo_id = p_grupo, servicio_id = v_serv,
          detalle = coalesce(detalle, '{}'::jsonb) || jsonb_build_object('hora', v_hora, 'duracion', v_dur)
      where perro_id = p_perro and negocio_id = v_neg and fecha = p_fecha
        and tipo = 'paseo' and estado = 'programado' and not exists (select 1 from public.cobros c where c.prestacion_id = prestaciones.id and c.cobrado);
    if not found and not exists (
      select 1 from public.prestaciones
      where perro_id = p_perro and negocio_id = v_neg and fecha = p_fecha and tipo = 'paseo'
    ) then
      insert into public.prestaciones (negocio_id, perro_id, servicio_id, grupo_id, tipo, cuidador_id, fecha, estado, detalle)
      values (v_neg, p_perro, v_serv, p_grupo, 'paseo', v_cuid, p_fecha, 'programado',
              jsonb_build_object('hora', v_hora, 'duracion', v_dur));
    end if;
  end if;
end;
$$;

-- The independent walker's days off move to his business (profiles.vacaciones stays for the Mis datos export; nothing
-- writes it any more). It was free JSON written by the client: only well-formed, still current ranges are copied, so
-- a malformed entry can never make negocio_cerrado fail on every booking. Their editable walks are cancelled, as a
-- closure added today would do.
update public.negocios n
   set cierres = v.cierres
  from (select p.id,
               jsonb_agg(jsonb_build_object('desde', e->>'desde', 'hasta', e->>'hasta', 'nota', left(coalesce(e->>'nota', ''), 120))
                         order by e->>'desde') as cierres
          from public.profiles p,
               jsonb_array_elements(case when jsonb_typeof(p.vacaciones) = 'array' then p.vacaciones else '[]'::jsonb end) e
         where coalesce(e->>'desde', '') ~ '^\d{4}-\d{2}-\d{2}$' and coalesce(e->>'hasta', '') ~ '^\d{4}-\d{2}-\d{2}$'
           and e->>'desde' <= e->>'hasta' and (e->>'hasta')::date >= (now() at time zone 'America/Bogota')::date
         group by p.id) v
 where v.id = n.owner_id and n.tipo <> 'empresa';
select public.cierre_cancelar(n.id, (c->>'desde')::date, (c->>'hasta')::date)
  from public.negocios n, jsonb_array_elements(n.cierres) c;

revoke execute on function public.negocio_cerrado(uuid, date), public.prestacion_cierre_guard(),
  public.cierre_cancelar(uuid, date, date), public.agenda_materializar(uuid) from public, anon, authenticated;
revoke execute on function public.negocio_cierre_agregar(date, date, text), public.negocio_cierre_quitar(date) from public, anon;
grant execute on function public.negocio_cierre_agregar(date, date, text), public.negocio_cierre_quitar(date) to authenticated;
