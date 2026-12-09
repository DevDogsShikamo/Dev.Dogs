-- When Didit approves a document whose number is not the declared one, the account takes the number Didit read
-- (product decision of 2026-12-01): the person typed it wrong, the verified document IS the identity. Only a document
-- already approved on another account (en_uso) goes to support. Reviewed in SDD-4.
--   * The fingerprint is the NUMBER alone (it was type + number): declaring CE with someone's CC number no longer makes
--     a second approved "document". Existing rows are recomputed.
--   * The number read is chosen by document type, as Didit's data model describes the fields: a passport carries it in
--     document_number; an identity card or residence permit in personal_number (document_number may be the card
--     serial). shortcut: confirm with a live Colombian cédula and PPT which field and document_type Didit returns.
--   * A read number that fits no rule (or none read) is no_coincide, which the person may retry; never an error, so a
--     bad read never makes Didit retry the webhook forever.

-- ---- fingerprint: the number only ------------------------------------------------------------------------------------
-- p_tipo is kept so every caller stays as it is; it no longer takes part.
create or replace function public.identidad_huella(p_tipo text, p_numero text) returns bytea
  language sql stable security definer set search_path = '' as
$$ select extensions.hmac(p_numero, public.identidad_clave(), 'sha256') $$;
update public.identidad_personas set doc_huella = public.identidad_huella(doc_tipo, public.identidad_descifrar(doc_cifrado));

-- ---- didit_resultado with what Didit read ------------------------------------------------------------------------
-- p_docs is [document_number, personal_number] (nulls kept, so the position says which field); p_tipo is the Didit
-- document type mapped by the webhook (PAS, CC, CE) or null. The old 4-argument version is dropped, not overloaded.
drop function public.didit_resultado(text, text, text[], text);
create function public.didit_resultado(p_sesion text, p_status text, p_docs text[], p_vendor text, p_tipo text default null)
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
revoke execute on function public.didit_resultado(text, text, text[], text, text) from public, anon, authenticated;
grant execute on function public.didit_resultado(text, text, text[], text, text) to service_role;
