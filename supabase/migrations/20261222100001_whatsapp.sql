-- WhatsApp bot (docs/sdd/TASK-031.md). The function whatsapp-webhook reads the business's WhatsApp messages with fixed
-- rules and calls these three RPCs as service_role (nobody else may call them):
--   whatsapp_asistencia  "Grupo 1: Nala, Ruffo / No salieron: Mora (motivo)" from the owner, the office or a walker
--                        -> today's (or yesterday's) walks of those dogs become finalizado / no_asistio
--   whatsapp_solicitud   a client names weekdays ("me sacas a Ruffo lunes y martes en la mañana") -> kept 48 hours
--   whatsapp_confirmar   the business answers the client with the key phrase ("de una, ya te programo…") -> the dog
--                        joins the outings of those days (decision of 2026-12-22: the client's request plus the
--                        business's confirmation, both in the chat, count as the approval D3 asks for)
-- The message text is never stored: only what was understood (dogs, days, hour) and the message id.

create function public.wa_norm(p text) returns text
  language sql immutable set search_path = '' as
$$ select btrim(regexp_replace(translate(lower(coalesce(p, '')), 'áàäâãéèëêíìïîóòöôõúùüûñç', 'aaaaaeeeeiiiiooooouuuunc'),
                               '[^a-z0-9]+', ' ', 'g')) $$;

-- Which business answers on which WhatsApp number (Meta's phone_number_id). Set by support (docs/soporte.md).
create table public.whatsapp_numeros (
  phone_number_id text primary key check (phone_number_id ~ '^[0-9]{5,30}$'),
  negocio_id      uuid not null unique references public.negocios (id) on delete cascade,
  created_at      timestamptz not null default now()
);

create table public.whatsapp_mensajes (
  wamid      text primary key check (length(wamid) between 1 and 200),
  id         uuid not null unique default gen_random_uuid(),
  negocio_id uuid not null references public.negocios (id) on delete cascade,
  tipo       text not null check (tipo in ('asistencia', 'solicitud', 'confirmacion')),
  telefono   text check (telefono ~ '^[0-9]{10}$'),          -- the client's number (last 10 digits), pairs request and confirmation
  autor      uuid references public.profiles (id) on delete set null,
  plan       jsonb,
  resultado  jsonb,
  usada_por  text,                                           -- a request: the confirmation that used it
  created_at timestamptz not null default now()
);
create index on public.whatsapp_mensajes (negocio_id, telefono, created_at desc) where tipo = 'solicitud';
create index on public.whatsapp_mensajes (created_at);
alter table public.whatsapp_numeros enable row level security;
alter table public.whatsapp_mensajes enable row level security;
revoke all on public.whatsapp_numeros, public.whatsapp_mensajes from public, anon, authenticated;

alter table public.notificaciones drop constraint notificaciones_tipo_check;
alter table public.notificaciones add constraint notificaciones_tipo_check
  check (tipo in ('reserva', 'compra', 'cancelacion', 'resena', 'perro_nuevo', 'foto_reporte', 'reprogramacion', 'whatsapp'));

-- The one person of the business with that phone (contactos, last 10 digits). Two people with the same number: nobody.
create function public.whatsapp_persona(p_neg uuid, p_tel text) returns table (id uuid, rol text)
  language sql stable security definer set search_path = '' as
$$
  with t as (select right(regexp_replace(coalesce(p_tel, ''), '\D', '', 'g'), 10) tel),
       c as (select k.user_id id, k.rol from public.contactos k, t
              where k.negocio_id = p_neg and length(t.tel) = 10
                and right(regexp_replace(coalesce(k.telefono, ''), '\D', '', 'g'), 10) = t.tel)
  select c.id, c.rol from c where (select count(*) from c) = 1
$$;

-- Only well-formed days (1..7, franjas m / t) and an HH:MM hour survive.
create function public.whatsapp_plan(p jsonb) returns jsonb
  language sql immutable set search_path = '' as
$$
  select jsonb_build_object(
    'dias', coalesce((select jsonb_agg(jsonb_build_object('dia', d.dia, 'franjas', d.f) order by d.dia)
                        from (select distinct on ((x->>'dia')::int) (x->>'dia')::int dia,
                                     coalesce((select jsonb_agg(distinct f) from jsonb_array_elements_text(
                                                 case when jsonb_typeof(x->'franjas') = 'array' then x->'franjas' else '[]' end) f
                                                where f in ('m', 't')), '[]') f
                                from jsonb_array_elements(case when jsonb_typeof(p->'dias') = 'array' then p->'dias' else '[]' end) x
                               where jsonb_typeof(x) = 'object' and x->>'dia' ~ '^[1-7]$') d), '[]'),
    'hora', case when p->>'hora' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then p->>'hora' end)
$$;

-- The walks of p_fecha of a dog called p_nombre (wa_norm). With a group label, those of that outing; if none is,
-- any of the day (the label is how the business says it, not always the outing's name). A walker sees only his own.
create function public.whatsapp_buscar(p_neg uuid, p_fecha date, p_solo uuid, p_nombre text, p_grupo text) returns uuid[]
  language plpgsql stable security definer set search_path = '' as
$$
declare
  v uuid[];
begin
  for i in 1..2 loop
    select array_agg(p.id) into v
      from public.prestaciones p
      join public.perros d on d.id = p.perro_id
      left join public.grupos g on g.id = p.grupo_id
     where p.negocio_id = p_neg and p.fecha = p_fecha and p.tipo = 'paseo' and p.estado <> 'cancelado'
       and (p_solo is null or p.cuidador_id = p_solo) and public.wa_norm(d.nombre) = p_nombre
       and (i = 2 or coalesce(p_grupo, '') = '' or public.wa_norm(g.nombre) in (p_grupo, 'grupo ' || p_grupo, 'g' || p_grupo));
    exit when v is not null or coalesce(p_grupo, '') = '';
  end loop;
  return coalesce(v, '{}');
end;
$$;

create function public.whatsapp_asistencia(p_numero text, p_wamid text, p_de text, p_ts bigint, p_grupos jsonb, p_no jsonb)
  returns jsonb language plpgsql security definer set search_path = '' as
$$
declare
  v_neg   uuid;
  v_owner uuid;
  v_autor uuid;
  v_rol   text;
  v_solo  uuid;
  v_hoy   date := (now() at time zone 'America/Bogota')::date;
  v_fecha date := coalesce((to_timestamp(p_ts) at time zone 'America/Bogota')::date, (now() at time zone 'America/Bogota')::date);
  v_ref   uuid;
  v_ids   uuid[];
  v_est   text;
  s       integer := 0;
  n       integer := 0;
  v_sin   text[] := '{}';
  v_amb   text[] := '{}';
  g       jsonb;
  x       jsonb;
  nom     text;
  v_res   jsonb;
begin
  select negocio_id into v_neg from public.whatsapp_numeros where phone_number_id = p_numero;
  if v_neg is null then return jsonb_build_object('estado', 'numero_desconocido'); end if;
  select owner_id into v_owner from public.negocios where id = v_neg;
  if p_de is null then
    v_autor := v_owner;  -- typed in the business's own app
  else
    select w.id, w.rol into v_autor, v_rol from public.whatsapp_persona(v_neg, p_de) w;
    if v_autor is null or not (v_autor = v_owner or v_rol in ('empresa', 'paseador')) then
      return jsonb_build_object('estado', 'remitente_desconocido');
    end if;
    if v_autor <> v_owner and v_rol = 'paseador' then v_solo := v_autor; end if;
  end if;
  if v_fecha not between v_hoy - 1 and v_hoy then return jsonb_build_object('estado', 'fuera_de_ventana'); end if;
  insert into public.whatsapp_mensajes (wamid, negocio_id, tipo, autor) values (p_wamid, v_neg, 'asistencia', v_autor)
    on conflict (wamid) do nothing returning id into v_ref;
  if v_ref is null then return jsonb_build_object('estado', 'repetido'); end if;

  for g in select * from jsonb_array_elements(case when jsonb_typeof(p_grupos) = 'array' then p_grupos else '[]' end) loop
    for nom in select public.wa_norm(t) from jsonb_array_elements_text(
                 case when jsonb_typeof(g->'nombres') = 'array' then g->'nombres' else '[]' end) t loop
      continue when nom = '';
      v_ids := public.whatsapp_buscar(v_neg, v_fecha, v_solo, nom, public.wa_norm(g->>'grupo'));
      if cardinality(v_ids) = 0 then v_sin := v_sin || nom; continue; end if;
      if cardinality(v_ids) > 1 then v_amb := v_amb || nom; continue; end if;
      update public.prestaciones
         set estado = 'finalizado', detalle = coalesce(detalle, '{}'::jsonb) || jsonb_build_object('reportado_por', 'whatsapp')
       where id = v_ids[1] and estado in ('programado', 'recibido', 'en_curso')
      returning estado into v_est;
      -- Already finished counts; a walk marked as not done is left for the business to fix in the app.
      if v_est is not null or exists (select 1 from public.prestaciones where id = v_ids[1] and estado = 'finalizado') then s := s + 1;
      else v_sin := v_sin || nom;
      end if;
      v_est := null;
    end loop;
  end loop;

  for x in select * from jsonb_array_elements(case when jsonb_typeof(p_no) = 'array' then p_no else '[]' end) loop
    nom := public.wa_norm(x->>'nombre');
    continue when nom = '';
    v_ids := public.whatsapp_buscar(v_neg, v_fecha, v_solo, nom, null);
    if cardinality(v_ids) = 0 then v_sin := v_sin || nom; continue; end if;
    if cardinality(v_ids) > 1 then v_amb := v_amb || nom; continue; end if;
    update public.prestaciones
       set estado = 'no_asistio',
           detalle = coalesce(detalle, '{}'::jsonb)
             || jsonb_build_object('motivo_no_salio', left(coalesce(x->>'motivo', ''), 500), 'reportado_por', 'whatsapp')
     where id = v_ids[1] and estado in ('programado', 'recibido', 'en_curso')
    returning estado into v_est;
    if v_est is not null or exists (select 1 from public.prestaciones where id = v_ids[1] and estado = 'no_asistio') then n := n + 1;
    else v_sin := v_sin || nom;
    end if;
    v_est := null;
  end loop;

  v_res := jsonb_build_object('estado', 'ok', 'salieron', s, 'no_salieron', n, 'sin_reconocer', to_jsonb(v_sin), 'ambiguos', to_jsonb(v_amb));
  update public.whatsapp_mensajes set resultado = v_res where wamid = p_wamid;
  perform public.notificacion_crear(v_neg, 'whatsapp', v_ref,
    format('Asistencia por WhatsApp: %s salieron, %s no salieron', s, n)
      || case when cardinality(v_sin) + cardinality(v_amb) > 0
              then format('; sin reconocer: %s', array_to_string(v_sin || v_amb, ', ')) else '' end, 'office');
  return v_res;
end;
$$;

-- The active dogs of a client in the business whose name appears in the text (wa_norm, whole words).
create function public.whatsapp_perros_en(p_neg uuid, p_cli uuid, p_texto text) returns uuid[]
  language sql stable security definer set search_path = '' as
$$
  select coalesce(array_agg(d.id order by d.id), '{}')
    from public.perros d join public.perro_duenos pd on pd.perro_id = d.id and pd.dueno_id = p_cli and pd.estado = 'activo'
   where d.negocio_id = p_neg and coalesce(d.activo, true) and public.wa_norm(d.nombre) <> ''
     and position(' ' || public.wa_norm(d.nombre) || ' ' in ' ' || public.wa_norm(p_texto) || ' ') > 0
$$;

create function public.whatsapp_solicitud(p_numero text, p_wamid text, p_de text, p_ts bigint, p_texto text, p_plan jsonb)
  returns jsonb language plpgsql security definer set search_path = '' as
$$
declare
  v_neg  uuid;
  v_cli  uuid;
  v_rol  text;
  v_plan jsonb := public.whatsapp_plan(p_plan);
  v_ref  uuid;
begin
  select negocio_id into v_neg from public.whatsapp_numeros where phone_number_id = p_numero;
  if v_neg is null then return jsonb_build_object('estado', 'numero_desconocido'); end if;
  select w.id, w.rol into v_cli, v_rol from public.whatsapp_persona(v_neg, p_de) w;
  if v_cli is null or v_rol <> 'cliente' then return jsonb_build_object('estado', 'remitente_desconocido'); end if;
  if jsonb_array_length(v_plan->'dias') = 0 then return jsonb_build_object('estado', 'sin_dias'); end if;
  v_plan := v_plan || jsonb_build_object('perros', to_jsonb(public.whatsapp_perros_en(v_neg, v_cli, p_texto)));
  insert into public.whatsapp_mensajes (wamid, negocio_id, tipo, telefono, autor, plan)
    values (p_wamid, v_neg, 'solicitud', right(regexp_replace(p_de, '\D', '', 'g'), 10), v_cli, v_plan)
    on conflict (wamid) do nothing returning id into v_ref;
  if v_ref is null then return jsonb_build_object('estado', 'repetido'); end if;
  return jsonb_build_object('estado', 'ok');
end;
$$;

create function public.whatsapp_confirmar(p_numero text, p_wamid text, p_ts bigint, p_para text, p_texto text, p_plan jsonb)
  returns jsonb language plpgsql security definer set search_path = '' as
$$
declare
  v_neg    uuid;
  v_cli    uuid;
  v_rol    text;
  v_tel    text := right(regexp_replace(coalesce(p_para, ''), '\D', '', 'g'), 10);
  v_conf   jsonb := public.whatsapp_plan(p_plan);
  v_ref    uuid;
  r        public.whatsapp_mensajes%rowtype;
  v_hora   text;
  v_perros uuid[];
  v_dias   jsonb := '[]';
  v_fuera  integer[] := '{}';
  v_mapa   jsonb := '{}';     -- {perro: {grupo: [dias]}}
  v_sin    text[] := '{}';
  v_hechos text[] := '{}';
  v_err    text[] := '{}';
  d        jsonb;
  f        text;
  v_pid    uuid;
  v_g      uuid[];
  v_gid    text;
  v_rec    jsonb;
  v_nuevos integer[];
  v_res    jsonb;
  v_resumen text;
  dnom     text[] := array['lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'dom'];
begin
  select negocio_id into v_neg from public.whatsapp_numeros where phone_number_id = p_numero;
  if v_neg is null then return jsonb_build_object('estado', 'numero_desconocido'); end if;
  insert into public.whatsapp_mensajes (wamid, negocio_id, tipo, telefono, plan)
    values (p_wamid, v_neg, 'confirmacion', case when length(v_tel) = 10 then v_tel end, v_conf)
    on conflict (wamid) do nothing returning id into v_ref;
  if v_ref is null then return jsonb_build_object('estado', 'repetido'); end if;

  select w.id, w.rol into v_cli, v_rol from public.whatsapp_persona(v_neg, p_para) w;
  if v_cli is null or v_rol <> 'cliente' then
    v_res := jsonb_build_object('estado', 'cliente_desconocido');
    v_resumen := 'WhatsApp: confirmaste una programación a un número que no es de ningún cliente; no se programó nada';
  else
    select * into r from public.whatsapp_mensajes
     where negocio_id = v_neg and tipo = 'solicitud' and telefono = v_tel and usada_por is null
       and created_at > now() - interval '48 hours'
     order by created_at desc limit 1 for update;
    if not found then
      v_res := jsonb_build_object('estado', 'sin_solicitud');
      v_resumen := 'WhatsApp: confirmaste una programación, pero el cliente no pidió días en las últimas 48 horas; no se programó nada';
    end if;
  end if;

  if v_res is null then
    -- Days: the client's. The confirmation may narrow them, never add (a day the client did not ask is reported).
    for d in select * from jsonb_array_elements(r.plan->'dias') loop
      if jsonb_array_length(v_conf->'dias') = 0
         or exists (select 1 from jsonb_array_elements(v_conf->'dias') c where c->>'dia' = d->>'dia') then
        v_dias := v_dias || jsonb_build_array(coalesce(
          (select case when jsonb_array_length(c->'franjas') > 0 then jsonb_set(d, '{franjas}', c->'franjas') end
             from jsonb_array_elements(v_conf->'dias') c where c->>'dia' = d->>'dia'), d));
      end if;
    end loop;
    select coalesce(array_agg((c->>'dia')::int), '{}') into v_fuera from jsonb_array_elements(v_conf->'dias') c
     where not exists (select 1 from jsonb_array_elements(r.plan->'dias') x where x->>'dia' = c->>'dia');
    -- The hour: the business's (the walker decides outing hours, TASK-030), else the client's.
    v_hora := coalesce(v_conf->>'hora', r.plan->>'hora');
    -- Dogs: those the client named that are still his; else those the business named; else his only dog.
    select coalesce(array_agg(x::uuid), '{}') into v_perros from jsonb_array_elements_text(r.plan->'perros') x
     where exists (select 1 from public.perro_duenos pd join public.perros p on p.id = pd.perro_id
                    where pd.perro_id = x::uuid and pd.dueno_id = v_cli and pd.estado = 'activo'
                      and p.negocio_id = v_neg and coalesce(p.activo, true));
    if cardinality(v_perros) = 0 then v_perros := public.whatsapp_perros_en(v_neg, v_cli, p_texto); end if;
    if cardinality(v_perros) = 0 then
      select array_agg(p.id) into v_perros from public.perros p join public.perro_duenos pd on pd.perro_id = p.id
       where pd.dueno_id = v_cli and pd.estado = 'activo' and p.negocio_id = v_neg and coalesce(p.activo, true)
      having count(*) = 1;
    end if;

    if coalesce(cardinality(v_perros), 0) = 0 then
      v_res := jsonb_build_object('estado', 'sin_perro');
      v_resumen := 'WhatsApp: confirmaste una programación, pero no sé de qué perro; no se programó nada';
    elsif jsonb_array_length(v_dias) = 0 then
      v_res := jsonb_build_object('estado', 'sin_dias');
      v_resumen := 'WhatsApp: los días que confirmaste no son los que pidió el cliente; no se programó nada';
    end if;
  end if;

  if v_res is null then
    foreach v_pid in array v_perros loop
      for d in select * from jsonb_array_elements(v_dias) loop
        for f in select unnest(case when v_hora is not null then array['h']
                                    when jsonb_array_length(d->'franjas') = 0 then array['?']
                                    else array(select jsonb_array_elements_text(d->'franjas')) end) loop
          -- The outing: by the hour, or morning (before 12:00) / afternoon; if several, the one the dog already goes to.
          select array_agg(g.id order by g.id) into v_g from public.grupos g
           where g.negocio_id = v_neg and coalesce(g.activo, true)
             and case f when 'h' then g.hora = v_hora when 'm' then g.hora < '12:00' when 't' then g.hora >= '12:00' else false end;
          if cardinality(v_g) > 1 then
            select array_agg(m.grupo_id order by m.grupo_id) into v_g from public.grupo_membresias m
             where m.perro_id = v_pid and m.grupo_id = any(v_g) and coalesce(m.activo, true);
          end if;
          if coalesce(cardinality(v_g), 0) <> 1 then
            v_sin := v_sin || format('%s %s', dnom[(d->>'dia')::int], case f when 'h' then v_hora when 'm' then 'mañana' when 't' then 'tarde' else 'sin hora' end);
            continue;
          end if;
          v_mapa := jsonb_set(v_mapa, array[v_pid::text], coalesce(v_mapa->v_pid::text, '{}'), true);
          v_mapa := jsonb_set(v_mapa, array[v_pid::text, v_g[1]::text],
                              coalesce(v_mapa->v_pid::text->v_g[1]::text, '[]') || to_jsonb((d->>'dia')::int), true);
        end loop;
      end loop;
    end loop;

    -- Adds the days to the dog's membership of each outing (the days it already had stay).
    for v_pid, v_gid, v_rec in
      select p.key::uuid, g.key, g.value from jsonb_each(v_mapa) p, jsonb_each(p.value) g
    loop
      select array(select distinct x from unnest(
               array(select jsonb_array_elements_text(v_rec)::int)
               || coalesce((select array(select array_position(dnom, t) from jsonb_array_elements_text(m.recurrencia->'dias') t)
                              from public.grupo_membresias m
                             where m.grupo_id = v_gid::uuid and m.perro_id = v_pid and coalesce(m.activo, true)
                               and m.recurrencia->>'tipo' = 'semanal'), '{}')) x order by x)
        into v_nuevos;
      if exists (select 1 from public.grupo_membresias m where m.grupo_id = v_gid::uuid and m.perro_id = v_pid
                  and coalesce(m.activo, true) and coalesce(m.recurrencia->>'tipo', 'diario') = 'diario'
                  and m.recurrencia->'dias' is null) then
        v_hechos := v_hechos || (select format('%s ya sale todos los días en %s', p.nombre, g.nombre)
                                   from public.perros p, public.grupos g where p.id = v_pid and g.id = v_gid::uuid);
        continue;
      end if;
      begin
        perform public.grupo_agregar_perro_aplicar(v_gid::uuid, v_pid, v_nuevos);
        v_hechos := v_hechos || (select format('%s en %s (%s)', p.nombre, g.nombre,
                                                (select string_agg(dnom[x::int], ', ' order by x::int) from jsonb_array_elements_text(v_rec) x))
                                   from public.perros p, public.grupos g where p.id = v_pid and g.id = v_gid::uuid);
      exception when others then
        v_err := v_err || (select format('%s en %s: %s', p.nombre, g.nombre, sqlerrm)
                             from public.perros p, public.grupos g where p.id = v_pid and g.id = v_gid::uuid);
      end;
    end loop;

    update public.whatsapp_mensajes set usada_por = p_wamid where wamid = r.wamid;
    v_res := jsonb_build_object('estado', 'ok', 'programados', to_jsonb(v_hechos), 'sin_salida', to_jsonb(v_sin),
                                'dias_no_pedidos', to_jsonb(v_fuera), 'errores', to_jsonb(v_err));
    v_resumen := 'Programado por WhatsApp: ' || coalesce(nullif(array_to_string(v_hechos, '; '), ''), 'nada')
      || case when cardinality(v_sin) > 0 then '; sin salida para: ' || array_to_string(v_sin, ', ') else '' end
      || case when cardinality(v_fuera) > 0 then '; días que el cliente no pidió: '
                || (select string_agg(dnom[x], ', ' order by x) from unnest(v_fuera) x) else '' end
      || case when cardinality(v_err) > 0 then '; errores: ' || array_to_string(v_err, '; ') else '' end;
  end if;

  update public.whatsapp_mensajes set resultado = v_res where wamid = p_wamid;
  perform public.notificacion_crear(v_neg, 'whatsapp', v_ref, v_resumen, 'office');
  return v_res;
end;
$$;

-- An unused request is gone after 7 days; the rest after 2 years [CONFIRMAR con el abogado].
create function public.whatsapp_purgar() returns integer
  language sql security definer set search_path = '' as
$$
  with b as (delete from public.whatsapp_mensajes
              where (tipo = 'solicitud' and usada_por is null and created_at <= now() - interval '7 days')
                 or created_at <= now() - interval '2 years' returning 1)
  select count(*)::integer from b
$$;
select cron.unschedule(jobid) from cron.job where jobname = 'dd_whatsapp_purga';
select cron.schedule('dd_whatsapp_purga', '40 3 * * *', 'select public.whatsapp_purgar()');

revoke execute on function public.wa_norm(text), public.whatsapp_persona(uuid, text), public.whatsapp_plan(jsonb),
  public.whatsapp_buscar(uuid, date, uuid, text, text), public.whatsapp_perros_en(uuid, uuid, text), public.whatsapp_purgar(),
  public.whatsapp_asistencia(text, text, text, bigint, jsonb, jsonb), public.whatsapp_solicitud(text, text, text, bigint, text, jsonb),
  public.whatsapp_confirmar(text, text, bigint, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.whatsapp_asistencia(text, text, text, bigint, jsonb, jsonb),
  public.whatsapp_solicitud(text, text, text, bigint, text, jsonb), public.whatsapp_confirmar(text, text, bigint, text, text, jsonb)
  to service_role;
