-- Mandatory verification, unique document, PPT and correction through support (product decisions of 2026-12-01).
--   * PPT (Permiso por Protección Temporal, Migración Colombia): 1 to 8 digits, as Res. MinSalud 572 de 2022 defines it.
--   * Verification with Didit is required to use the portals (the guards in src/auth.store); 20261201100001 was
--     option A, never blocking. Accounts created before this migration get a grace period (verificacion_gracia).
--   * One APPROVED account per document. Uniqueness is enforced when Didit approves, not at sign-up: declaring someone
--     else's number creates nothing usable (only approved accounts reach the portals) and an error at sign-up would
--     tell anyone which numbers are registered. A second approval of the same document lands on en_uso, and the person
--     asks support through Mis datos > Rectificación (solicitudes_datos).
--   * The person never edits the document; the platform owner corrects it from the dashboard SQL editor
--     (identidad_corregir), and every correction is logged in registro_legal with its reason.
--   * Didit sessions per person are capped by the Edge Function didit-sesion (didit_estado_de.intentos): each one is paid.

-- ---- PPT and en_uso ----------------------------------------------------------------------------------------------
alter table public.identidad_personas drop constraint identidad_personas_doc_tipo_check;
alter table public.identidad_personas add constraint identidad_personas_doc_tipo_check check (doc_tipo in ('CC', 'CE', 'PAS', 'PPT'));
alter table public.identidad_personas drop constraint identidad_personas_didit_estado_check;
alter table public.identidad_personas add constraint identidad_personas_didit_estado_check
  check (didit_estado in ('sin_verificar', 'en_proceso', 'aprobado', 'no_coincide', 'rechazado', 'en_uso'));

-- ---- document fingerprint ------------------------------------------------------------------------------------------
-- doc_cifrado has a random salt, so it cannot be indexed. The fingerprint is an HMAC with the Vault key: equal for the
-- same type and number, and useless without the key (a plain hash of a cédula is brute-forced in minutes).
create function public.identidad_huella(p_tipo text, p_numero text) returns bytea
  language sql stable security definer set search_path = '' as
$$ select extensions.hmac(p_tipo || ':' || p_numero, public.identidad_clave(), 'sha256') $$;
revoke execute on function public.identidad_huella(text, text) from public, anon, authenticated, service_role;

alter table public.identidad_personas add column doc_huella bytea;
update public.identidad_personas set doc_huella = public.identidad_huella(doc_tipo, public.identidad_descifrar(doc_cifrado));
alter table public.identidad_personas alter column doc_huella set not null;
create unique index identidad_personas_aprobado_unico on public.identidad_personas (doc_huella) where didit_estado = 'aprobado';

-- Type and number normalised (upper-case, no spaces, dots or dashes) and validated; raises documento_invalido.
create function public.identidad_normalizar(p_tipo text, p_numero text, out tipo text, out numero text)
  language plpgsql immutable set search_path = '' as
$$
begin
  tipo := upper(btrim(coalesce(p_tipo, '')));
  numero := upper(regexp_replace(coalesce(p_numero, ''), '[\s.-]', '', 'g'));
  if not ((tipo = 'CC' and numero ~ '^[0-9]{5,10}$') or (tipo = 'CE' and numero ~ '^[0-9A-Z]{5,12}$')
          or (tipo = 'PAS' and numero ~ '^[0-9A-Z]{5,20}$') or (tipo = 'PPT' and numero ~ '^[0-9]{1,8}$')) then
    raise exception 'documento_invalido';
  end if;
end;
$$;
revoke execute on function public.identidad_normalizar(text, text) from public, anon, authenticated, service_role;

-- 20261125100002 body, validation through identidad_normalizar, plus the fingerprint.
create or replace function public.identidad_guardar(p_uid uuid, p_tipo text, p_numero text, p_autorizacion text) returns void
  language plpgsql security definer set search_path = '' as
$$
declare d record;
begin
  if exists (select 1 from public.identidad_personas where user_id = p_uid) then return; end if;
  if p_autorizacion is distinct from public.autorizacion_doc_vigente() then raise exception 'autorizacion_doc_invalida'; end if;
  select * into d from public.identidad_normalizar(p_tipo, p_numero);
  insert into public.identidad_personas (user_id, doc_tipo, doc_cifrado, doc_huella, autorizacion_version)
    values (p_uid, d.tipo, extensions.pgp_sym_encrypt(d.numero, public.identidad_clave()), public.identidad_huella(d.tipo, d.numero), p_autorizacion)
    on conflict (user_id) do nothing; -- a double submit keeps the first record, like the check above
end;
$$;

-- An account created before 20261125100002 (or whose document support released) gives its document from Mis datos.
create function public.identidad_registrar(p_tipo text, p_numero text, p_autorizacion text) returns void
  language plpgsql security definer set search_path = '' as
$$
begin
  if auth.uid() is null then raise exception 'sin_sesion' using errcode = '42501'; end if;
  if exists (select 1 from public.identidad_personas where user_id = auth.uid()) then raise exception 'ya_registrado'; end if;
  perform public.identidad_guardar(auth.uid(), p_tipo, p_numero, p_autorizacion);
end;
$$;
revoke execute on function public.identidad_registrar(text, text, text) from public, anon;
grant execute on function public.identidad_registrar(text, text, text) to authenticated;

