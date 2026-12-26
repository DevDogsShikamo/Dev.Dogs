-- WhatsApp bot, free text (docs/sdd/TASK-031.md). The webhook now reads each message with the dogs of that day at hand, so
-- the attendance arrives as walk ids instead of names, and what is not clear is asked in the chat before it is recorded.
--   whatsapp_contexto    who writes, and what is needed to read him: the walks of the day, the dogs' names, the nicknames
--   whatsapp_asistencia  marks those walks; what the bot recorded can be corrected by writing again
--   whatsapp_apodo       "rufi es Ruffo": how the team calls a dog
-- Two fixes to 20261222100001_whatsapp.sql:
--   whatsapp_mensajes kept the client's phone; phones live only in contactos (RV-6b), and it outlived the client's account.
--   A request and its confirmation are now paired by the client.
--   A frozen or unverified account could still use the bot: the person must have an enabled account, as in my_negocio().

drop function public.whatsapp_asistencia(text, text, text, bigint, jsonb, jsonb);
drop function public.whatsapp_buscar(uuid, date, uuid, text, text);

alter table public.whatsapp_mensajes drop column telefono;                -- its index goes with it
create index on public.whatsapp_mensajes (autor, created_at desc);

create table public.whatsapp_apodos (
  id         uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios (id) on delete cascade,
  autor      uuid references public.profiles (id) on delete cascade,      -- a walker's own nickname; null serves the whole business
  apodo      text not null check (apodo = public.wa_norm(apodo) and length(apodo) between 3 and 40),
  perro_id   uuid not null references public.perros (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique nulls not distinct (negocio_id, autor, apodo)
);
create index on public.whatsapp_apodos (perro_id);
create index on public.whatsapp_apodos (autor);
alter table public.whatsapp_apodos enable row level security;
revoke all on public.whatsapp_apodos from public, anon, authenticated;

create or replace function public.whatsapp_persona(p_neg uuid, p_tel text) returns table (id uuid, rol text)
  language sql stable security definer set search_path = '' as
$$
  with t as (select right(regexp_replace(coalesce(p_tel, ''), '\D', '', 'g'), 10) tel),
       c as (select k.user_id id, k.rol from public.contactos k, t
              where k.negocio_id = p_neg and length(t.tel) = 10
                and right(regexp_replace(coalesce(k.telefono, ''), '\D', '', 'g'), 10) = t.tel)
  select c.id, c.rol from c where (select count(*) from c) = 1 and public.cuenta_habilitada(c.id)
$$;

-- Who writes to that number: his business, whether he is of its team (owner, office, walker) and, for a company walker, himself
-- in solo: he reads and marks only his own walks. No row: nobody. p_de null = typed in the business's own app: the owner.
create function public.whatsapp_remitente(p_numero text, p_de text) returns table (neg uuid, persona uuid, equipo boolean, solo uuid)
  language sql stable security definer set search_path = '' as
$$
  select b.id, q.id, q.id = b.owner_id or q.rol in ('empresa', 'paseador'), case when q.id <> b.owner_id and q.rol = 'paseador' then q.id end
    from public.whatsapp_numeros n
    join public.negocios b on b.id = n.negocio_id
    cross join lateral (select b.owner_id id, null::text rol where p_de is null and public.cuenta_habilitada(b.owner_id)
                        union all select x.id, x.rol from public.whatsapp_persona(b.id, p_de) x) q
   where n.phone_number_id = p_numero
$$;

-- The webhook's reader gets every dog's name of the business, so that "Nina", of another walker, is not taken for a misspelt
-- "Nino"; the reply never tells a walker which of the names he does not walk exist.
create function public.whatsapp_contexto(p_numero text, p_de text, p_fecha date) returns jsonb
  language plpgsql stable security definer set search_path = '' as
$$
declare
  v_hoy date := (now() at time zone 'America/Bogota')::date;
  w     record;
begin
  select * into w from public.whatsapp_remitente(p_numero, p_de);
  if w.neg is null then return jsonb_build_object('estado', 'desconocido'); end if;
  if not w.equipo then
    return jsonb_build_object('estado', 'ok', 'equipo', false, 'perros', coalesce(
      (select jsonb_agg(d.nombre) from public.perros d join public.perro_duenos pd on pd.perro_id = d.id
        where pd.dueno_id = w.persona and pd.estado = 'activo' and d.negocio_id = w.neg and coalesce(d.activo, true)), '[]'));
  end if;
  if p_fecha is null or p_fecha not between v_hoy - 1 and v_hoy then return jsonb_build_object('estado', 'fuera_de_ventana'); end if;
  return jsonb_build_object('estado', 'ok', 'equipo', true, 'solo', w.solo is not null,
    'paseos', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'perro', d.nombre, 'grupo', coalesce(g.nombre, ''),
                                 'hora', coalesce(nullif(p.detalle->>'hora', ''), g.hora, ''), 'estado', p.estado) order by d.nombre, p.id)
                          from public.prestaciones p join public.perros d on d.id = p.perro_id left join public.grupos g on g.id = p.grupo_id
                         where p.negocio_id = w.neg and p.fecha = p_fecha and p.tipo = 'paseo' and p.estado <> 'cancelado'
                           and (w.solo is null or p.cuidador_id = w.solo)), '[]'),
    'perros', coalesce((select jsonb_agg(d.nombre) from public.perros d where d.negocio_id = w.neg and coalesce(d.activo, true)), '[]'),
    -- What the bot asked him last, for the answers with no name.
    'pregunta', coalesce((select case when m.created_at > now() - interval '3 hours' then m.resultado->'pregunta' end from public.whatsapp_mensajes m
                           where m.autor = w.persona and m.negocio_id = w.neg and m.tipo = 'asistencia' order by m.created_at desc limit 1), '[]'),
    -- A walker's own nickname comes before the business's.
    'apodos', coalesce((select jsonb_agg(jsonb_build_object('apodo', a.apodo, 'perro', d.nombre))
                          from (select distinct on (x.apodo) x.apodo, x.perro_id from public.whatsapp_apodos x
                                 where x.negocio_id = w.neg and (x.autor is null or x.autor = w.solo) order by x.apodo, x.autor nulls last) a
                          join public.perros d on d.id = a.perro_id and coalesce(d.activo, true)), '[]'));
