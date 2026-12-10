-- Risk analytics, phase 1: for DevDogs only. Explainable rules over recent data, recomputed every night into a
-- snapshot. Nothing here acts on anyone: no blocking, no list, no automatic decision; a person reads a signal and
-- its reason and decides. Businesses and walkers never see it, because a likely-to-not-pay label may be wrong and
-- would prejudice the person. The schema is outside the API and closed to every API role: only the database owner
-- (support through the SQL editor, and the nightly job) reads it.
-- shortcut: fixed thresholds, not a trained model; fit one when there are months of real payments to learn from.

create schema riesgo;
revoke all on schema riesgo from public, anon, authenticated, service_role;

create table riesgo.senales (
  tipo         text not null check (tipo in ('pago', 'cuidado', 'abandono', 'segmento', 'paseador', 'negocio')),
  negocio_id   uuid not null,
  sujeto       uuid not null,               -- the client or walker; the business itself for tipo 'negocio'
  nivel        text check (nivel in ('bajo', 'medio', 'alto')),   -- null for 'segmento' (a group, not a risk)
  puntaje      numeric(5, 1) not null,
  explicacion  text not null,
  datos        jsonb not null,
  calculado_at timestamptz not null default now(),
  primary key (tipo, negocio_id, sujeto)
);

create table riesgo.alertas (
  id           bigint generated always as identity primary key,
  tipo         text not null check (tipo in ('toma_de_cuenta', 'borrado_masivo', 'horario_inusual')),
  actor        uuid not null,
  dia          date not null,
  explicacion  text not null,
  datos        jsonb not null,
  creada_at    timestamptz not null default now(),
  revisada_por text,
  revisada_at  timestamptz,
  nota         text,
  unique (tipo, actor, dia)
);
-- One row per signal per night, to see how a risk moves over time. Kept 24 months, and a person's rows go as soon
-- as the account is deleted.
-- shortcut: 24 months is a default the owner has not chosen yet; confirm it with the lawyer before production.
create table riesgo.historial (
  dia        date not null,
  tipo       text not null,
  negocio_id uuid not null,
  sujeto     uuid not null,
  nivel      text,
  puntaje    numeric(5, 1) not null,
  primary key (tipo, negocio_id, sujeto, dia)
);
alter table riesgo.senales enable row level security;
alter table riesgo.alertas enable row level security;
alter table riesgo.historial enable row level security;
revoke all on riesgo.senales, riesgo.alertas, riesgo.historial from public, anon, authenticated, service_role;

create function riesgo.calcular() returns void language plpgsql set search_path = '' as
$$
declare
  v_hoy date := (now() at time zone 'America/Bogota')::date;
  -- Writes behind the step-up code: money, people, legal data.
  v_sensibles constant text[] := array['cobros', 'permisos', 'profiles', 'perro_duenos', 'negocio_identidad'];
