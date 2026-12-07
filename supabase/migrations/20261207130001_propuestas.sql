-- Proposals (docs/sdd/TASK-030.md, phase C, D3). The client books by himself; the business (owner, office staff,
-- the independent walker) schedules or changes a client's walk only through a proposal the client approves:
--   reserva      book a service or an outing on a date          approve -> reservar(...)            as the client
--   reprogramar  move one booking to another date               approve -> reserva_reprogramar(...) as the client
--   salida       join a fixed outing (or change its weekdays)   approve -> grupo_agregar_perro_aplicar
--   mover        move to another outing, solo hoy or siempre    approve -> mover_perro_aplicar
-- The walker decides outing hours: grupo_set_hora / bloque_reprogramar stay internal. A dog with no active owner has
-- nobody to ask: a salida / mover proposal is applied at once (estado 'aplicada'); a booking needs an owner.
-- grupo_agregar_perro and mover_perro keep their signatures and guards and refuse an owned dog (requiere_aprobacion);
-- their bodies move unchanged (rewritten from the live definitions) into the internal *_aplicar functions.
-- Nobody writes prestaciones directly through the API any more (every write path is an RPC).

create table public.propuestas (
  id            uuid primary key default gen_random_uuid(),
  negocio_id    uuid not null references public.negocios (id) on delete cascade,
  perro_id      uuid not null references public.perros (id) on delete cascade,
  tipo          text not null check (tipo in ('reserva', 'reprogramar', 'salida', 'mover')),
  servicio_id   uuid references public.servicios (id) on delete set null,
  grupo_id      uuid references public.grupos (id) on delete set null,
  prestacion_id uuid references public.prestaciones (id) on delete set null,
  fecha         date,
  modo          text check (modo in ('hoy', 'siempre')),
  dias          integer[],
  estado        text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada', 'aplicada')),
  creado_por    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  respondida_at timestamptz,
  resultado_id  uuid
);
create index on public.propuestas (perro_id, estado);
create index on public.propuestas (negocio_id, created_at desc);
alter table public.propuestas enable row level security;
revoke all on public.propuestas from public, anon, authenticated;

-- ---- the outing functions: internal body + guarded wrapper ----------------------------------------------------
do $$
declare
  d text;
  n text;
begin
  d := pg_get_functiondef('public.grupo_agregar_perro(uuid, uuid, integer[])'::regprocedure);
  n := replace(replace(d, 'public.grupo_agregar_perro(', 'public.grupo_agregar_perro_aplicar('),
               'perform public.assert_gestor(v_neg);', '');
  if n = d or position('assert_gestor' in n) > 0 then raise exception 'TASK-030: grupo_agregar_perro changed shape'; end if;
  execute n;

  d := pg_get_functiondef('public.mover_perro(uuid, uuid, text, date)'::regprocedure);
  n := replace(replace(d, 'public.mover_perro(', 'public.mover_perro_aplicar('),
               'perform public.assert_gestor(v_neg);', '');
  if n = d or position('assert_gestor' in n) > 0 then raise exception 'TASK-030: mover_perro changed shape'; end if;
  execute n;
end $$;

create function public.perro_tiene_dueno(p_perro uuid) returns boolean
  language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.perro_duenos where perro_id = p_perro and estado = 'activo') $$;

-- A dog of another business is refused as before (perro_invalido), before the owner check, so the answer never tells
-- whether a foreign dog has an owner.
create or replace function public.grupo_agregar_perro(p_grupo uuid, p_perro uuid, p_dias integer[] default null)
  returns integer language plpgsql security definer set search_path = '' as
$$
declare
  v_neg uuid := (select negocio_id from public.grupos where id = p_grupo);
begin
  perform public.assert_gestor(v_neg);
  if exists (select 1 from public.perros where id = p_perro and negocio_id = v_neg) and public.perro_tiene_dueno(p_perro) then
    raise exception 'requiere_aprobacion';
  end if;
  return public.grupo_agregar_perro_aplicar(p_grupo, p_perro, p_dias);
end;
$$;

create or replace function public.mover_perro(p_perro uuid, p_grupo uuid, p_modo text, p_fecha date)
  returns void language plpgsql security definer set search_path = '' as
$$
declare
  v_neg uuid := (select negocio_id from public.grupos where id = p_grupo);
begin
  perform public.assert_gestor(v_neg);
  if exists (select 1 from public.perros where id = p_perro and negocio_id = v_neg) and public.perro_tiene_dueno(p_perro) then
    raise exception 'requiere_aprobacion';
  end if;
  perform public.mover_perro_aplicar(p_perro, p_grupo, p_modo, p_fecha);
