-- Evidence that holds up after an account is gone (owner decision, 2026-12-08):
--   1. a sealed file (expediente) per deleted account: who the person was, encrypted, kept for a fixed term;
--   2. every audit row names the exact session and how it signed in; logins and password/email changes
--      are logged, so an action can be told apart from a stolen-account action;
--   3. the audit log is a hash chain sealed daily, so a changed or removed row shows.
-- Legal basis to be confirmed by the lawyer: Decreto 1377 de 2013 art. 9 (no deletion while a legal or
-- contractual duty to stay applies) and Ley 527 de 1999 art. 11 (weight of a data message as evidence).

-- ---- 2a. audit rows carry the session, the sign-in method and the assurance level -------------------------
alter table public.auditoria add column sesion uuid, add column metodo text, add column aal text,
  add column anterior bigint, add column hash bytea;
alter table public.auditoria drop constraint auditoria_operacion_check;
alter table public.auditoria add constraint auditoria_operacion_check
  check (operacion in ('INSERT', 'UPDATE', 'DELETE', 'INGRESO', 'SALIDA', 'LECTURA'));

-- One writer for every audit row, so the chain and the request context are filled the same way.
create function public.auditoria_anotar(p_actor uuid, p_operacion text, p_tabla text, p_fila text, p_columnas text[],
                                        p_valores jsonb, p_ip text default null, p_agente text default null,
                                        p_sesion uuid default null, p_aal text default null)
  returns void language plpgsql security definer set search_path = '' as
$$
declare
  v_hdr jsonb := nullif(current_setting('request.headers', true), '')::jsonb;
  v_jwt jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
begin
  insert into public.auditoria (actor, rol, operacion, tabla, fila, columnas, valores, ip, agente, sesion, metodo, aal)
  values (p_actor, coalesce(v_jwt ->> 'role', current_user), p_operacion, p_tabla, p_fila, p_columnas, p_valores,
          coalesce(p_ip, nullif(split_part(coalesce(v_hdr ->> 'x-forwarded-for', v_hdr ->> 'cf-connecting-ip', ''), ',', 1), '')),
          coalesce(p_agente, left(v_hdr ->> 'user-agent', 300)),
          coalesce(p_sesion, (v_jwt ->> 'session_id')::uuid),
          v_jwt -> 'amr' -> 0 ->> 'method',
          coalesce(p_aal, v_jwt ->> 'aal'));
end;
$$;
revoke execute on function public.auditoria_anotar(uuid, text, text, text, text[], jsonb, text, text, uuid, text) from public, anon, authenticated, service_role;

create or replace function public.auditoria_registrar() returns trigger
  language plpgsql security definer set search_path = '' as
$$
declare
  v_new jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  v_old jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_cols text[];
  -- Values worth reading back; every other column is named only.
  v_seguras constant text[] := array['estado', 'rol', 'negocio_id', 'cuidador_id', 'servicio_id', 'perro_id', 'dueno_id',
    'grupo_id', 'precio', 'precio_aplicado', 'precio_mensual', 'cobrable', 'cobrado', 'activo', 'didit_estado',
    'finanzas', 'fecha', 'hora', 'modelo_cobro', 'tipo', 'oculta', 'retener', 'owner_id'];
begin
  if tg_op = 'UPDATE' then
    select array_agg(k order by k) into v_cols from jsonb_object_keys(v_new) k where v_new -> k is distinct from v_old -> k;
    if v_cols is null then return null; end if; -- a no-op update changes nothing worth a row
  end if;
  perform public.auditoria_anotar(auth.uid(), tg_op, tg_table_name,
    coalesce(v_row ->> 'id', v_row ->> 'user_id', v_row ->> 'prestacion_id', v_row ->> 'servicio_id', v_row ->> 'negocio_id', v_row ->> 'perro_id'),
    v_cols,
    case when tg_op = 'DELETE' then null else
      (select jsonb_object_agg(k, v_new -> k) from unnest(v_seguras) k where v_new ? k and (tg_op = 'INSERT' or k = any(v_cols))) end);
  return null;
end;
$$;

-- ---- 2b. sign-ins, sign-outs and credential changes ------------------------------------------------------
-- These triggers sit on Supabase Auth tables: a failure here is swallowed, so it can never stop a login.
create function public.auditoria_sesion() returns trigger
  language plpgsql security definer set search_path = '' as
$$
declare s record := case when tg_op = 'DELETE' then old else new end;
begin
  perform public.auditoria_anotar(s.user_id, case when tg_op = 'DELETE' then 'SALIDA' else 'INGRESO' end, 'auth.sessions',
    s.id::text, null, null, host(s.ip), left(s.user_agent, 300), s.id, s.aal::text);
  return null;
exception when others then
  return null;
