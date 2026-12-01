-- Identity document of every person, given once when the account is created (provision_negocio for owners,
-- redeem_invite for invited staff and clients), with a specific authorization to use it to verify who the
-- person is (Ley 1581 de 2012 art. 9: prior, express and informed). It is its own authorization with its own
-- version, not a new privacy policy version, so existing accounts are not asked again at login.
--   identidad_personas  one row per user: document type, the number encrypted (pgcrypto, key in Supabase Vault),
--                       the authorization version and time. No API role reads or writes it; the person reads its
--                       own document through mi_identidad(); the platform owner reads registro_legal_legible from
--                       the dashboard. No photo of the document is stored.
--   registro_legal      gains the 'autorizacion_documento' entry and, on every entry, the document of the person
--                       (type + encrypted number) so each acceptance names who accepted.

-- ---- key and helpers ----------------------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'dd_identidad_clave') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'base64'), 'dd_identidad_clave',
                                'Key of identidad_personas.doc_cifrado and registro_legal.doc_cifrado');
  end if;
end;
$$;

create function public.identidad_clave() returns text
  language sql stable security definer set search_path = '' as
$$ select decrypted_secret from vault.decrypted_secrets where name = 'dd_identidad_clave' $$;

create function public.identidad_descifrar(p bytea) returns text
  language sql stable security definer set search_path = '' as
$$ select case when p is null then null else extensions.pgp_sym_decrypt(p, public.identidad_clave()) end $$;

-- The version of the document authorization the signup forms show (src/lib/politica.js AUTORIZACION_DOC_VERSION).
create function public.autorizacion_doc_vigente() returns text
  language sql immutable set search_path = '' as $$ select '2026-11-25-borrador'::text $$;

revoke execute on function public.identidad_clave(), public.identidad_descifrar(bytea) from public, anon, authenticated, service_role;
revoke execute on function public.autorizacion_doc_vigente() from public, anon;
grant execute on function public.autorizacion_doc_vigente() to authenticated;

-- ---- table --------------------------------------------------------------------------------------------------
create table public.identidad_personas (
  user_id              uuid primary key references auth.users (id) on delete cascade,
  doc_tipo             text not null check (doc_tipo in ('CC', 'CE', 'PAS')),
  doc_cifrado          bytea not null,
  autorizacion_version text not null,
  autorizado_at        timestamptz not null default now()
);
alter table public.identidad_personas enable row level security;
revoke all on public.identidad_personas from public, anon, authenticated, service_role;

-- Validates, normalises (upper-case, no spaces, dots or dashes) and stores the caller's document with the
-- authorization. Keeps the first record: a person who comes back to a new business does not overwrite it.
-- Called only from the account-creation RPCs below.
create function public.identidad_guardar(p_uid uuid, p_tipo text, p_numero text, p_autorizacion text) returns void
  language plpgsql security definer set search_path = '' as
$$
declare
  v_tipo text := upper(btrim(coalesce(p_tipo, '')));
  v_num  text := upper(regexp_replace(coalesce(p_numero, ''), '[\s.-]', '', 'g'));
begin
  if exists (select 1 from public.identidad_personas where user_id = p_uid) then return; end if;
  if p_autorizacion is distinct from public.autorizacion_doc_vigente() then raise exception 'autorizacion_doc_invalida'; end if;
  if not ((v_tipo = 'CC' and v_num ~ '^[0-9]{5,10}$') or (v_tipo = 'CE' and v_num ~ '^[0-9A-Z]{5,12}$')
          or (v_tipo = 'PAS' and v_num ~ '^[0-9A-Z]{5,20}$')) then
    raise exception 'documento_invalido';
  end if;
  insert into public.identidad_personas (user_id, doc_tipo, doc_cifrado, autorizacion_version)
    values (p_uid, v_tipo, extensions.pgp_sym_encrypt(v_num, public.identidad_clave()), p_autorizacion);
end;
$$;
revoke execute on function public.identidad_guardar(uuid, text, text, text) from public, anon, authenticated, service_role;

