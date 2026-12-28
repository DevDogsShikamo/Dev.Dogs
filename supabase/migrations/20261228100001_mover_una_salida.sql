-- TASK-036: moving a dog to another outing. An outing the dog left keeps its row (activo = false), and "siempre" carried
-- every row to the new outing: with two rows it broke on unique (grupo_id, perro_id), right when the client approved.
-- Now only the active one moves, and an old row in the new outing gives its place.
-- With several active outings (or several walks that day, "hoy") nobody said which one the dog leaves: refused when it
-- is proposed, so that the business reads why, and again when it is applied.
create function public.mover_una_salida(p_perro uuid, p_negocio uuid, p_modo text, p_fecha date)
  returns void language plpgsql stable security definer set search_path = '' as
$$
declare
  n integer;
begin
  if p_modo = 'siempre' then
    select count(*) into n from public.grupo_membresias m join public.grupos g on g.id = m.grupo_id
      where m.perro_id = p_perro and g.negocio_id = p_negocio and coalesce(m.activo, true);
  else
    select count(*) into n from public.prestaciones
      where perro_id = p_perro and negocio_id = p_negocio and fecha = p_fecha and tipo = 'paseo' and estado = 'programado';
  end if;
  if n > 1 then raise exception 'perro_varias_salidas'; end if;
end;
$$;

create function public.propuestas_mover_una() returns trigger
  language plpgsql security definer set search_path = '' as
$$
begin
  perform public.mover_una_salida(new.perro_id, new.negocio_id, new.modo, new.fecha);
  return new;
end;
$$;
create trigger propuestas_mover_una before insert on public.propuestas
  for each row when (new.tipo = 'mover') execute function public.propuestas_mover_una();

revoke execute on function public.mover_una_salida(uuid, uuid, text, date), public.propuestas_mover_una() from public, anon, authenticated;

-- Same body as before (20261207110001_cierres.sql, 20261207130001_propuestas.sql) but for the check and the two rows.
create or replace function public.mover_perro_aplicar(p_perro uuid, p_grupo uuid, p_modo text, p_fecha date)
  returns void language plpgsql security definer set search_path = '' as
$$
declare
  v_neg  uuid; v_serv uuid; v_hora text; v_dur int; v_cuid uuid;
  v_hoy  date := (now() at time zone 'America/Bogota')::date;
begin
  select negocio_id, servicio_id, hora, duracion_min, cuidador_id
    into v_neg, v_serv, v_hora, v_dur, v_cuid
    from public.grupos where id = p_grupo;
  if p_modo is null or p_modo not in ('hoy', 'siempre') then raise exception 'modo_invalido'; end if;
  if p_fecha is null or p_fecha < v_hoy then raise exception 'fecha_invalida'; end if;
  if not exists (select 1 from public.perros where id = p_perro and negocio_id = v_neg) then
    raise exception 'perro_invalido';
  end if;
  perform public.mover_una_salida(p_perro, v_neg, p_modo, p_fecha);

  if p_modo = 'siempre' then
    delete from public.grupo_membresias where perro_id = p_perro and grupo_id = p_grupo and not coalesce(activo, true);
    update public.grupo_membresias set grupo_id = p_grupo
      where perro_id = p_perro and coalesce(activo, true)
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