end;
$$;

-- p_si: walks done; p_no: [{id, motivo}] walks not done. Open walks are marked. What the bot itself recorded is corrected, unless
-- it is already charged. What was marked in the app stays, and comes back in "igual". p_pregunta: the walks the reply asks for,
-- so that a bare "sí" can be understood. p_dudas: names not understood in a list typed in the business's app, where nobody can be
-- asked: they go to the bell.
create function public.whatsapp_asistencia(p_numero text, p_wamid text, p_de text, p_fecha date, p_si uuid[], p_no jsonb,
                                           p_pregunta uuid[] default '{}', p_dudas text[] default '{}')
  returns jsonb language plpgsql security definer set search_path = '' as
$$
declare
  v_hoy   date := (now() at time zone 'America/Bogota')::date;
  w       record;
  v_ref   uuid;
  x       record;
  p       record;
  v_si    uuid[] := '{}';
  v_no    uuid[] := '{}';
  v_igual uuid[] := '{}';
  v_n     integer := 0;
  v_res   jsonb;
begin
  select * into w from public.whatsapp_remitente(p_numero, p_de);
  if not coalesce(w.equipo, false) then return jsonb_build_object('estado', 'desconocido'); end if;
  if p_fecha is null or p_fecha not between v_hoy - 1 and v_hoy then return jsonb_build_object('estado', 'fuera_de_ventana'); end if;
  insert into public.whatsapp_mensajes (wamid, negocio_id, tipo, autor) values (p_wamid, w.neg, 'asistencia', w.persona)
    on conflict (wamid) do nothing returning id into v_ref;
  if v_ref is null then return jsonb_build_object('estado', 'repetido'); end if;

  for x in
    select i id, 'finalizado' estado, null motivo from unnest(p_si) i
    union all
    select (e->>'id')::uuid, 'no_asistio', nullif(btrim(left(e->>'motivo', 500)), '') from jsonb_array_elements(p_no) e
    order by 1
  loop
    select a.id, a.estado, a.detalle, coalesce(c.cobrado, false) cobrado into p
      from public.prestaciones a left join public.cobros c on c.prestacion_id = a.id
     where a.id = x.id and a.negocio_id = w.neg and a.fecha = p_fecha and a.tipo = 'paseo' and a.estado <> 'cancelado'
       and (w.solo is null or a.cuidador_id = w.solo)
       for update of a;
    continue when not found;
    if p.estado in ('programado', 'recibido', 'en_curso')
       or (p.detalle->>'reportado_por' = 'whatsapp' and not p.cobrado and (p.estado <> x.estado or x.motivo <> coalesce(p.detalle->>'motivo_no_salio', ''))) then
      begin
        update public.prestaciones
           set estado = x.estado,
               detalle = (coalesce(detalle, '{}') - 'motivo_no_salio') || jsonb_build_object('reportado_por', 'whatsapp')
                         || case when x.estado = 'no_asistio' then jsonb_build_object('motivo_no_salio', coalesce(x.motivo, '')) else '{}' end
         where id = p.id;
        v_n := v_n + 1;
      exception when check_violation then                                 -- the outing filled up meanwhile (paseador_lleno)
        v_igual := v_igual || p.id;
        continue;
      end;
    elsif p.estado <> x.estado then
      v_igual := v_igual || p.id;
      continue;
    end if;
    if x.estado = 'finalizado' then v_si := v_si || p.id; else v_no := v_no || p.id; end if;
  end loop;

  v_res := jsonb_build_object('estado', 'ok', 'si', to_jsonb(v_si), 'no', to_jsonb(v_no), 'igual', to_jsonb(v_igual));
  update public.whatsapp_mensajes set resultado = v_res || jsonb_build_object('pregunta', to_jsonb(p_pregunta)) where wamid = p_wamid;
  if v_n > 0 or cardinality(p_dudas) > 0 then
    perform public.notificacion_crear(w.neg, 'whatsapp', v_ref,
      format('Asistencia por WhatsApp%s: %s salieron, %s no salieron', case when p_fecha < v_hoy then ' (de ayer)' end, cardinality(v_si), cardinality(v_no))
        || case when cardinality(p_dudas) > 0 then '; sin reconocer: ' || array_to_string(p_dudas, ', ') else '' end, 'office');
  end if;
  return v_res;