end;
$$;

-- ---- proposals -------------------------------------------------------------------------------------------------
create function public.propuesta_crear(p_tipo text, p_perro uuid, p_fecha date default null, p_servicio uuid default null,
                                       p_grupo uuid default null, p_prestacion uuid default null, p_modo text default null,
                                       p_dias integer[] default null)
  returns jsonb language plpgsql security definer set search_path = '' as
$$
declare
  v_neg   uuid;
  v_hoy   date := (now() at time zone 'America/Bogota')::date;
  v_dueno boolean;
  v_id    uuid;
  r       record;
begin
  select negocio_id into v_neg from public.perros where id = p_perro and coalesce(activo, true);
  perform public.assert_gestor(v_neg);  -- also refuses an unknown dog, with the same error
  if p_tipo is null or p_tipo not in ('reserva', 'reprogramar', 'salida', 'mover') then raise exception 'tipo_invalido'; end if;
  v_dueno := public.perro_tiene_dueno(p_perro);

  if p_tipo in ('reserva', 'reprogramar', 'mover') and (p_fecha is null or p_fecha < v_hoy or p_fecha > v_hoy + 365) then
    raise exception 'fecha_invalida';
  end if;
  if p_tipo in ('salida', 'mover') and not exists (select 1 from public.grupos where id = p_grupo and negocio_id = v_neg and coalesce(activo, true)) then
    raise exception 'grupo_invalido';
  end if;
  if p_tipo = 'mover' and (p_modo is null or p_modo not in ('hoy', 'siempre')) then raise exception 'modo_invalido'; end if;
  if p_tipo = 'salida' and p_dias is not null
     and (cardinality(p_dias) = 0 or exists (select 1 from unnest(p_dias) x where x is null or x not between 1 and 7)) then
    raise exception 'dias_invalidos';
  end if;
  if p_tipo = 'reserva' then
    if not v_dueno then raise exception 'perro_sin_dueno'; end if;
    if p_servicio is null and p_grupo is null then raise exception 'servicio_invalido'; end if;
    if p_grupo is not null and exists (select 1 from public.prestaciones x where x.perro_id = p_perro and x.grupo_id = p_grupo
                                        and x.fecha = p_fecha and x.estado <> 'cancelado') then
      raise exception 'fecha_ocupada';
    end if;
  end if;
  if p_tipo = 'reprogramar' then
    if not v_dueno then raise exception 'perro_sin_dueno'; end if;
    select fecha, estado into r from public.prestaciones where id = p_prestacion and perro_id = p_perro and negocio_id = v_neg;
    if not found or r.estado <> 'programado' or r.fecha < v_hoy then raise exception 'reserva_no_reprogramable'; end if;
    if p_fecha = r.fecha then raise exception 'fecha_invalida'; end if;
  end if;
  if p_tipo in ('reserva', 'reprogramar', 'mover') and public.negocio_cerrado(v_neg, p_fecha) then
    raise exception 'negocio_cerrado';
  end if;
  if exists (select 1 from public.propuestas x where x.perro_id = p_perro and x.estado = 'pendiente' and x.tipo = p_tipo
              and x.fecha is not distinct from p_fecha and x.grupo_id is not distinct from p_grupo
              and x.prestacion_id is not distinct from p_prestacion and x.servicio_id is not distinct from p_servicio) then
    raise exception 'propuesta_duplicada';
  end if;

  insert into public.propuestas (negocio_id, perro_id, tipo, servicio_id, grupo_id, prestacion_id, fecha, modo, dias, creado_por,
                                 estado, respondida_at)
    values (v_neg, p_perro, p_tipo, p_servicio, p_grupo, p_prestacion, p_fecha, p_modo, p_dias, auth.uid(),
            case when v_dueno then 'pendiente' else 'aplicada' end, case when v_dueno then null else now() end)
    returning id into v_id;
  if not v_dueno then
    if p_tipo = 'salida' then perform public.grupo_agregar_perro_aplicar(p_grupo, p_perro, p_dias);
    else perform public.mover_perro_aplicar(p_perro, p_grupo, p_modo, p_fecha);
    end if;
  end if;
  return jsonb_build_object('id', v_id, 'estado', case when v_dueno then 'pendiente' else 'aplicada' end);
end;
$$;

-- The client (any active owner of the dog) approves or rejects. An unknown id and someone else's give the same 42501.
-- Approving runs the booking as the client, so every rule of reservar / reserva_reprogramar applies (notice, policy,
-- identity, closure, capacity); if it fails the proposal stays pending.
create function public.propuesta_responder(p_id uuid, p_aprobar boolean) returns uuid
  language plpgsql security definer set search_path = '' as