begin
  truncate riesgo.senales;

  -- Payment: share of finished chargeable services still unpaid and the age of the oldest, per principal owner.
  insert into riesgo.senales (tipo, negocio_id, sujeto, nivel, puntaje, explicacion, datos)
  select 'pago', negocio_id, dueno_id, case when s >= 60 then 'alto' when s >= 30 then 'medio' else 'bajo' end, s,
         format('%s de %s servicios cobrables sin pagar (%s COP); el más antiguo tiene %s días.', impagos, total, monto, coalesce(dias, 0)),
         jsonb_build_object('total', total, 'impagos', impagos, 'monto_impago', monto, 'dias_mas_antiguo', dias, 'ventana_dias', 180)
    from (select p.negocio_id, d.dueno_id, count(*) total,
                 count(*) filter (where not c.cobrado) impagos,
                 coalesce(sum(c.precio_aplicado) filter (where not c.cobrado), 0) monto,
                 v_hoy - min(p.fecha) filter (where not c.cobrado) dias
            from public.prestaciones p
            join public.cobros c on c.prestacion_id = p.id and c.cobrable
            join public.perro_duenos d on d.perro_id = p.perro_id and d.rol = 'principal' and d.estado = 'activo'
           where p.estado = 'finalizado' and p.fecha > v_hoy - 180
           group by 1, 2) x,
         lateral (select round(100 * (0.6 * impagos::numeric / total + 0.4 * least(coalesce(dias, 0), 60) / 60.0), 1) s) k;

  -- Care: no-shows and fight or injury incidents with the person's dogs.
  insert into riesgo.senales (tipo, negocio_id, sujeto, nivel, puntaje, explicacion, datos)
  select 'cuidado', negocio_id, dueno_id, case when s >= 60 then 'alto' when s >= 30 then 'medio' else 'bajo' end, s,
         format('%s inasistencias en %s servicios y %s incidentes de pelea o lesión con sus perros en 180 días.', faltas, servicios, incidentes),
         jsonb_build_object('servicios', servicios, 'inasistencias', faltas, 'incidentes', incidentes, 'ventana_dias', 180)
    from (select p.negocio_id, d.dueno_id,
                 count(*) filter (where p.estado in ('finalizado', 'no_asistio')) servicios,
                 count(*) filter (where p.estado = 'no_asistio') faltas,
                 (select count(*) from public.incidentes i
                    join public.perro_duenos d2 on d2.perro_id = i.perro_id and d2.dueno_id = d.dueno_id and d2.rol = 'principal' and d2.estado = 'activo'
                   where i.negocio_id = p.negocio_id and i.tipo in ('pelea', 'lesion') and i.created_at > now() - interval '180 days') incidentes
            from public.prestaciones p
            join public.perro_duenos d on d.perro_id = p.perro_id and d.rol = 'principal' and d.estado = 'activo'
           where p.fecha > v_hoy - 180 and p.fecha <= v_hoy
           group by 1, 2) x,
         lateral (select round(least(100, 100 * faltas::numeric / greatest(servicios, 1) + 25 * incidentes), 1) s) k
   where faltas > 0 or incidentes > 0;

  -- Churn: days since the last service against the person's usual gap; nobody with a service already scheduled.
  insert into riesgo.senales (tipo, negocio_id, sujeto, nivel, puntaje, explicacion, datos)
  select 'abandono', negocio_id, dueno_id, case when r >= 3 then 'alto' when r >= 2 then 'medio' else 'bajo' end,
         round(least(100, 100 * r / 4), 1),
         format('Sin servicios hace %s días; antes usaba uno cada %s días en promedio.', sin, round(intervalo, 1)),
         jsonb_build_object('dias_sin_servicio', sin, 'intervalo_promedio', round(intervalo, 1), 'dias_con_servicio', n)
    from (select p.negocio_id, d.dueno_id, count(distinct p.fecha) filter (where p.estado = 'finalizado') n,
                 v_hoy - max(p.fecha) filter (where p.estado = 'finalizado') sin,
                 (max(p.fecha) filter (where p.estado = 'finalizado') - min(p.fecha) filter (where p.estado = 'finalizado'))::numeric
                   / nullif(count(distinct p.fecha) filter (where p.estado = 'finalizado') - 1, 0) intervalo,
                 count(*) filter (where p.estado = 'programado' and p.fecha >= v_hoy) programados
            from public.prestaciones p
            join public.perro_duenos d on d.perro_id = p.perro_id and d.rol = 'principal' and d.estado = 'activo'
           where p.fecha > v_hoy - 365 and p.estado in ('finalizado', 'programado')
           group by 1, 2) x,
         lateral (select sin / greatest(intervalo, 1) r) k
   where n >= 3 and programados = 0 and intervalo > 0;

  -- Segments (RFM within each business, last 90 days): recency, frequency and money in thirds.
  insert into riesgo.senales (tipo, negocio_id, sujeto, nivel, puntaje, explicacion, datos)
  select 'segmento', negocio_id, dueno_id, null, r + f + m,
         format('Segmento %s: último servicio hace %s días, %s servicios y %s COP en 90 días.', seg, rec, freq, mon),
         jsonb_build_object('segmento', seg, 'recencia_dias', rec, 'frecuencia', freq, 'monto', mon, 'r', r, 'f', f, 'm', m)
    from (select *, case when nuevo then 'nuevo' when r = 3 and f = 3 then 'fiel' when r = 1 and f >= 2 then 'en_riesgo' else 'ocasional' end seg
            from (select a.*, ntile(3) over (partition by negocio_id order by rec desc) r,
                         ntile(3) over (partition by negocio_id order by freq) f,
                         ntile(3) over (partition by negocio_id order by mon) m
                    from (select p.negocio_id, d.dueno_id, v_hoy - max(p.fecha) rec, count(*) freq,
                                 coalesce(sum(c.precio_aplicado), 0) mon, bool_or(pr.created_at > now() - interval '30 days') nuevo
                            from public.prestaciones p
                            join public.perro_duenos d on d.perro_id = p.perro_id and d.rol = 'principal' and d.estado = 'activo'
                            join public.profiles pr on pr.id = d.dueno_id
                            left join public.cobros c on c.prestacion_id = p.id and c.cobrable
                           where p.estado = 'finalizado' and p.fecha > v_hoy - 90
                           group by 1, 2) a) b) z;

  -- Walker: serious incidents per 100 finished services. An incident is not proof of fault.
  insert into riesgo.senales (tipo, negocio_id, sujeto, nivel, puntaje, explicacion, datos)
  select 'paseador', negocio_id, cuidador_id, case when s >= 50 then 'alto' when s >= 20 then 'medio' else 'bajo' end, s,
         format('%s incidentes (pérdida, lesión, pelea o fallecimiento) en %s servicios finalizados en 180 días; no prueba culpa.', inc, n),
         jsonb_build_object('servicios', n, 'incidentes', inc, 'por_cada_100', round(100 * inc::numeric / n, 1), 'ventana_dias', 180)
    from (select p.negocio_id, p.cuidador_id, count(distinct p.id) n, count(i.id) inc
            from public.prestaciones p
            left join public.incidentes i on i.prestacion_id = p.id and i.tipo in ('perdida', 'lesion', 'pelea', 'fallecimiento')
           where p.estado = 'finalizado' and p.cuidador_id is not null and p.fecha > v_hoy - 180
           group by 1, 2) x,
         lateral (select round(least(100, 1000 * inc::numeric / n), 1) s) k;

  -- Business health: dogs served in the last 30 days against the 30 before, and unpaid share of 90 days.
  insert into riesgo.senales (tipo, negocio_id, sujeto, nivel, puntaje, explicacion, datos)
  select 'negocio', negocio_id, negocio_id, case when s >= 50 then 'alto' when s >= 25 then 'medio' else 'bajo' end, s,
         format('Perros atendidos: %s en los últimos 30 días frente a %s en los 30 anteriores; %s%% de lo cobrable de 90 días sin pagar.',
                act, ant, round(100 * coalesce(impago, 0), 1)),
         jsonb_build_object('perros_30d', act, 'perros_30d_anteriores', ant, 'impago_90d', round(coalesce(impago, 0), 3))
    from (select p.negocio_id,
                 count(distinct p.perro_id) filter (where p.fecha > v_hoy - 30) act,
                 count(distinct p.perro_id) filter (where p.fecha <= v_hoy - 30 and p.fecha > v_hoy - 60) ant,
                 coalesce(sum(c.precio_aplicado) filter (where not c.cobrado), 0)::numeric / nullif(sum(c.precio_aplicado), 0) impago
            from public.prestaciones p
            left join public.cobros c on c.prestacion_id = p.id and c.cobrable
           where p.estado = 'finalizado' and p.fecha > v_hoy - 90
           group by 1) x,
         lateral (select round(least(100, 60 * case when ant > 0 then greatest(0, 1 - act::numeric / ant) else 0 end
                                         + 40 * coalesce(impago, 0)), 1) s) k;

  -- Possible takeover: a password or email change, then sensitive writes within 24 h from an IP the person had not
  -- used in the 30 days before the change.
  insert into riesgo.alertas (tipo, actor, dia, explicacion, datos)
  select 'toma_de_cuenta', c.actor, (c.at at time zone 'America/Bogota')::date,
         format('Cambió %s y en las 24 horas siguientes hizo %s cambios sensibles desde una IP que no usaba en los 30 días anteriores.',
                array_to_string(c.columnas, ' y '), s.n),
         jsonb_build_object('cambio_at', c.at, 'columnas', c.columnas, 'ips', s.ips, 'cambios_sensibles', s.n, 'tablas', s.tablas)
    from public.auditoria c
    cross join lateral (
      select count(*) n, array_agg(distinct a.ip) ips, array_agg(distinct a.tabla) tablas
        from public.auditoria a
       where a.actor = c.actor and a.at between c.at and c.at + interval '24 hours'
         and a.operacion in ('INSERT', 'UPDATE', 'DELETE') and a.tabla = any (v_sensibles) and a.ip is not null
         and not exists (select 1 from public.auditoria h
                          where h.actor = c.actor and h.ip = a.ip and h.at >= c.at - interval '30 days' and h.at < c.at)) s
   where c.tabla = 'auth.users' and c.operacion = 'UPDATE' and c.columnas && array['clave', 'correo']
     and c.at > now() - interval '48 hours' and s.n > 0
  on conflict do nothing;

  -- Mass deletion: 20 or more deletes by one person within an hour.
  insert into riesgo.alertas (tipo, actor, dia, explicacion, datos)
  select 'borrado_masivo', actor, (h at time zone 'America/Bogota')::date,
         format('%s borrados en una hora (%s).', n, array_to_string(tablas, ', ')),
         jsonb_build_object('hora', h, 'borrados', n, 'tablas', tablas)
    from (select actor, date_trunc('hour', at) h, count(*) n, array_agg(distinct tabla) tablas
            from public.auditoria
           where operacion = 'DELETE' and actor is not null and tabla not like 'auth.%' and at > now() - interval '25 hours'
           group by 1, 2 having count(*) >= 20) x
  on conflict do nothing;

  -- Unusual hours: sensitive writes between midnight and 5 a.m. by someone active in the 30 days before who never
  -- acted at that hour.
  insert into riesgo.alertas (tipo, actor, dia, explicacion, datos)
  select 'horario_inusual', a.actor, (a.at at time zone 'America/Bogota')::date,
         format('%s cambios sensibles entre la medianoche y las 5 a. m.; en los 30 días anteriores nunca actuó a esa hora.', count(*)),
         jsonb_build_object('primero', min(a.at), 'cambios', count(*), 'tablas', array_agg(distinct a.tabla))
    from public.auditoria a
   where a.at > now() - interval '25 hours' and a.actor is not null and a.tabla = any (v_sensibles)
     and a.operacion in ('INSERT', 'UPDATE', 'DELETE') and extract(hour from a.at at time zone 'America/Bogota') < 5
     and (select count(*) from public.auditoria h
           where h.actor = a.actor and h.at between a.at - interval '30 days' and a.at - interval '1 day') >= 10
     and not exists (select 1 from public.auditoria h
                      where h.actor = a.actor and h.at between a.at - interval '30 days' and a.at - interval '1 day'
                        and extract(hour from h.at at time zone 'America/Bogota') < 5)
   group by a.actor, (a.at at time zone 'America/Bogota')::date
  on conflict do nothing;

  insert into riesgo.historial (dia, tipo, negocio_id, sujeto, nivel, puntaje)
  select v_hoy, tipo, negocio_id, sujeto, nivel, puntaje from riesgo.senales
  on conflict (tipo, negocio_id, sujeto, dia) do update set nivel = excluded.nivel, puntaje = excluded.puntaje;
  delete from riesgo.historial where dia < v_hoy - interval '24 months';
  delete from riesgo.historial h
   where h.tipo <> 'negocio' and not exists (select 1 from auth.users u where u.id = h.sujeto);
end;
$$;
revoke execute on function riesgo.calcular() from public, anon, authenticated, service_role;

select cron.schedule('dd_riesgo_calcular', '10 5 * * *', 'select riesgo.calcular()');