-- The caller's own document (Mis datos), or null.
create function public.mi_identidad() returns jsonb
  language sql stable security definer set search_path = '' as
$$
  select jsonb_build_object('doc_tipo', doc_tipo, 'doc_numero', public.identidad_descifrar(doc_cifrado), 'autorizado_at', autorizado_at)
    from public.identidad_personas where user_id = auth.uid();
$$;
revoke execute on function public.mi_identidad() from public, anon;
grant execute on function public.mi_identidad() to authenticated;

-- ---- legal log ----------------------------------------------------------------------------------------------
alter table public.registro_legal drop constraint registro_legal_documento_check;
alter table public.registro_legal add constraint registro_legal_documento_check
  check (documento in ('politica_privacidad', 'aviso_rol', 'terminos_negocio', 'politica_negocio', 'autorizacion_documento'));
alter table public.registro_legal add column doc_tipo text, add column doc_cifrado bytea;

-- 20261125100001 body plus the person's document.
create or replace function public.registro_legal_anotar() returns trigger
  language plpgsql security definer set search_path = '' as
$$
declare
  r     jsonb := to_jsonb(new);
  v_neg uuid  := (r ->> 'negocio_id')::uuid;
begin
  if v_neg is null then select negocio_id into v_neg from public.profiles where id = new.user_id; end if;
  insert into public.registro_legal (aceptado_at, documento, version, finalidad, user_id, email, nombre, rol,
                                     negocio_id, negocio_nombre, doc_tipo, doc_cifrado)
  select coalesce((r ->> 'aceptado_at')::timestamptz, (r ->> 'autorizado_at')::timestamptz),
         case tg_table_name when 'identidad_personas' then 'autorizacion_documento'
                            else coalesce(r ->> 'tipo', 'politica_privacidad') end,
         coalesce(r ->> 'version', r ->> 'policy_version', r ->> 'autorizacion_version'),
         r ->> 'finalidad',
         new.user_id, u.email, p.nombre, p.rol, v_neg, n.nombre, i.doc_tipo, i.doc_cifrado
    from (select 1) x
    left join auth.users u on u.id = new.user_id
    left join public.profiles p on p.id = new.user_id
    left join public.negocios n on n.id = v_neg
    left join public.identidad_personas i on i.user_id = new.user_id;
  return null;
end;
$$;
create trigger registro_legal_identidad after insert on public.identidad_personas
  for each row execute function public.registro_legal_anotar();

-- What the platform owner reads in the dashboard: the log with the document number decrypted. No API grant.
create view public.registro_legal_legible as
  select id, aceptado_at, documento, version, finalidad, email, nombre, rol, doc_tipo,
         public.identidad_descifrar(doc_cifrado) as doc_numero, negocio_nombre, negocio_id, user_id, registrado_at
    from public.registro_legal;
revoke all on public.registro_legal_legible from public, anon, authenticated, service_role;

-- ---- account creation: the 20261030100001_personas.sql bodies plus the document ------------------------------
-- The old signatures would let a caller skip the document: drop them, do not overload.
drop function public.provision_negocio(text, text, text, text, text);
drop function public.redeem_invite(text, text);

create function public.provision_negocio(
  p_rol text, p_nombre text, p_politica text, p_doc_tipo text, p_doc_numero text, p_doc_autorizacion text,
  p_negocio text default null, p_telefono text default null
) returns uuid
  language plpgsql security definer set search_path = '' as
