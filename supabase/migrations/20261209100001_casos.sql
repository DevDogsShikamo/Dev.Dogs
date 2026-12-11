-- Finding one person in ten years of data (owner decision, 2026-12-09). Support starts from what it has —
-- a document number, an email or an account id — and gets every account of that person (live, deleted or
-- frozen), the timeline of everything they did, and an evidence package with the chain check and the daily
-- seals. Every search states a reason and is itself logged. Service role only.

-- Retention: 10 years for every file, the longest legal duty that applies (Ley 962 de 2005 art. 28 and
-- Código de Comercio art. 60 for commercial records; Ley 791 de 2002, 10-year civil prescription; Código
-- Penal art. 83 for fraud-type offences, below 10 years). Longer has no basis (Ley 1581 temporality).
comment on column public.expedientes.conservar_hasta is 'Retención definitiva: 10 años (Ley 962/2005 art. 28; C. Co. art. 60; Ley 791/2002).';

-- The document fingerprint is bytea everywhere else; 20261208170001 stored it as text.
alter table public.expedientes alter column doc_huella type bytea
  using case when doc_huella like '\x%' then decode(substr(doc_huella, 3), 'hex') end;
-- The email is encrypted, so it is found by a keyed fingerprint like the document.
alter table public.expedientes add column correo_huella bytea;

create or replace function public.correo_huella(p_correo text) returns bytea
  language sql stable security definer set search_path = '' as
$$ select extensions.hmac(lower(trim(p_correo)), public.identidad_clave(), 'sha256') $$;
revoke execute on function public.correo_huella(text) from public, anon, authenticated, service_role;

update public.expedientes set correo_huella = public.correo_huella(extensions.pgp_sym_decrypt(correo_cifrado, public.identidad_clave()))
 where correo_cifrado is not null;
create index expedientes_doc_huella on public.expedientes (doc_huella);
create index expedientes_correo_huella on public.expedientes (correo_huella);

create or replace function public.expediente_sellar() returns trigger
  language plpgsql security definer set search_path = '' as
$$
begin
  insert into public.expedientes (user_id, doc_tipo, doc_cifrado, doc_huella, nombre_cifrado, correo_cifrado, correo_huella, cuenta_creada_at, motivo)
  select old.id, i.doc_tipo, i.doc_cifrado, i.doc_huella,
         case when p.nombre is not null then extensions.pgp_sym_encrypt(p.nombre, public.identidad_clave()) end,
         case when old.email is not null then extensions.pgp_sym_encrypt(old.email, public.identidad_clave()) end,
         case when old.email is not null then public.correo_huella(old.email) end,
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

-- Ten years of rows: a block-range index keeps date scans cheap at a fraction of a btree's size.
-- shortcut: no partitioning yet; partition auditoria by month once it passes ~50 million rows.
create index auditoria_at_brin on public.auditoria using brin (at);

create function public.caso_motivo(p_motivo text, p_por text, p_que text, p_ref text) returns void
  language plpgsql security definer set search_path = '' as
$$
begin
  if length(trim(coalesce(p_motivo, ''))) < 10 or length(trim(coalesce(p_por, ''))) < 3 then raise exception 'motivo_requerido'; end if;
  perform public.auditoria_anotar(null, 'LECTURA', p_que, p_ref, null,
                                  jsonb_build_object('motivo', left(p_motivo, 500), 'por', left(p_por, 120)));
end;
$$;
revoke execute on function public.caso_motivo(text, text, text, text) from public, anon, authenticated, service_role;

-- Every account of one person. Give one of: a document (type + number), an email, or an account id.
-- A document finds the live account, the deleted ones and the frozen one, plus whoever tried to sign up
-- with it (en_uso / no_coincide rows keep the fingerprint of the number they declared).
create function public.caso_buscar(p_doc_tipo text, p_doc_numero text, p_correo text, p_user uuid, p_motivo text, p_por text)
  returns table (user_id uuid, estado text, didit_estado text, cuenta_creada_at timestamptz, borrada_at timestamptz)
  language plpgsql security definer set search_path = '' as
