-- Identity verification with Didit (option A: it never blocks the portals). The person opens a Didit session
-- from the app (Edge Function didit-sesion) and Didit reports the result to the Edge Function didit-webhook,
-- which checks Didit's signature. Only those functions, with the service role, change the state:
--   sin_verificar  gave the document at sign-up, no Didit session yet (or the last one expired / was abandoned)
--   en_proceso     a Didit session is open or under review
--   aprobado       Didit approved the document AND the number it read matches the one the person declared
--   no_coincide    Didit approved a document whose number is not the declared one
--   rechazado      Didit declined the document
-- Didit reads the document only (workflow without liveness or face match: no biometric data). DevDogs stores the
-- session id and the state; the number Didit read is compared and discarded, never stored.
-- "aprobado" means: an authentic document with the declared number. Without face match it does not prove the document
-- belongs to the person (product decision: nothing biometric). The webhook never trusts its own body: it re-reads the
-- decision from Didit, so out-of-order retries and old bodies cannot move the state. Only the latest session counts.

alter table public.identidad_personas
  add column didit_sesion text unique,
  add column didit_estado text not null default 'sin_verificar'
    check (didit_estado in ('sin_verificar', 'en_proceso', 'aprobado', 'no_coincide', 'rechazado')),
  add column didit_at timestamptz;

-- didit-sesion, BEFORE creating a Didit session: the state and minutes since the last session, or null without document.
create function public.didit_estado_de(p_user uuid) returns jsonb
  language sql stable security definer set search_path = '' as
$$
  select jsonb_build_object('estado', didit_estado, 'minutos', floor(extract(epoch from now() - didit_at) / 60))
    from public.identidad_personas where user_id = p_user;
$$;

-- registro_legal: opening a session is the person accepting, in Mis datos, that Didit receives the image of the document.
alter table public.registro_legal drop constraint registro_legal_documento_check;
alter table public.registro_legal add constraint registro_legal_documento_check check (documento in
  ('politica_privacidad', 'aviso_rol', 'terminos_negocio', 'politica_negocio', 'autorizacion_documento', 'autorizacion_didit'));

-- didit-sesion: the session Didit opened for this person. Raises sin_documento for an account without a document
-- (accounts created before 20261125100002 are never asked) and ya_verificado once approved.
create function public.didit_sesion_guardar(p_user uuid, p_sesion text) returns void
  language plpgsql security definer set search_path = '' as
$$
declare v_estado text;
begin
  select didit_estado into v_estado from public.identidad_personas where user_id = p_user for update;
  if not found then raise exception 'sin_documento'; end if;
  if v_estado = 'aprobado' then raise exception 'ya_verificado'; end if;
  update public.identidad_personas set didit_sesion = p_sesion, didit_estado = 'en_proceso', didit_at = now()
   where user_id = p_user;
  -- The text the person accepted by tapping "Verificar" is the one of this version (Mis datos).
  insert into public.registro_legal (aceptado_at, documento, version, user_id, email, nombre, rol, negocio_id, negocio_nombre, doc_tipo, doc_cifrado)
  select now(), 'autorizacion_didit', '2026-12-01-borrador', p_user, u.email, p.nombre, p.rol, p.negocio_id, n.nombre, i.doc_tipo, i.doc_cifrado
    from public.identidad_personas i
    left join auth.users u on u.id = i.user_id
    left join public.profiles p on p.id = i.user_id
    left join public.negocios n on n.id = p.negocio_id
   where i.user_id = p_user;
end;
$$;

-- didit-webhook: maps the Didit decision of the person's CURRENT session to the state and returns it (null = unknown
-- session, or vendor_data is not its owner). Approved compares the declared number with each number Didit read
-- (document_number, personal_number: a cédula may carry the NUIP in either), normalised like identidad_guardar.
-- An approved person stays approved unless Didit later declines the session.
create function public.didit_resultado(p_sesion text, p_status text, p_docs text[], p_vendor text) returns text
  language plpgsql security definer set search_path = '' as
$$
declare
  r       public.identidad_personas;
  v_nuevo text;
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
  update public.identidad_personas set didit_estado = v_nuevo, didit_at = now() where user_id = r.user_id;
  return v_nuevo;
end;
$$;

revoke execute on function public.didit_estado_de(uuid), public.didit_sesion_guardar(uuid, text),
  public.didit_resultado(text, text, text[], text) from public, anon, authenticated;
grant execute on function public.didit_estado_de(uuid), public.didit_sesion_guardar(uuid, text),
  public.didit_resultado(text, text, text[], text) to service_role;

-- 20261125100002 body plus the verification state.
create or replace function public.mi_identidad() returns jsonb
  language sql stable security definer set search_path = '' as
$$
  select jsonb_build_object('doc_tipo', doc_tipo, 'doc_numero', public.identidad_descifrar(doc_cifrado),
                            'autorizado_at', autorizado_at, 'verificacion', didit_estado)
    from public.identidad_personas where user_id = auth.uid();
$$;
