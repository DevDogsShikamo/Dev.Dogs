-- Account deletion only from a clean account (owner decision, 2026-12-07; replaces the automatic cancellations of
-- 20261207140001). The person leaves everything settled himself before deleting:
--   client  : no debt, no walk in progress, no scheduled walk, fixed outing or monthly plan of a dog only he owns
--             (a shared dog stays with its other owner). He can now cancel his own plan (it runs to the end of the
--             month already charged: payments are in advance and nothing is refunded) and take his dog out of a
--             fixed outing; the business is notified of both.
--   walker  : no walk or outing assigned (his responsibilities with the boss): the boss reassigns them first.
--   owner   : through support (unchanged).
-- cuenta_bloqueo now returns every reason, comma separated; cuenta_pendientes() lists what is left, for Mis datos.

-- The dogs only p_uid owns (active link and no other active owner).
create function public.perros_solo_mios(p_uid uuid) returns setof uuid
  language sql stable security definer set search_path = '' as
$$
  select pd.perro_id from public.perro_duenos pd
   where pd.dueno_id = p_uid and pd.estado = 'activo'
     and not exists (select 1 from public.perro_duenos o where o.perro_id = pd.perro_id and o.dueno_id <> p_uid and o.estado = 'activo')
$$;

create or replace function public.cuenta_bloqueo(p_uid uuid) returns text
  language sql stable security definer set search_path = '' as
$$
  select case when exists (select 1 from public.negocios where owner_id = p_uid) then 'dueno_soporte'
  else nullif(concat_ws(',',
    case when exists (select 1 from public.cobros c
                        join public.prestaciones p on p.id = c.prestacion_id
                        join public.perro_duenos d on d.perro_id = p.perro_id and d.dueno_id = p_uid
                       where c.cobrable and not c.cobrado and p.estado = 'finalizado') then 'deuda_pendiente' end,
    case when exists (select 1 from public.prestaciones p
                       where p.estado in ('recibido', 'en_curso')
                         and (p.cuidador_id = p_uid
                              or p.perro_id in (select perro_id from public.perro_duenos where dueno_id = p_uid and estado = 'activo'))) then 'paseo_en_curso' end,
    case when exists (select 1 from public.prestaciones p
                       where p.perro_id in (select public.perros_solo_mios(p_uid)) and p.estado = 'programado'
                         and p.fecha >= (now() at time zone 'America/Bogota')::date and p.tipo not in ('comida', 'accesorio')) then 'paseos_programados' end,
    case when exists (select 1 from public.grupo_membresias m
                       where m.perro_id in (select public.perros_solo_mios(p_uid)) and coalesce(m.activo, true)) then 'salida_fija' end,
    case when exists (select 1 from public.suscripciones s
                       where s.estado = 'activa' and (s.dueno_id = p_uid or s.perro_id in (select public.perros_solo_mios(p_uid)))) then 'plan_activo' end,
    case when exists (select 1 from public.prestaciones p
                       where p.cuidador_id = p_uid and p.estado = 'programado' and p.fecha >= (now() at time zone 'America/Bogota')::date)
           or exists (select 1 from public.grupos g where g.cuidador_id = p_uid and coalesce(g.activo, true)) then 'paseos_asignados' end
  ), '') end
$$;

-- What is left to settle, for the person himself (Mis datos). Debt is a count and a total: it is paid to the business.
create function public.cuenta_pendientes() returns jsonb
  language plpgsql stable security definer set search_path = '' as
$$
declare
  v_uid  uuid := auth.uid();
  v_hoy  date := (now() at time zone 'America/Bogota')::date;
  v_hora text := to_char(now() at time zone 'America/Bogota', 'HH24:MI');
begin
  if v_uid is null or not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'dueno', exists (select 1 from public.negocios where owner_id = v_uid),
    'deuda', (select jsonb_build_object('n', count(*), 'total', coalesce(sum(c.precio_aplicado), 0))
                from public.cobros c join public.prestaciones p on p.id = c.prestacion_id
               where c.cobrable and not c.cobrado and p.estado = 'finalizado'
                 and p.perro_id in (select perro_id from public.perro_duenos where dueno_id = v_uid)),
    'en_curso', exists (select 1 from public.prestaciones p where p.estado in ('recibido', 'en_curso')
                          and (p.cuidador_id = v_uid or p.perro_id in (select perro_id from public.perro_duenos where dueno_id = v_uid and estado = 'activo'))),
    -- Walks of an active fixed outing go away with the outing: only the rest is listed (cancelable as reserva_cancelar).
    'paseos', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', p.id, 'fecha', p.fecha, 'perro', pr.nombre, 'servicio', coalesce(sv.nombre, p.tipo),
                  'cancelable', not (p.fecha = v_hoy and coalesce(p.detalle->>'hora', '') ~ '^\d{2}:\d{2}$' and p.detalle->>'hora' <= v_hora))
                  order by p.fecha)
                from public.prestaciones p join public.perros pr on pr.id = p.perro_id
                left join public.servicios sv on sv.id = p.servicio_id
               where p.perro_id in (select public.perros_solo_mios(v_uid)) and p.estado = 'programado' and p.fecha >= v_hoy
                 and p.tipo not in ('comida', 'accesorio')
                 and not exists (select 1 from public.grupo_membresias m where m.grupo_id = p.grupo_id and m.perro_id = p.perro_id and coalesce(m.activo, true))), '[]'),
    'salidas', coalesce((select jsonb_agg(jsonb_build_object('grupo', g.id, 'perro_id', m.perro_id, 'perro', pr.nombre,
                  'salida', coalesce(nullif(g.nombre, ''), g.zona, 'Salida'), 'hora', g.hora) order by pr.nombre)
                from public.grupo_membresias m join public.grupos g on g.id = m.grupo_id join public.perros pr on pr.id = m.perro_id
               where m.perro_id in (select public.perros_solo_mios(v_uid)) and coalesce(m.activo, true)), '[]'),
    'planes', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'perro', pr.nombre, 'servicio', sv.nombre,
                  'hasta', (date_trunc('month', v_hoy) + interval '1 month - 1 day')::date) order by pr.nombre)
                from public.suscripciones s join public.perros pr on pr.id = s.perro_id join public.servicios sv on sv.id = s.servicio_id
               where s.estado = 'activa' and (s.dueno_id = v_uid or s.perro_id in (select public.perros_solo_mios(v_uid)))), '[]'),
    'asignados', (select count(*) from public.prestaciones p where p.cuidador_id = v_uid and p.estado = 'programado' and p.fecha >= v_hoy)
               + (select count(*) from public.grupos g where g.cuidador_id = v_uid and coalesce(g.activo, true))
  );
