-- Optional face verification (SDD-5, product decision of 2026-12-01): liveness + face match against the document photo,
-- through a second Didit workflow (DIDIT_WORKFLOW_FACIAL_ID). Biometric data is sensitive (Ley 1581 de 2012 art. 5) and
-- no service may be conditioned on it (Decreto 1377 de 2013 art. 6): it is offered, never required, and whoever declines
-- verifies with the document only. DevDogs stores only whether it passed (facial); Didit keeps the images (12 months).

alter table public.identidad_personas add column facial boolean; -- null: never verified with the face check

alter table public.registro_legal drop constraint registro_legal_documento_check;
alter table public.registro_legal add constraint registro_legal_documento_check check (documento in
  ('politica_privacidad', 'aviso_rol', 'terminos_negocio', 'politica_negocio', 'autorizacion_documento', 'autorizacion_didit',
   'correccion_documento', 'autorizacion_biometrica'));

-- 20261201100001 body plus p_facial: the biometric authorization row. The 2-argument version is dropped, not overloaded.
drop function public.didit_sesion_guardar(uuid, text);
create function public.didit_sesion_guardar(p_user uuid, p_sesion text, p_facial boolean default false) returns void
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
  -- The optional face check: its own express authorization for the biometric data, logged before Didit captures it.
  if p_facial then
    insert into public.registro_legal (aceptado_at, documento, version, user_id, email, nombre, rol, negocio_id, negocio_nombre, doc_tipo, doc_cifrado)
    select now(), 'autorizacion_biometrica', '2026-12-01-borrador', p_user, u.email, p.nombre, p.rol, p.negocio_id, n.nombre, i.doc_tipo, i.doc_cifrado
      from public.identidad_personas i
      left join auth.users u on u.id = i.user_id
      left join public.profiles p on p.id = i.user_id
      left join public.negocios n on n.id = p.negocio_id
     where i.user_id = p_user;
  end if;
end;
$$;
revoke execute on function public.didit_sesion_guardar(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.didit_sesion_guardar(uuid, text, boolean) to service_role;

-- 20261201100004 body plus p_facial, stored only with an approval (cleared on Declined). The 5-argument version is dropped.
drop function public.didit_resultado(text, text, text[], text, text);
create function public.didit_resultado(p_sesion text, p_status text, p_docs text[], p_vendor text, p_tipo text default null,
                                       p_facial boolean default null)
  returns text
  language plpgsql security definer set search_path = '' as
$$
declare
  r        public.identidad_personas;
  v_nuevo  text;
  v_idx    text;
  v_dec    text;
  v_docnum text := nullif(upper(regexp_replace(coalesce(p_docs[1], ''), '[\s.-]', '', 'g')), '');
  v_pers   text := nullif(upper(regexp_replace(coalesce(p_docs[2], ''), '[\s.-]', '', 'g')), '');
  v_cand   text;
  v_t      text;
  v_n      text;
begin
  select * into r from public.identidad_personas where didit_sesion = p_sesion and user_id::text = p_vendor for update;
  if not found then return null; end if;
  if r.didit_estado = 'aprobado' and p_status <> 'Declined' then return r.didit_estado; end if;
  v_dec := public.identidad_descifrar(r.doc_cifrado);

  if p_status = 'Approved' and v_dec in (v_docnum, v_pers) then
    v_nuevo := 'aprobado';
  elsif p_status = 'Approved' then
    v_cand := case when p_tipo = 'PAS' then coalesce(v_docnum, v_pers) else coalesce(v_pers, v_docnum) end;
    if v_cand is not null then
      begin
        select n.tipo, n.numero into v_t, v_n from public.identidad_normalizar(coalesce(p_tipo, r.doc_tipo), v_cand) n;
      exception when raise_exception then
        begin
          select n.tipo, n.numero into v_t, v_n from public.identidad_normalizar(r.doc_tipo, v_cand) n;
        exception when raise_exception then v_n := null;
        end;
      end;
    end if;
    if v_n is null then
      v_nuevo := 'no_coincide';
    else
      update public.identidad_personas
         set doc_tipo = v_t, doc_cifrado = extensions.pgp_sym_encrypt(v_n, public.identidad_clave()),
             doc_huella = public.identidad_huella(v_t, v_n)
       where user_id = r.user_id;
      insert into public.registro_legal (aceptado_at, documento, version, finalidad, user_id, email, nombre, rol, negocio_id, negocio_nombre, doc_tipo, doc_cifrado)
      select now(), 'correccion_documento', 'didit', 'Número leído por Didit al verificar', r.user_id, u.email, p.nombre, p.rol,
             p.negocio_id, n.nombre, i.doc_tipo, i.doc_cifrado
        from public.identidad_personas i
        left join auth.users u on u.id = i.user_id
        left join public.profiles p on p.id = i.user_id
        left join public.negocios n on n.id = p.negocio_id
       where i.user_id = r.user_id;
      v_nuevo := 'aprobado';
    end if;
  elsif p_status = 'Declined' then v_nuevo := 'rechazado';
  elsif p_status in ('Expired', 'Abandoned', 'Kyc Expired') then v_nuevo := 'sin_verificar';
  else v_nuevo := 'en_proceso';
  end if;

  begin
    -- facial (SDD-5) is written in the same statement as the state, so the en_uso fallback below never keeps it.
    update public.identidad_personas
       set didit_estado = v_nuevo, didit_at = now(),
           facial = case v_nuevo when 'aprobado' then coalesce(p_facial, false) when 'rechazado' then null else facial end
     where user_id = r.user_id;
  exception when unique_violation then
    get stacked diagnostics v_idx = constraint_name;
    if v_idx <> 'identidad_personas_aprobado_unico' then raise; end if;
    v_nuevo := 'en_uso';
    update public.identidad_personas set didit_estado = v_nuevo, didit_at = now() where user_id = r.user_id;
  end;
  return v_nuevo;
end;
$$;
revoke execute on function public.didit_resultado(text, text, text[], text, text, boolean) from public, anon, authenticated;
grant execute on function public.didit_resultado(text, text, text[], text, text, boolean) to service_role;

-- 20261201100002 body; a support correction also clears the face check (the new number is verified again).
create or replace function public.identidad_corregir(p_user uuid, p_tipo text, p_numero text, p_motivo text) returns void
  language plpgsql security definer set search_path = '' as
$$
declare d record;
begin
  if btrim(coalesce(p_motivo, '')) = '' then raise exception 'motivo_requerido'; end if;
  select * into d from public.identidad_normalizar(p_tipo, p_numero);
  update public.identidad_personas
     set doc_tipo = d.tipo, doc_cifrado = extensions.pgp_sym_encrypt(d.numero, public.identidad_clave()),
         doc_huella = public.identidad_huella(d.tipo, d.numero), didit_estado = 'sin_verificar', didit_sesion = null, didit_at = null, facial = null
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

-- 20261201100001 body plus facial.
create or replace function public.mi_identidad() returns jsonb
  language sql stable security definer set search_path = '' as
$$
  select jsonb_build_object('doc_tipo', doc_tipo, 'doc_numero', public.identidad_descifrar(doc_cifrado),
                            'autorizado_at', autorizado_at, 'verificacion', didit_estado, 'facial', facial)
    from public.identidad_personas where user_id = auth.uid();
$$;
