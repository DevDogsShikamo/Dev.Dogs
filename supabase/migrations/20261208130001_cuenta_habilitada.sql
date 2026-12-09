-- Security audit 2026-12-08, block 2: the server enforces what only the app enforced.
--   ATK-3  identity verification and the fraud freeze lived in the app guards only: a rejected, unverified (after the
--          grace) or frozen account kept using every RPC and table through the API, and anyone could provision a
--          business and act as its owner before verifying. my_negocio() now answers only for an enabled account
--          (cuenta_habilitada: not frozen, and verified by Didit or inside the grace of the accounts created before
--          the cut). Almost every policy and RPC already refuses a null tenant, so reads and writes close together.
--          What must work before verifying keeps working, because it does not go through my_negocio(): signing up
--          (provision_negocio, redeem_invite), the document and its verification, the own profile, Mis datos
--          (export, requests), the account deletion and its checklist.
--   ATK-5a didit_resultado approved an account carrying a frozen document (declared, or adopted from what Didit
--          read): it now lands on en_uso, the state of a document already used by another account (support decides).
--   ATK-5b a leading zero made the same CC or PPT another fingerprint: numeric documents drop their leading zeros.

create function public.cuenta_habilitada(p_uid uuid) returns boolean
  language sql stable security definer set search_path = '' as
$$
  select p_uid is not null
     and not exists (select 1 from public.cuentas_congeladas where user_id = p_uid)
     and (exists (select 1 from public.identidad_personas where user_id = p_uid and didit_estado = 'aprobado')
          or exists (select 1 from auth.users u, public.verificacion_gracia g
                      where u.id = p_uid and u.created_at < g.corte and now() < g.limite))
$$;
revoke execute on function public.cuenta_habilitada(uuid) from public, anon, authenticated;

create or replace function public.my_negocio() returns uuid
  language sql stable security definer set search_path = '' as
$$ select negocio_id from public.profiles where id = auth.uid() and public.cuenta_habilitada(auth.uid()) $$;

create or replace function public.identidad_normalizar(p_tipo text, p_numero text, out tipo text, out numero text)
  returns record language plpgsql immutable set search_path = '' as
$$
begin
  tipo := upper(btrim(coalesce(p_tipo, '')));
  numero := upper(regexp_replace(coalesce(p_numero, ''), '[\s.-]', '', 'g'));
  if tipo in ('CC', 'PPT') then numero := ltrim(numero, '0'); end if; -- 0123456789 and 123456789 are one document
  if not ((tipo = 'CC' and numero ~ '^[0-9]{5,10}$') or (tipo = 'CE' and numero ~ '^[0-9A-Z]{5,12}$')
          or (tipo = 'PAS' and numero ~ '^[0-9A-Z]{5,20}$') or (tipo = 'PPT' and numero ~ '^[0-9]{1,8}$')) then
    raise exception 'documento_invalido';
  end if;
end;
$$;

-- Fingerprints stored with leading zeros (none on staging; kept for any other database).
update public.identidad_personas
   set doc_huella = public.identidad_huella(doc_tipo, ltrim(public.identidad_descifrar(doc_cifrado), '0')),
       doc_cifrado = extensions.pgp_sym_encrypt(ltrim(public.identidad_descifrar(doc_cifrado), '0'), public.identidad_clave())
 where doc_tipo in ('CC', 'PPT') and public.identidad_descifrar(doc_cifrado) ~ '^0';
update public.cuentas_congeladas k set doc_huella = i.doc_huella
  from public.identidad_personas i where i.user_id = k.user_id and k.doc_huella is distinct from i.doc_huella;

create or replace function public.didit_resultado(p_sesion text, p_status text, p_docs text[], p_vendor text, p_tipo text default null, p_facial boolean default null)
  returns text language plpgsql security definer set search_path = '' as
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

  if p_status = 'Approved' and v_dec in (v_docnum, v_pers, ltrim(v_docnum, '0'), ltrim(v_pers, '0')) then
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

  -- A document frozen for fraud on another account is never approved again (whatever number was declared).
  if v_nuevo = 'aprobado' and exists (
       select 1 from public.cuentas_congeladas k join public.identidad_personas i on i.user_id = r.user_id
        where k.doc_huella = i.doc_huella and k.user_id <> r.user_id) then
    v_nuevo := 'en_uso';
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