end;
$$;

-- The client ends his own monthly plan: it runs to the end of the month already charged and is not renewed.
create function public.cliente_plan_cancelar(p_plan uuid) returns date
  language plpgsql security definer set search_path = '' as
$$
declare
  v_fin date := (date_trunc('month', (now() at time zone 'America/Bogota')::date) + interval '1 month - 1 day')::date;
  s record;
begin
  select sp.id, sp.negocio_id, sp.perro_id, sp.estado, pr.nombre into s
    from public.suscripciones sp join public.perros pr on pr.id = sp.perro_id where sp.id = p_plan for update of sp;
  if auth.uid() is null or not found or s.negocio_id is distinct from public.my_negocio() or not public.owns_dog(s.perro_id) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if s.estado <> 'activa' then raise exception 'plan_invalido'; end if;
  update public.suscripciones set estado = 'cancelada', fin = v_fin where id = p_plan;
  perform public.notificacion_crear(s.negocio_id, 'cancelacion', p_plan,
    'El cliente canceló el plan mensual de ' || s.nombre || '; sigue hasta el ' || to_char(v_fin, 'DD/MM/YYYY') || '.', 'office');
  return v_fin;
end;
$$;

-- The client takes his dog out of a fixed outing; its future editable walks go (as grupo_quitar_perro).
create function public.cliente_salida_retirar(p_grupo uuid, p_perro uuid) returns void
  language plpgsql security definer set search_path = '' as
$$
declare
  v_neg uuid;
  v_nombre text;
begin
  select g.negocio_id, pr.nombre into v_neg, v_nombre
    from public.grupos g join public.perros pr on pr.id = p_perro and pr.negocio_id = g.negocio_id where g.id = p_grupo;
  if auth.uid() is null or v_neg is null or v_neg is distinct from public.my_negocio() or not public.owns_dog(p_perro) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  update public.grupo_membresias set activo = false, fecha_hasta = (now() at time zone 'America/Bogota')::date
   where grupo_id = p_grupo and perro_id = p_perro and coalesce(activo, true);
  if not found then raise exception 'perro_invalido'; end if;
  delete from public.prestaciones p where p.grupo_id = p_grupo and p.perro_id = p_perro and public.agenda_editable(p);
  perform public.notificacion_crear(v_neg, 'cancelacion', p_grupo, 'El cliente retiró a ' || v_nombre || ' de una salida fija.', 'office');
end;
$$;

-- Only a clean account gets here: nothing to cancel. Pending proposals for his dogs are declined.
create or replace function public.cuenta_eliminar() returns timestamptz
  language plpgsql security definer set search_path = '' as
$$
declare
  v_uid    uuid := auth.uid();
  v_hoy    date := (now() at time zone 'America/Bogota')::date;
  v_motivo text;
  v_cuando timestamptz;
  v_sol    uuid;
begin
  if v_uid is null or not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  select eliminar_at into v_cuando from public.cuenta_eliminaciones where user_id = v_uid;
  if found then return v_cuando; end if;
  v_motivo := public.cuenta_bloqueo(v_uid);
  if v_motivo is not null then raise exception 'cuenta_pendiente:%', v_motivo; end if;

  update public.propuestas set estado = 'rechazada'
   where estado = 'pendiente' and perro_id in (select public.perros_solo_mios(v_uid));

  v_cuando := now() + interval '30 days';
  insert into public.solicitudes_datos (user_id, tipo, detalle, vence_at, estado, respondida_at, respuesta)
    values (v_uid, 'supresion', 'Eliminación de la cuenta desde la app.', public.dias_habiles_sumar(v_hoy, 15), 'respondida', now(),
            'Cuenta desactivada: se elimina el ' || to_char(v_cuando at time zone 'America/Bogota', 'DD/MM/YYYY')
            || ' si no vuelves a entrar. Se conservan sin tus datos los registros contables, de servicios y de incidentes.')
    returning id into v_sol;
  insert into public.cuenta_eliminaciones (user_id, eliminar_at, solicitud_id) values (v_uid, v_cuando, v_sol);
  return v_cuando;
end;
$$;

revoke execute on function public.perros_solo_mios(uuid) from public, anon, authenticated;
revoke execute on function public.cuenta_pendientes(), public.cliente_plan_cancelar(uuid), public.cliente_salida_retirar(uuid, uuid) from public, anon;
grant execute on function public.cuenta_pendientes(), public.cliente_plan_cancelar(uuid), public.cliente_salida_retirar(uuid, uuid) to authenticated;