end;
$$;
revoke execute on function public.auditoria_sesion() from public, anon, authenticated, service_role;
create trigger trg_auditoria_sesion after insert or delete on auth.sessions
  for each row execute function public.auditoria_sesion();

create function public.auditoria_credenciales() returns trigger
  language plpgsql security definer set search_path = '' as
$$
declare v_cols text[] := array_remove(array[
  case when new.encrypted_password is distinct from old.encrypted_password then 'clave' end,
  case when new.email is distinct from old.email then 'correo' end,
  case when new.phone is distinct from old.phone then 'telefono' end], null);
begin
  if cardinality(v_cols) > 0 then
    perform public.auditoria_anotar(new.id, 'UPDATE', 'auth.users', new.id::text, v_cols, null);
  end if;
  return null;
exception when others then
  return null;
end;
$$;
revoke execute on function public.auditoria_credenciales() from public, anon, authenticated, service_role;
create trigger trg_auditoria_credenciales after update of encrypted_password, email, phone on auth.users
  for each row execute function public.auditoria_credenciales();

-- ---- 1. the sealed file of a deleted account -------------------------------------------------------------
create table public.expedientes (
  user_id          uuid primary key,  -- the actor id the audit rows keep
  doc_tipo         text,
  doc_cifrado      bytea,
  doc_huella       text,
  nombre_cifrado   bytea,
  correo_cifrado   bytea,
  cuenta_creada_at timestamptz,
  borrada_at       timestamptz not null default now(),
  motivo           text not null,
  -- shortcut: 10 years after Ley 962 de 2005 art. 28 until the lawyer fixes the term; change the default then.
  conservar_hasta  timestamptz not null default now() + interval '10 years'
);
alter table public.expedientes enable row level security;
revoke all on public.expedientes from public, anon, authenticated, service_role;

-- Runs before the account row goes, from any path (nightly purge, support, the dashboard): nothing deletes
-- an account without leaving its file. A failure here stops the deletion, which the purge retries next night.
create function public.expediente_sellar() returns trigger
  language plpgsql security definer set search_path = '' as
$$
begin
  insert into public.expedientes (user_id, doc_tipo, doc_cifrado, doc_huella, nombre_cifrado, correo_cifrado, cuenta_creada_at, motivo)
  select old.id, i.doc_tipo, i.doc_cifrado, i.doc_huella,
         case when p.nombre is not null then extensions.pgp_sym_encrypt(p.nombre, public.identidad_clave()) end,
         case when old.email is not null then extensions.pgp_sym_encrypt(old.email, public.identidad_clave()) end,
         old.created_at,
         case when exists (select 1 from public.cuenta_eliminaciones e where e.user_id = old.id) then 'eliminada_por_el_titular'
              else 'eliminada_por_soporte' end
    from (select 1) x
    left join public.identidad_personas i on i.user_id = old.id
    left join public.profiles p on p.id = old.id
  on conflict (user_id) do nothing;
  perform public.auditoria_anotar(auth.uid(), 'DELETE', 'auth.users', old.id::text, null, null);
  return old;
end;
$$;
revoke execute on function public.expediente_sellar() from public, anon, authenticated, service_role;
create trigger trg_expediente_sellar before delete on auth.users
  for each row execute function public.expediente_sellar();