-- ---- grace period ------------------------------------------------------------------------------------------------
-- One row: accounts created before `corte` use the portals without verification until `limite`. The platform owner
-- moves the limit from the dashboard: update public.verificacion_gracia set limite = '2027-01-31 23:59-05';
create table public.verificacion_gracia (
  id     boolean primary key default true check (id),
  corte  timestamptz not null,
  limite timestamptz not null
);
alter table public.verificacion_gracia enable row level security;
revoke all on public.verificacion_gracia from public, anon, authenticated, service_role;
-- shortcut: 30 days is a default the owner has not chosen yet; change `limite` before the production deploy.
insert into public.verificacion_gracia (corte, limite) values (now(), now() + interval '30 days');

-- What the guards need, for every signed-in account (with or without a document): the state and, while it applies,
-- the end of the grace period. auth.users.created_at tells the accounts that existed before the cut-off.
create function public.mi_verificacion() returns jsonb
  language sql stable security definer set search_path = '' as
$$
  select jsonb_build_object(
           'estado', coalesce(i.didit_estado, 'sin_documento'),
           'gracia_hasta', case when coalesce(i.didit_estado, '') <> 'aprobado' and u.created_at < g.corte and now() < g.limite
                                then g.limite end)
    from auth.users u
    cross join public.verificacion_gracia g
    left join public.identidad_personas i on i.user_id = u.id
   where u.id = auth.uid();
$$;
revoke execute on function public.mi_verificacion() from public, anon;
grant execute on function public.mi_verificacion() to authenticated;

-- ---- Didit -------------------------------------------------------------------------------------------------------
-- 20261201100001 body plus `intentos`: the Didit sessions this person opened in the last 24 hours (didit-sesion caps them).
create or replace function public.didit_estado_de(p_user uuid) returns jsonb
  language sql stable security definer set search_path = '' as
$$
  select jsonb_build_object('estado', didit_estado, 'minutos', floor(extract(epoch from now() - didit_at) / 60),
                            'intentos', (select count(*) from public.registro_legal r
                                          where r.user_id = p_user and r.documento = 'autorizacion_didit'
                                            and r.aceptado_at > now() - interval '24 hours'))
    from public.identidad_personas where user_id = p_user;
$$;

-- 20261201100001 body; an approval of a document another account already has approved lands on en_uso.
create or replace function public.didit_resultado(p_sesion text, p_status text, p_docs text[], p_vendor text) returns text
  language plpgsql security definer set search_path = '' as
$$
declare
  r       public.identidad_personas;
  v_nuevo text;
  v_idx   text;
begin
  select * into r from public.identidad_personas where didit_sesion = p_sesion and user_id::text = p_vendor for update;
  if not found then return null; end if;
  v_nuevo := case
    when p_status = 'Approved' then
      case when exists (select 1 from unnest(coalesce(p_docs, '{}')) d
                         where upper(regexp_replace(coalesce(d, ''), '[\s.-]', '', 'g')) = public.identidad_descifrar(r.doc_cifrado))
           then 'aprobado' else 'no_coincide' end
    when p_status = 'Declined' then 'rechazado'
    when p_status in ('Expired', 'Abandoned', 'Kyc Expired') then 'sin_verificar'
    else 'en_proceso' end;
  if r.didit_estado = 'aprobado' and v_nuevo <> 'rechazado' then return r.didit_estado; end if;
  begin
    update public.identidad_personas set didit_estado = v_nuevo, didit_at = now() where user_id = r.user_id;
  exception when unique_violation then
    get stacked diagnostics v_idx = constraint_name;
    if v_idx <> 'identidad_personas_aprobado_unico' then raise; end if;
    v_nuevo := 'en_uso';
    update public.identidad_personas set didit_estado = v_nuevo, didit_at = now() where user_id = r.user_id;
  end;
  return v_nuevo;
end;
$$;

-- ---- correction through support ------------------------------------------------------------------------------------
alter table public.registro_legal drop constraint registro_legal_documento_check;
alter table public.registro_legal add constraint registro_legal_documento_check check (documento in
  ('politica_privacidad', 'aviso_rol', 'terminos_negocio', 'politica_negocio', 'autorizacion_documento', 'autorizacion_didit',
   'correccion_documento'));

-- The platform owner, from the dashboard SQL editor, after a Rectificación request. No API role can run it. The new
-- number must be verified again. An en_uso case takes two calls: one on the account that should lose the document
-- (sin_verificar frees it) and one on the en_uso account with the same number (it leaves en_uso and can verify again).
create function public.identidad_corregir(p_user uuid, p_tipo text, p_numero text, p_motivo text) returns void
  language plpgsql security definer set search_path = '' as
$$
declare d record;
begin
  if btrim(coalesce(p_motivo, '')) = '' then raise exception 'motivo_requerido'; end if;
  select * into d from public.identidad_normalizar(p_tipo, p_numero);
  update public.identidad_personas
     set doc_tipo = d.tipo, doc_cifrado = extensions.pgp_sym_encrypt(d.numero, public.identidad_clave()),
         doc_huella = public.identidad_huella(d.tipo, d.numero), didit_estado = 'sin_verificar', didit_sesion = null, didit_at = null
   where user_id = p_user;
  if not found then raise exception 'sin_documento'; end if;
  insert into public.registro_legal (aceptado_at, documento, version, finalidad, user_id, email, nombre, rol, negocio_id, negocio_nombre, doc_tipo, doc_cifrado)
  select now(), 'correccion_documento', 'soporte', btrim(p_motivo), p_user, u.email, p.nombre, p.rol, p.negocio_id, n.nombre, i.doc_tipo, i.doc_cifrado
    from public.identidad_personas i
    left join auth.users u on u.id = i.user_id
    left join public.profiles p on p.id = i.user_id
    left join public.negocios n on n.id = p.negocio_id
   where i.user_id = p_user;
end;
$$;
revoke execute on function public.identidad_corregir(uuid, text, text, text) from public, anon, authenticated, service_role;