end;
$$;

-- "rufi es Ruffo". From the owner or the office it serves the whole business; from a walker, only himself and only for the dogs he
-- walks (as walks_dog, 20261013160001). The last one said wins. A nickname never takes the name of a dog.
create function public.whatsapp_apodo(p_numero text, p_de text, p_apodo text, p_perro text) returns jsonb
  language plpgsql security definer set search_path = '' as
$$
declare
  v_hoy   date := (now() at time zone 'America/Bogota')::date;
  v_apodo text := public.wa_norm(p_apodo);
  w       record;
  v_ids   uuid[];
begin
  select * into w from public.whatsapp_remitente(p_numero, p_de);
  if not coalesce(w.equipo, false) then return jsonb_build_object('estado', 'desconocido'); end if;
  if length(v_apodo) not between 3 and 40
     or exists (select 1 from public.perros d where d.negocio_id = w.neg and coalesce(d.activo, true) and public.wa_norm(d.nombre) = v_apodo) then
    return jsonb_build_object('estado', 'apodo_invalido');
  end if;
  select coalesce(array_agg(d.id), '{}') into v_ids from public.perros d
   where d.negocio_id = w.neg and coalesce(d.activo, true) and public.wa_norm(d.nombre) = public.wa_norm(p_perro)
     and (w.solo is null
          or exists (select 1 from public.prestaciones p where p.perro_id = d.id and p.cuidador_id = w.solo and p.fecha >= v_hoy - 1)
          or exists (select 1 from public.grupo_membresias m join public.grupos g on g.id = m.grupo_id
                      where m.perro_id = d.id and g.cuidador_id = w.solo and coalesce(m.activo, true) and coalesce(g.activo, true)));
  if cardinality(v_ids) <> 1 then return jsonb_build_object('estado', case cardinality(v_ids) when 0 then 'sin_perro' else 'varios_perros' end); end if;
  insert into public.whatsapp_apodos (negocio_id, autor, apodo, perro_id) values (w.neg, w.solo, v_apodo, v_ids[1])
    on conflict (negocio_id, autor, apodo) do update set perro_id = excluded.perro_id;
  return jsonb_build_object('estado', 'ok');
end;
$$;

-- As in 20261222100001, without the phone: the request is found by its author, the client.
create or replace function public.whatsapp_solicitud(p_numero text, p_wamid text, p_de text, p_ts bigint, p_texto text, p_plan jsonb)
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
  insert into public.whatsapp_mensajes (wamid, negocio_id, tipo, autor, plan) values (p_wamid, v_neg, 'solicitud', v_cli, v_plan)
    on conflict (wamid) do nothing returning id into v_ref;
  if v_ref is null then return jsonb_build_object('estado', 'repetido'); end if;
  return jsonb_build_object('estado', 'ok');
end;
$$;

create or replace function public.whatsapp_confirmar(p_numero text, p_wamid text, p_ts bigint, p_para text, p_texto text, p_plan jsonb)
  returns jsonb language plpgsql security definer set search_path = '' as
$$
declare
  v_neg    uuid;
  v_cli    uuid;
  v_rol    text;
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
  select neg into v_neg from public.whatsapp_remitente(p_numero, null);   -- the owner's account must be enabled too
  if v_neg is null then return jsonb_build_object('estado', 'numero_desconocido'); end if;
  insert into public.whatsapp_mensajes (wamid, negocio_id, tipo, plan) values (p_wamid, v_neg, 'confirmacion', v_conf)
    on conflict (wamid) do nothing returning id into v_ref;
  if v_ref is null then return jsonb_build_object('estado', 'repetido'); end if;

  select w.id, w.rol into v_cli, v_rol from public.whatsapp_persona(v_neg, p_para) w;
  if v_cli is null or v_rol <> 'cliente' then
    v_res := jsonb_build_object('estado', 'cliente_desconocido');
    v_resumen := 'WhatsApp: confirmaste una programación a un número que no es de ningún cliente; no se programó nada';
  else
    select * into r from public.whatsapp_mensajes
     where negocio_id = v_neg and tipo = 'solicitud' and autor = v_cli and usada_por is null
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

revoke execute on function public.whatsapp_remitente(text, text), public.whatsapp_contexto(text, text, date),
  public.whatsapp_asistencia(text, text, text, date, uuid[], jsonb, uuid[], text[]), public.whatsapp_apodo(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.whatsapp_contexto(text, text, date),
  public.whatsapp_asistencia(text, text, text, date, uuid[], jsonb, uuid[], text[]), public.whatsapp_apodo(text, text, text, text) to service_role;
