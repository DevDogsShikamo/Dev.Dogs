-- Security audit 2026-12-08, block 3: money and the client's approval.
--   ATK-4   reservar accepted a monthly-plan service for a dog without a plan; prestacion_cobro priced it 0 and not
--           chargeable: free walks. A monthly service is now booked only inside an active (or cancelled, still
--           running) plan of that dog and service covering the date (plan_requerido). reserva_reprogramar books
--           through reservar, so it follows.
--   ATK-7   the same booking could be made twice (double charge; one client filling a walker's slot of 8). reservar
--           refuses a second live booking of the same dog, service, outing and day (reserva_duplicada), under a lock.
--   ATK-6   an owner wrote grupo_membresias and grupos directly: enrolling a client's dog in a recurring outing
--           without the client's approval (skipping propuestas), or making a walker of another business the walker
--           of his outing (that walker then sees the outing, cannot delete his account, and his slot of 8 at his own
--           business fills). Memberships and group edits go only through the RPCs, which check all that
--           (grupo_agregar_perro, grupo_quitar_perro, grupo_actualizar, grupo_asignar, grupo_set_hora,
--           grupo_eliminar). The app still creates a group directly: a trigger keeps its walker and service inside
--           the business. The cap of 8 counts the walker's walks of this business only.
--   ATK-15  every table created later was fully granted to authenticated by default (one forgotten RLS = open
--           table). Default grants are removed, and so are the TRUNCATE / TRIGGER / REFERENCES / MAINTAIN grants
--           nobody uses.

create or replace function public.reservar(p_perro uuid, p_servicio uuid, p_grupo uuid, p_fecha date)
  returns uuid language plpgsql security definer set search_path = '' as
$$
declare
  v_neg  uuid := public.my_negocio();
  v_hoy  date := (now() at time zone 'America/Bogota')::date;
  v_tipo text; v_modelo text; v_gserv uuid; v_cuid uuid; v_hora text; v_id uuid;
begin
  if auth.uid() is null or v_neg is null or not public.owns_dog(p_perro) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if public.my_rol() = 'cliente' and not public.aceptado('aviso_rol') then raise exception 'aviso_rol_pendiente'; end if;
  if public.my_rol() = 'cliente' and public.politica_negocio_vigente(v_neg) is not null and not public.aceptado('politica_negocio') then
    raise exception 'politica_negocio_pendiente';
  end if;
  if not exists (select 1 from public.negocio_identidad where negocio_id = v_neg) then raise exception 'negocio_sin_identidad'; end if;
  if not exists (select 1 from public.perros where id = p_perro and negocio_id = v_neg and coalesce(activo, true)) then
    raise exception 'perro_invalido';
  end if;
  select tipo, modelo_cobro into v_tipo, v_modelo from public.servicios
    where id = p_servicio and negocio_id = v_neg and coalesce(activo, true) and tipo not in ('comida', 'accesorio');
  if not found then raise exception 'servicio_invalido'; end if;
  if p_grupo is not null then
    select servicio_id, cuidador_id, hora into v_gserv, v_cuid, v_hora from public.grupos
      where id = p_grupo and negocio_id = v_neg and coalesce(activo, true);
    if not found or v_gserv is distinct from p_servicio then raise exception 'grupo_invalido'; end if;
  end if;
  if p_fecha is null or p_fecha < v_hoy or p_fecha > v_hoy + 365 then raise exception 'fecha_invalida'; end if;
  if v_modelo = 'mensual' and not exists (
       select 1 from public.suscripciones s
        where s.perro_id = p_perro and s.servicio_id = p_servicio and s.negocio_id = v_neg and s.estado in ('activa', 'cancelada')
          and coalesce(s.inicio, p_fecha) <= p_fecha and (s.fin is null or s.fin >= p_fecha)) then
    raise exception 'plan_requerido';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_perro::text || '|' || p_fecha::text, 2481));
  if exists (select 1 from public.prestaciones x
              where x.perro_id = p_perro and x.servicio_id = p_servicio and x.fecha = p_fecha
                and x.grupo_id is not distinct from p_grupo and x.estado not in ('cancelado', 'no_asistio')) then
    raise exception 'reserva_duplicada';
  end if;

  insert into public.prestaciones (negocio_id, perro_id, servicio_id, grupo_id, tipo, cuidador_id, fecha, estado, detalle)
    values (v_neg, p_perro, p_servicio, p_grupo, v_tipo, v_cuid, p_fecha, 'programado',
            case when p_grupo is null then '{}'::jsonb else jsonb_build_object('hora', v_hora) end)
    returning id into v_id;
  return v_id;