$$
declare v_doc bytea; v_mail bytea;
begin
  perform public.caso_motivo(p_motivo, p_por, 'caso_buscar',
    coalesce(p_user::text, case when p_doc_numero is not null then 'documento' end, case when p_correo is not null then 'correo' end));
  if nullif(trim(p_doc_numero), '') is not null then
    select public.identidad_huella(d.tipo, d.numero) into v_doc from public.identidad_normalizar(p_doc_tipo, p_doc_numero) d;
  end if;
  if nullif(trim(p_correo), '') is not null then v_mail := public.correo_huella(p_correo); end if;
  if v_doc is null and v_mail is null and p_user is null then raise exception 'criterio_requerido'; end if;
  return query
    with ids as (
      select i.user_id from public.identidad_personas i where i.doc_huella = v_doc
      union select c.user_id from public.cuentas_congeladas c where c.doc_huella = v_doc
      union select e.user_id from public.expedientes e where e.doc_huella = v_doc or e.correo_huella = v_mail
      union select u.id from auth.users u where public.correo_huella(u.email) = v_mail
      union select p_user where p_user is not null
    )
    select ids.user_id,
           case when exists (select 1 from public.cuentas_congeladas c where c.user_id = ids.user_id) then 'congelada'
                when u.id is not null then 'activa'
                when e.user_id is not null then 'borrada'
                else 'desconocida' end,
           i.didit_estado, coalesce(u.created_at, e.cuenta_creada_at), e.borrada_at
      from ids
      left join auth.users u on u.id = ids.user_id
      left join public.expedientes e on e.user_id = ids.user_id
      left join public.identidad_personas i on i.user_id = ids.user_id
     where ids.user_id is not null
     order by 4;
end;
$$;
revoke execute on function public.caso_buscar(text, text, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.caso_buscar(text, text, text, uuid, text, text) to service_role;

-- What the accounts did, and what was done to their records, in a date range, oldest first.
create function public.caso_linea_tiempo(p_users uuid[], p_desde timestamptz, p_hasta timestamptz, p_motivo text, p_por text)
  returns setof public.auditoria
  language plpgsql security definer set search_path = '' as
$$
begin
  perform public.caso_motivo(p_motivo, p_por, 'caso_linea_tiempo', array_to_string(p_users, ','));
  if cardinality(p_users) is null or p_desde is null or p_hasta is null or p_hasta < p_desde then raise exception 'rango_invalido'; end if;
  return query
    select a.* from public.auditoria a
     where a.at between p_desde and p_hasta
       and (a.actor = any(p_users) or a.fila = any(select x::text from unnest(p_users) x))
       and a.operacion <> 'LECTURA'
     order by a.at, a.id;
end;
$$;
revoke execute on function public.caso_linea_tiempo(uuid[], timestamptz, timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.caso_linea_tiempo(uuid[], timestamptz, timestamptz, text, text) to service_role;

-- The package for a lawyer or the prosecutor: the timeline, whether the whole chain still checks out, and
-- the daily seals of the range (compare them with the write-once copies in R2, sellos/<dia>.json).
create function public.caso_evidencia(p_users uuid[], p_desde timestamptz, p_hasta timestamptz, p_motivo text, p_por text)
  returns jsonb
  language plpgsql security definer set search_path = '' as
$$
declare v_filas jsonb; v_roto bigint;
begin
  select coalesce(jsonb_agg(to_jsonb(t) - 'hash' || jsonb_build_object('hash', encode(t.hash, 'hex')) order by t.at, t.id), '[]')
    into v_filas from public.caso_linea_tiempo(p_users, p_desde, p_hasta, p_motivo, p_por) t;
  v_roto := public.auditoria_verificar();
  return jsonb_build_object(
    'generado_at', now(), 'por', p_por, 'motivo', p_motivo, 'cuentas', to_jsonb(p_users),
    'desde', p_desde, 'hasta', p_hasta, 'filas', v_filas,
    'cadena_integra', v_roto is null, 'primer_eslabon_roto', v_roto,
    'sellos', (select coalesce(jsonb_agg(jsonb_build_object('dia', s.dia, 'hash', encode(s.hash, 'hex')) order by s.dia), '[]')
                 from public.auditoria_sellos s where s.dia between (p_desde at time zone 'America/Bogota')::date
                                                              and (p_hasta at time zone 'America/Bogota')::date + 1));
end;
$$;
revoke execute on function public.caso_evidencia(uuid[], timestamptz, timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.caso_evidencia(uuid[], timestamptz, timestamptz, text, text) to service_role;
