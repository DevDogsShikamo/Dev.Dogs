-- Cost cap for Didit (owner decision 2026-12-16: keep the cost at 0). Since November 2026 the Didit free plan is
-- $10 of credit a month that does not roll over; past it every session is charged. didit-sesion now asks
-- didit_cupo before opening a session and refuses with cupo_agotado once this month's estimate would pass the cap.
-- The estimate counts the sessions this app opened this month (Bogotá calendar month) at Didit list prices:
--   * a document-only check: one registro_legal 'autorizacion_didit' row without its 'autorizacion_biometrica' twin;
--   * a check with the face: 'autorizacion_biometrica';
--   * a selfie before deleting the account: a reverificaciones row.
-- shortcut: Didit bills finished sessions only and its plan month may not start on the 1st, so this is a cautious
-- estimate; read the real balance in the Didit console and adjust tope_usd (null = no cap) when buying a top-up.
-- shortcut: two sessions opened at the same instant can both pass the last check; the overshoot is one session.
--
-- Also: the selfie before deleting the account now records its express biometric authorization in registro_legal
-- (documento 'autorizacion_biometrica_supresion', the text of Mis datos, policy 2026-12-10-borrador), like the
-- optional face check does, so the proof of consent survives the account.

create table public.didit_presupuesto (
  id              boolean primary key default true check (id),
  tope_usd        numeric(8, 2),
  costo_documento numeric(6, 3) not null,
  costo_facial    numeric(6, 3) not null,
  actualizado_at  timestamptz not null default now()
);
alter table public.didit_presupuesto enable row level security;
revoke all on public.didit_presupuesto from public, anon, authenticated, service_role;
-- Didit list prices of November 2026: ID verification $0.15; ID + passive liveness + face match + device/IP $0.33.
insert into public.didit_presupuesto (tope_usd, costo_documento, costo_facial) values (10, 0.15, 0.33);

create function public.didit_gasto_mes() returns numeric
  language sql stable security definer set search_path = '' as
$$
  with m as (select (date_trunc('month', now() at time zone 'America/Bogota')) at time zone 'America/Bogota' desde),
       n as (select (select count(*) from public.registro_legal r, m where r.documento = 'autorizacion_didit' and r.aceptado_at >= m.desde) sesiones,
                    (select count(*) from public.registro_legal r, m where r.documento = 'autorizacion_biometrica' and r.aceptado_at >= m.desde) faciales,
                    (select count(*) from public.reverificaciones v, m where v.creada_at >= m.desde) selfies)
  select (n.sesiones - n.faciales) * p.costo_documento + (n.faciales + n.selfies) * p.costo_facial
    from n, public.didit_presupuesto p
$$;

-- Whether one more session (with the face or not) still fits under this month's cap.
create function public.didit_cupo(p_facial boolean) returns boolean
  language sql stable security definer set search_path = '' as
$$
  select p.tope_usd is null
      or public.didit_gasto_mes() + case when p_facial then p.costo_facial else p.costo_documento end <= p.tope_usd
    from public.didit_presupuesto p
$$;

revoke execute on function public.didit_gasto_mes() from public, anon, authenticated;
revoke execute on function public.didit_cupo(boolean) from public, anon, authenticated;
grant execute on function public.didit_gasto_mes() to service_role;
grant execute on function public.didit_cupo(boolean) to service_role;

-- ---- the express authorization of the deletion selfie --------------------------------------------------------
alter table public.registro_legal drop constraint registro_legal_documento_check;
alter table public.registro_legal add constraint registro_legal_documento_check
  check (documento = any (array['politica_privacidad', 'aviso_rol', 'terminos_negocio', 'politica_negocio', 'autorizacion_documento',
                                'autorizacion_didit', 'correccion_documento', 'autorizacion_biometrica', 'autorizacion_biometrica_supresion']));

create or replace function public.didit_reverificacion_guardar(p_user uuid, p_sesion text) returns void
  language plpgsql security definer set search_path = '' as
$$
begin
  insert into public.reverificaciones (sesion, user_id) values (p_sesion, p_user);
  insert into public.registro_legal (aceptado_at, documento, version, user_id, email, nombre, rol, negocio_id, negocio_nombre, doc_tipo, doc_cifrado)
  select now(), 'autorizacion_biometrica_supresion', '2026-12-10-borrador', p_user, u.email, p.nombre, p.rol, p.negocio_id, n.nombre, i.doc_tipo, i.doc_cifrado
    from public.identidad_personas i
    left join auth.users u on u.id = i.user_id
    left join public.profiles p on p.id = i.user_id
    left join public.negocios n on n.id = p.negocio_id
   where i.user_id = p_user;
end;
$$;
