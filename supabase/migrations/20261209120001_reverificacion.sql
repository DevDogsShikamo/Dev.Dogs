-- Deleting an account asks for a selfie (owner decision, 2026-12-09): a person with an approved identity proves,
-- with Didit liveness + face match on the document, that they are its holder, in the 15 minutes before the
-- request. An account without an approved identity (grace period) confirms an emailed code instead.
-- Didit's decision reaches us only through the signed webhook (didit_resultado); the browser never says "approved".

create table public.reverificaciones (
  sesion      text primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  creada_at   timestamptz not null default now(),
  aprobada_at timestamptz
);
create index reverificaciones_user on public.reverificaciones (user_id, creada_at desc);
alter table public.reverificaciones enable row level security;
revoke all on public.reverificaciones from public, anon, authenticated, service_role;

-- What didit-sesion checks before opening (and paying) a session.
create function public.didit_reverificacion_estado(p_user uuid) returns jsonb
  language sql stable security definer set search_path = '' as
$$ select jsonb_build_object(
     'aprobada', exists (select 1 from public.identidad_personas where user_id = p_user and didit_estado = 'aprobado'),
     'intentos', (select count(*) from public.reverificaciones where user_id = p_user and creada_at > now() - interval '24 hours'),
     'minutos', (select floor(extract(epoch from now() - max(creada_at)) / 60) from public.reverificaciones where user_id = p_user and aprobada_at is null)) $$;
revoke execute on function public.didit_reverificacion_estado(uuid) from public, anon, authenticated;
grant execute on function public.didit_reverificacion_estado(uuid) to service_role;

create function public.didit_reverificacion_guardar(p_user uuid, p_sesion text) returns void
  language sql security definer set search_path = '' as
$$ insert into public.reverificaciones (sesion, user_id) values (p_sesion, p_user) $$;
revoke execute on function public.didit_reverificacion_guardar(uuid, text) from public, anon, authenticated;
grant execute on function public.didit_reverificacion_guardar(uuid, text) to service_role;

-- The webhook's decision for a re-verification session: approved only with liveness and face match passed AND the
-- document Didit read being the one this person already verified. The identity itself is never changed here.
create function public.reverificacion_resultado(p_sesion text, p_status text, p_docs text[], p_vendor text, p_facial boolean)
  returns text language plpgsql security definer set search_path = '' as
$$
declare
  v_user uuid;
  v_dec  text;
  v_docnum text := nullif(upper(regexp_replace(coalesce(p_docs[1], ''), '[\s.-]', '', 'g')), '');
  v_pers   text := nullif(upper(regexp_replace(coalesce(p_docs[2], ''), '[\s.-]', '', 'g')), '');
begin
  select r.user_id into v_user from public.reverificaciones r where r.sesion = p_sesion and r.user_id::text = p_vendor for update;
  if not found then return null; end if;
  select public.identidad_descifrar(i.doc_cifrado) into v_dec from public.identidad_personas i where i.user_id = v_user and i.didit_estado = 'aprobado';
  if p_status = 'Approved' and coalesce(p_facial, false) and v_dec is not null
     and ltrim(v_dec, '0') in (ltrim(v_docnum, '0'), ltrim(v_pers, '0')) then
    update public.reverificaciones set aprobada_at = now() where sesion = p_sesion and aprobada_at is null;
    return 'aprobado';
  end if;
  return case when p_status in ('Approved', 'Declined') then 'rechazado' else 'en_proceso' end;
end;
$$;
revoke execute on function public.reverificacion_resultado(text, text, text[], text, boolean) from public, anon, authenticated, service_role;

DO $$
declare f text; i int;
begin
  -- didit_resultado routes re-verification sessions to the function above before touching the identity.
  f := pg_get_functiondef('public.didit_resultado(text, text, text[], text, text, boolean)'::regprocedure);
  i := position(E'\nbegin\n' in f);
  if i = 0 then raise exception 'didit_resultado changed: update this migration'; end if;
  execute overlay(f placing E'\nbegin\n  if exists (select 1 from public.reverificaciones where sesion = p_sesion) then\n    return public.reverificacion_resultado(p_sesion, p_status, p_docs, p_vendor, p_facial);\n  end if;\n' from i for 7);

  -- cuenta_eliminar: a selfie for a verified identity, an emailed code otherwise. Asked after the blockers (debt,
  -- business owner, walks), so nobody takes a selfie only to learn the account cannot be deleted yet.
  f := pg_get_functiondef('public.cuenta_eliminar()'::regprocedure);
  i := position(E'\n  update public.propuestas' in f);
  if i = 0 then raise exception 'cuenta_eliminar changed: update this migration'; end if;
  execute replace(f, E'\n  update public.propuestas', E'\n  perform public.reverificacion_exigir();\n  update public.propuestas');
end $$;

create function public.reverificacion_exigir() returns void
  language plpgsql stable security definer set search_path = '' as
$$
begin
  if auth.uid() is null then return; end if;
  if not exists (select 1 from public.identidad_personas where user_id = auth.uid() and didit_estado = 'aprobado') then
    perform public.confirmacion_exigir();
    return;
  end if;
  if exists (select 1 from public.reverificaciones where user_id = auth.uid() and aprobada_at > now() - interval '15 minutes') then return; end if;
  -- A selfie sent minutes ago and not decided yet: wait for Didit instead of paying for another session.
  if exists (select 1 from public.reverificaciones where user_id = auth.uid() and aprobada_at is null and creada_at > now() - interval '10 minutes') then
    raise exception 'reverificacion_pendiente' using errcode = '42501';
  end if;
  raise exception 'reverificacion_requerida' using errcode = '42501';
end;
$$;
revoke execute on function public.reverificacion_exigir() from public, anon;
grant execute on function public.reverificacion_exigir() to authenticated;