$$
declare
  r     public.propuestas%rowtype;
  v_hoy date := (now() at time zone 'America/Bogota')::date;
  v_res uuid;
begin
  select * into r from public.propuestas where id = p_id for update;
  if auth.uid() is null or not found or not public.owns_dog(r.perro_id) or r.negocio_id is distinct from public.my_negocio() then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if r.estado <> 'pendiente' then raise exception 'propuesta_respondida'; end if;
  if r.fecha is not null and r.fecha < v_hoy then
    raise exception 'propuesta_vencida';  -- past proposals are hidden from the client's list
  end if;
  if not coalesce(p_aprobar, false) then
    update public.propuestas set estado = 'rechazada', respondida_at = now() where id = p_id;
    return null;
  end if;
  if r.tipo = 'reserva' then v_res := public.reservar(r.perro_id, r.servicio_id, r.grupo_id, r.fecha);
  elsif r.tipo = 'reprogramar' then v_res := public.reserva_reprogramar(r.prestacion_id, r.fecha);
  elsif r.tipo = 'salida' then perform public.grupo_agregar_perro_aplicar(r.grupo_id, r.perro_id, r.dias);
  else perform public.mover_perro_aplicar(r.perro_id, r.grupo_id, r.modo, r.fecha);
  end if;
  update public.propuestas set estado = 'aprobada', respondida_at = now(), resultado_id = v_res where id = p_id;
  return v_res;
end;
$$;

-- The client's pending proposals (dates from today on), newest first, with what he needs to decide.
create function public.propuestas_mias()
  returns table (id uuid, tipo text, perro text, servicio text, grupo text, hora text, zona text, fecha date, fecha_antes date,
                 modo text, dias integer[], created_at timestamptz)
  language sql stable security definer set search_path = '' as
$$
  select x.id, x.tipo, p.nombre, coalesce(s.nombre, gs.nombre), g.nombre, g.hora, g.zona, x.fecha, pr.fecha, x.modo, x.dias, x.created_at
    from public.propuestas x
    join public.perros p on p.id = x.perro_id
    left join public.grupos g on g.id = x.grupo_id
    left join public.servicios s on s.id = x.servicio_id
    left join public.servicios gs on gs.id = g.servicio_id
    left join public.prestaciones pr on pr.id = x.prestacion_id
   where auth.uid() is not null and x.estado = 'pendiente' and public.owns_dog(x.perro_id)
     and x.negocio_id = public.my_negocio()
     and (x.fecha is null or x.fecha >= (now() at time zone 'America/Bogota')::date)
   order by x.created_at desc, x.id desc
$$;

-- The proposals the business sent in the last 30 days (owner, office staff, independent walker).
create function public.propuestas_negocio()
  returns table (id uuid, tipo text, perro text, servicio text, grupo text, fecha date, modo text, estado text, created_at timestamptz)
  language plpgsql stable security definer set search_path = '' as
$$
begin
  perform public.assert_gestor(public.my_negocio());
  return query
    select x.id, x.tipo, p.nombre, coalesce(s.nombre, gs.nombre), g.nombre, x.fecha, x.modo, x.estado, x.created_at
      from public.propuestas x
      join public.perros p on p.id = x.perro_id
      left join public.grupos g on g.id = x.grupo_id
      left join public.servicios s on s.id = x.servicio_id
      left join public.servicios gs on gs.id = g.servicio_id
     where x.negocio_id = public.my_negocio() and x.created_at > now() - interval '30 days'
     order by x.created_at desc, x.id desc
     limit 100;
end;
$$;

-- Every walk is written through an RPC (definer): no direct INSERT / UPDATE / DELETE through the API.
revoke insert, update, delete on public.prestaciones from authenticated, anon;

revoke execute on function public.grupo_agregar_perro_aplicar(uuid, uuid, integer[]), public.mover_perro_aplicar(uuid, uuid, text, date),
  public.perro_tiene_dueno(uuid) from public, anon, authenticated;
revoke execute on function public.propuesta_crear(text, uuid, date, uuid, uuid, uuid, text, integer[]),
  public.propuesta_responder(uuid, boolean), public.propuestas_mias(), public.propuestas_negocio() from public, anon;
grant execute on function public.propuesta_crear(text, uuid, date, uuid, uuid, uuid, text, integer[]),
  public.propuesta_responder(uuid, boolean), public.propuestas_mias(), public.propuestas_negocio() to authenticated;