end;
$$;

-- Groups: created by the app (insert), changed only through the RPCs.
revoke insert, update, delete on public.grupo_membresias from authenticated;
revoke update, delete on public.grupos from authenticated;

create function public.grupo_guardia() returns trigger
  language plpgsql security definer set search_path = '' as
$$
begin
  if new.cuidador_id is not null and not exists (
       select 1 from public.profiles where id = new.cuidador_id and negocio_id = new.negocio_id
       union all select 1 from public.negocios where id = new.negocio_id and owner_id = new.cuidador_id) then
    raise exception 'cuidador_invalido' using errcode = '23514';
  end if;
  if new.servicio_id is not null and not exists (select 1 from public.servicios where id = new.servicio_id and negocio_id = new.negocio_id) then
    raise exception 'servicio_invalido' using errcode = '23514';
  end if;
  if new.hora is not null and new.hora !~ '^([01]\d|2[0-3]):[0-5]\d$' then raise exception 'hora_invalida' using errcode = '23514'; end if;
  return new;
end;
$$;
create trigger trg_grupo_guardia before insert or update of cuidador_id, servicio_id, hora, negocio_id on public.grupos
  for each row execute function public.grupo_guardia();

create or replace function public.prestacion_ley_kiara() returns trigger
  language plpgsql security definer set search_path = '' as
$$
declare
  v_hora    text := coalesce(new.detalle->>'hora', '');
  v_n       integer;
  v_celo    boolean;
  v_enfermo boolean;
begin
  -- art. 7 and 9.7: a female in heat or a dog with a contagious disease stays home.
  if new.tipo in ('paseo', 'guarderia', 'adiestramiento') and new.estado in ('recibido', 'en_curso')
     and (tg_op = 'INSERT' or old.estado is distinct from new.estado) then
    select en_celo, enfermedad_contagiosa into v_celo, v_enfermo from public.perros where id = new.perro_id;
    if v_celo or v_enfermo then
      if tg_op = 'UPDATE' then return null; end if;
      if v_celo then raise exception 'perro_en_celo' using errcode = '23514'; end if;
      raise exception 'perro_enfermo' using errcode = '23514';
    end if;
  end if;

  -- 9.6: eight dogs per walker and outing (of this business: another business cannot fill his slot).
  if new.tipo = 'paseo' and new.cuidador_id is not null and new.fecha is not null
     and new.estado not in ('no_asistio', 'cancelado')
     and (tg_op = 'INSERT'
          or old.cuidador_id is distinct from new.cuidador_id or old.fecha is distinct from new.fecha
          or coalesce(old.detalle->>'hora', '') <> v_hora or old.tipo is distinct from new.tipo
          or old.estado in ('no_asistio', 'cancelado')) then
    perform pg_advisory_xact_lock(hashtextextended(new.cuidador_id::text || '|' || new.fecha::text || '|' || v_hora, 2480));
    select count(*) into v_n from public.prestaciones p
      where p.cuidador_id = new.cuidador_id and p.negocio_id = new.negocio_id and p.fecha = new.fecha and p.tipo = 'paseo'
        and coalesce(p.detalle->>'hora', '') = v_hora
        and p.estado not in ('no_asistio', 'cancelado')
        and p.id is distinct from new.id;
    if v_n >= 8 then raise exception 'paseador_lleno' using errcode = '23514'; end if;
  end if;
  return new;
end;
$$;

-- Nothing new is granted by default; leftovers nobody uses go.
alter default privileges for role postgres in schema public revoke all on tables from authenticated, anon;
alter default privileges for role postgres in schema public revoke all on sequences from authenticated, anon;
revoke truncate, trigger, references, maintain on all tables in schema public from authenticated, anon;
revoke all on sequence public.registro_legal_id_seq, public.invitacion_intentos_id_seq from authenticated, anon;
