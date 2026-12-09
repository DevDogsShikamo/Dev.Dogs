-- Owner decisions (2026-12-08) on what outlives a deleted account:
--   * The acceptances of the policy and the other documents are kept (consentimientos, aceptaciones): the user link
--     stays as a bare id that matches registro_legal (which already keeps who accepted, kept by law). Nothing else
--     changes: the account, profile and identity record still go with the purge.
--   * An account reported for fraud or attempted fraud is frozen by support (cuenta_congelar, service role only): it
--     cannot be deleted (cuenta_bloqueo 'cuenta_congelada'), the purge skips it, its data stays for the legal and
--     police investigation, and the fingerprint of its document is kept so the same document cannot open another
--     account (identidad_guardar raises documento_bloqueado). Unfreezing is deleting its row, by support.
--   * The document authorization now states that purpose too: new version 2026-12-08-borrador.

alter table public.consentimientos drop constraint consentimientos_user_id_fkey;
alter table public.aceptaciones drop constraint aceptaciones_user_id_fkey;

create table public.cuentas_congeladas (
  user_id       uuid primary key references auth.users (id) on delete restrict,
  doc_huella    bytea,
  motivo        text not null check (length(btrim(motivo)) between 5 and 2000),
  congelada_por text not null check (length(btrim(congelada_por)) between 2 and 200),
  congelada_at  timestamptz not null default now()
);
create index cuentas_congeladas_huella on public.cuentas_congeladas (doc_huella);
alter table public.cuentas_congeladas enable row level security;
revoke all on public.cuentas_congeladas from public, anon, authenticated;

-- Support freezes an account (fraud or attempted fraud). A pending deletion is withdrawn.
create function public.cuenta_congelar(p_user uuid, p_motivo text, p_por text) returns void
  language plpgsql security definer set search_path = '' as
$$
begin
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'usuario_invalido'; end if;
  insert into public.cuentas_congeladas (user_id, doc_huella, motivo, congelada_por)
    values (p_user, (select doc_huella from public.identidad_personas where user_id = p_user), p_motivo, p_por)
    on conflict (user_id) do update set motivo = excluded.motivo, congelada_por = excluded.congelada_por,
      doc_huella = coalesce(excluded.doc_huella, public.cuentas_congeladas.doc_huella);
  delete from public.cuenta_eliminaciones where user_id = p_user;
end;
$$;

create or replace function public.autorizacion_doc_vigente() returns text
  language sql immutable set search_path = '' as $$ select '2026-12-08-borrador'::text $$;

create or replace function public.identidad_guardar(p_uid uuid, p_tipo text, p_numero text, p_autorizacion text)
  returns void language plpgsql security definer set search_path = '' as
$$
declare d record;
begin
  if exists (select 1 from public.identidad_personas where user_id = p_uid) then return; end if;
  if p_autorizacion is distinct from public.autorizacion_doc_vigente() then raise exception 'autorizacion_doc_invalida'; end if;
  select * into d from public.identidad_normalizar(p_tipo, p_numero);
  if exists (select 1 from public.cuentas_congeladas where doc_huella = public.identidad_huella(d.tipo, d.numero) and user_id <> p_uid) then
    raise exception 'documento_bloqueado';
  end if;
  insert into public.identidad_personas (user_id, doc_tipo, doc_cifrado, doc_huella, autorizacion_version)
    values (p_uid, d.tipo, extensions.pgp_sym_encrypt(d.numero, public.identidad_clave()), public.identidad_huella(d.tipo, d.numero), p_autorizacion)
    on conflict (user_id) do nothing; -- a double submit keeps the first record, like the check above
end;
$$;

create or replace function public.cuenta_bloqueo(p_uid uuid) returns text
  language sql stable security definer set search_path = '' as
$$
  select case when exists (select 1 from public.cuentas_congeladas where user_id = p_uid) then 'cuenta_congelada'
  when exists (select 1 from public.negocios where owner_id = p_uid) then 'dueno_soporte'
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

create or replace function public.cuenta_pendientes() returns jsonb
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
    'congelada', exists (select 1 from public.cuentas_congeladas where user_id = v_uid),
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

revoke execute on function public.cuenta_congelar(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.identidad_guardar(uuid, text, text, text) from public, anon, authenticated, service_role;