$$
declare
  v_uid    uuid := auth.uid();
  v_nombre text := nullif(btrim(p_nombre), '');
  v_neg    text := coalesce(nullif(btrim(p_negocio), ''), v_nombre, 'Mi negocio');
  v_tel    text := nullif(btrim(p_telefono), '');
  v_id     uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not exists (select 1 from public.politicas where version = p_politica and vigente) then
    raise exception 'politica_invalida';
  end if;
  if p_rol not in ('empresa', 'paseador') then raise exception 'rol_invalido'; end if;
  if v_nombre is null or length(v_nombre) > 100 or length(v_neg) > 100 or length(coalesce(v_tel, '')) > 30 then
    raise exception 'datos_invalidos';
  end if;
  if exists (select 1 from public.profiles where id = v_uid and negocio_id is not null) then raise exception 'perfil_existente'; end if;

  insert into public.negocios (owner_id, nombre, tipo)
    values (v_uid, v_neg, case p_rol when 'empresa' then 'empresa' else 'independiente' end)
    returning id into v_id;
  insert into public.profiles (id, negocio_id, rol, nombre) values (v_uid, v_id, p_rol, v_nombre)
    on conflict (id) do update set negocio_id = excluded.negocio_id, rol = excluded.rol, nombre = excluded.nombre, baja_at = null;
  insert into public.contactos (user_id, negocio_id, rol) values (v_uid, v_id, p_rol) on conflict (user_id) do nothing;
  update public.contactos set telefono = v_tel where user_id = v_uid;
  -- Before the consent, so its log entry already carries the document.
  perform public.identidad_guardar(v_uid, p_doc_tipo, p_doc_numero, p_doc_autorizacion);
  insert into public.consentimientos (user_id, policy_version) values (v_uid, p_politica)
    on conflict (user_id, policy_version) do nothing;
  return v_id;
end;
$$;

create function public.redeem_invite(p_codigo text, p_politica text, p_doc_tipo text, p_doc_numero text, p_doc_autorizacion text)
  returns jsonb
  language plpgsql security definer set search_path = '' as
$$
declare
  v_uid       uuid := auth.uid();
  v_email     text;
  v_confirmed boolean;
  v_norm      text;
  inv         public.invitaciones;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not exists (select 1 from public.politicas where version = p_politica and vigente) then
    raise exception 'politica_invalida';
  end if;
  if exists (select 1 from public.profiles where id = v_uid and negocio_id is not null) then
    return jsonb_build_object('ok', false, 'error', 'perfil_existente');
  end if;
  if (select count(*) from public.invitacion_intentos
        where user_id = v_uid and created_at > now() - interval '15 minutes') >= 5 then
    return jsonb_build_object('ok', false, 'error', 'demasiados_intentos');
  end if;

  select lower(email), email_confirmed_at is not null into v_email, v_confirmed from auth.users where id = v_uid;
  -- Normalise: upper-case, only letters and digits, O -> 0, I and L -> 1.
  v_norm := translate(upper(regexp_replace(coalesce(p_codigo, ''), '[^0-9A-Za-z]', '', 'g')), 'OIL', '011');
  if length(v_norm) = 14 then
    select * into inv from public.invitaciones where codigo_hash = extensions.digest(v_norm, 'sha256') for update;
  end if;

  if inv.id is null or inv.estado <> 'pendiente' or inv.expires_at <= now()
     or not coalesce(v_confirmed, false) or v_email is distinct from inv.email then
    delete from public.invitacion_intentos where user_id = v_uid and created_at <= now() - interval '1 day';
    insert into public.invitacion_intentos (user_id) values (v_uid);
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  insert into public.profiles (id, negocio_id, rol) values (v_uid, inv.negocio_id, inv.rol)
    on conflict (id) do update set negocio_id = excluded.negocio_id, rol = excluded.rol, baja_at = null;
  insert into public.contactos (user_id, negocio_id, rol) values (v_uid, inv.negocio_id, inv.rol) on conflict (user_id) do nothing;
  perform public.identidad_guardar(v_uid, p_doc_tipo, p_doc_numero, p_doc_autorizacion);
  insert into public.consentimientos (user_id, policy_version) values (v_uid, p_politica)
    on conflict (user_id, policy_version) do nothing;
  update public.invitaciones set estado = 'aceptada', usado_por = v_uid, usado_at = now() where id = inv.id;
  return jsonb_build_object('ok', true, 'negocio_id', inv.negocio_id, 'rol', inv.rol);
end;
$$;

revoke execute on function public.provision_negocio(text, text, text, text, text, text, text, text),
                          public.redeem_invite(text, text, text, text, text) from public, anon;
grant execute on function public.provision_negocio(text, text, text, text, text, text, text, text),
                          public.redeem_invite(text, text, text, text, text) to authenticated;