-- Support opens a file (or a live account's identity) only with a stated reason, and the opening is logged.
create function public.expediente_abrir(p_user uuid, p_motivo text, p_por text)
  returns table (doc_tipo text, doc_numero text, nombre text, correo text, cuenta_creada_at timestamptz, borrada_at timestamptz)
  language plpgsql security definer set search_path = '' as
$$
begin
  if length(trim(coalesce(p_motivo, ''))) < 10 or length(trim(coalesce(p_por, ''))) < 3 then raise exception 'motivo_requerido'; end if;
  perform public.auditoria_anotar(null, 'LECTURA', 'expedientes', p_user::text, null,
                                  jsonb_build_object('motivo', left(p_motivo, 500), 'por', left(p_por, 120)));
  return query
    select e.doc_tipo, public.identidad_descifrar(e.doc_cifrado),
           extensions.pgp_sym_decrypt(e.nombre_cifrado, public.identidad_clave()),
           extensions.pgp_sym_decrypt(e.correo_cifrado, public.identidad_clave()), e.cuenta_creada_at, e.borrada_at
      from public.expedientes e where e.user_id = p_user
    union all
    select i.doc_tipo, public.identidad_descifrar(i.doc_cifrado), p.nombre, u.email::text, u.created_at, null
      from auth.users u left join public.identidad_personas i on i.user_id = u.id left join public.profiles p on p.id = u.id
     where u.id = p_user;
end;
$$;
revoke execute on function public.expediente_abrir(uuid, text, text) from public, anon, authenticated;
grant execute on function public.expediente_abrir(uuid, text, text) to service_role;

create function public.expedientes_vencer() returns integer
  language sql security definer set search_path = '' as
$$ with d as (delete from public.expedientes where conservar_hasta < now() returning 1) select count(*)::integer from d $$;
revoke execute on function public.expedientes_vencer() from public, anon, authenticated, service_role;
select cron.schedule('dd_expedientes_vencer', '50 4 * * *', 'select public.expedientes_vencer()');

-- ---- 3. hash chain and daily seal ------------------------------------------------------------------------
create function public.auditoria_huella(a public.auditoria, p_previo bytea) returns bytea
  language sql immutable set search_path = '' as
-- The time goes in as epoch: its text form would depend on the session time zone.
$$ select extensions.digest(coalesce(p_previo, '\x'::bytea) || convert_to(concat_ws('|', a.id, extract(epoch from a.at), a.actor, a.rol, a.operacion,
     a.tabla, a.fila, a.columnas::text, a.valores::text, a.ip, a.agente, a.sesion, a.metodo, a.aal, a.anterior), 'UTF8'), 'sha256') $$;
revoke execute on function public.auditoria_huella(public.auditoria, bytea) from public, anon, authenticated;

-- Each row links to the one written before it. The lock serialises writers until commit, so the chain has
-- no forks; `anterior` records the link because ids are handed out before the lock is taken.
-- shortcut: one lock for every audited write; fine at this volume, partition the chain per day if it contends.
create function public.auditoria_encadenar() returns trigger
  language plpgsql security definer set search_path = '' as
$$
declare v_id bigint; v_hash bytea;
begin
  perform pg_advisory_xact_lock(2482);
  select id, hash into v_id, v_hash from public.auditoria order by id desc limit 1;
  new.anterior := v_id;
  new.hash := public.auditoria_huella(new, v_hash);
  return new;
end;
$$;

-- Rows written before the chain existed join it in id order.
alter table public.auditoria disable trigger trg_auditoria_inmutable;
DO $$
declare r public.auditoria; v_id bigint; v_hash bytea;
begin
  for r in select * from public.auditoria order by id loop
    r.anterior := v_id;
    update public.auditoria set anterior = r.anterior, hash = public.auditoria_huella(r, v_hash) where id = r.id
      returning id, hash into v_id, v_hash;
  end loop;
end $$;
alter table public.auditoria enable trigger trg_auditoria_inmutable;
create trigger trg_auditoria_encadenar before insert on public.auditoria
  for each row execute function public.auditoria_encadenar();

-- First broken link, or null when the whole chain checks out.
create function public.auditoria_verificar() returns bigint
  language plpgsql stable security definer set search_path = '' as
$$
declare r public.auditoria; v_prev_id bigint;
begin
  for r in select * from public.auditoria order by id loop
    if r.anterior is distinct from v_prev_id and not exists (select 1 from public.auditoria where id = r.anterior) then return r.id; end if;
    if r.hash is distinct from public.auditoria_huella(r, (select hash from public.auditoria where id = r.anterior)) then return r.id; end if;
    v_prev_id := r.id;
  end loop;
  -- A removed row leaves a gap: every row but the first must be someone's predecessor or the head.
  return (select min(a.id) from public.auditoria a
           where a.id <> (select max(id) from public.auditoria)
             and not exists (select 1 from public.auditoria b where b.anterior = a.id));
end;
$$;
revoke execute on function public.auditoria_verificar() from public, anon, authenticated;
grant execute on function public.auditoria_verificar() to service_role;

create table public.auditoria_sellos (
  dia       date primary key,
  ultimo_id bigint not null,
  hash      bytea not null,
  at        timestamptz not null default now()
);
alter table public.auditoria_sellos enable row level security;
revoke all on public.auditoria_sellos from public, anon, authenticated, service_role;
grant select on public.auditoria_sellos to service_role;
create trigger trg_auditoria_sellos_inmutable before update or delete on public.auditoria_sellos
  for each row execute function public.auditoria_inmutable();

-- shortcut: the seal lives in the same database; copy it daily to write-once storage outside it (R2 with
-- object lock through the Worker) so not even a database admin can rewrite history unnoticed.
create function public.auditoria_sellar() returns void
  language sql security definer set search_path = '' as
$$ insert into public.auditoria_sellos (dia, ultimo_id, hash)
   select (now() at time zone 'America/Bogota')::date, id, hash from public.auditoria order by id desc limit 1
   on conflict (dia) do nothing $$;
revoke execute on function public.auditoria_sellar() from public, anon, authenticated, service_role;
select cron.schedule('dd_auditoria_sellar', '55 4 * * *', 'select public.auditoria_sellar()');
