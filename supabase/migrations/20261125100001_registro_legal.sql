-- Legal acceptance log for the platform owner. Every record written to `consentimientos` (privacy policy)
-- and `aceptaciones` (role notice, business terms, business policies) is copied here by trigger, with a
-- snapshot of who accepted (email, name, role) and for which business. Unlike the source tables, it has no
-- foreign keys, so the proof survives the deletion of the account or the business (Decreto 1377 de 2013
-- art. 8: the controller keeps proof of the authorization). Append-only: rows cannot be updated, deleted or
-- truncated. No API role can read it (RLS on, no policy, no grant): it is read from the Supabase dashboard
-- (Table editor or SQL editor), which only the platform owner can open. No IP or user agent is stored, as
-- the privacy policy states (section on technical access logs: only the hosting providers keep those).

create table public.registro_legal (
  id             bigint generated always as identity primary key,
  aceptado_at    timestamptz not null,
  documento      text not null check (documento in ('politica_privacidad', 'aviso_rol', 'terminos_negocio', 'politica_negocio')),
  version        text not null,
  finalidad      text,
  user_id        uuid not null,
  email          text,
  nombre         text,
  rol            text,
  negocio_id     uuid,
  negocio_nombre text,
  registrado_at  timestamptz not null default now()
);
create index registro_legal_user on public.registro_legal (user_id, aceptado_at);
create index registro_legal_email on public.registro_legal (lower(email));
alter table public.registro_legal enable row level security;
revoke all on public.registro_legal from public, anon, authenticated, service_role;
grant select on public.registro_legal to service_role;

create function public.registro_legal_inmutable() returns trigger
  language plpgsql set search_path = '' as
$$
begin
  raise exception 'registro_legal_inmutable' using errcode = '42501';
end;
$$;
create trigger registro_legal_no_update before update or delete on public.registro_legal
  for each row execute function public.registro_legal_inmutable();
create trigger registro_legal_no_truncate before truncate on public.registro_legal
  for each statement execute function public.registro_legal_inmutable();

-- One trigger for both source tables: to_jsonb(new) reads the columns each one has
-- (consentimientos: policy_version, finalidad; aceptaciones: tipo, version, negocio_id).
create function public.registro_legal_anotar() returns trigger
  language plpgsql security definer set search_path = '' as
$$
declare
  r     jsonb := to_jsonb(new);
  v_neg uuid  := (r ->> 'negocio_id')::uuid;
begin
  if v_neg is null then select negocio_id into v_neg from public.profiles where id = new.user_id; end if;
  insert into public.registro_legal (aceptado_at, documento, version, finalidad, user_id, email, nombre, rol, negocio_id, negocio_nombre)
  select new.aceptado_at,
         coalesce(r ->> 'tipo', 'politica_privacidad'),
         coalesce(r ->> 'version', r ->> 'policy_version'),
         r ->> 'finalidad',
         new.user_id, u.email, p.nombre, p.rol, v_neg, n.nombre
    from (select 1) x
    left join auth.users u on u.id = new.user_id
    left join public.profiles p on p.id = new.user_id
    left join public.negocios n on n.id = v_neg;
  return null;
end;
$$;
revoke execute on function public.registro_legal_anotar(), public.registro_legal_inmutable() from public, anon, authenticated;

create trigger registro_legal_consentimientos after insert on public.consentimientos
  for each row execute function public.registro_legal_anotar();
create trigger registro_legal_aceptaciones after insert on public.aceptaciones
  for each row execute function public.registro_legal_anotar();

-- Backfill: the records that exist today, with today's snapshot of email, name and business.
insert into public.registro_legal (aceptado_at, documento, version, finalidad, user_id, email, nombre, rol, negocio_id, negocio_nombre)
select c.aceptado_at, 'politica_privacidad', c.policy_version, c.finalidad, c.user_id, u.email, p.nombre, p.rol, p.negocio_id, n.nombre
  from public.consentimientos c
  left join auth.users u on u.id = c.user_id
  left join public.profiles p on p.id = c.user_id
  left join public.negocios n on n.id = p.negocio_id
union all
select a.aceptado_at, a.tipo, a.version, null, a.user_id, u.email, p.nombre, p.rol, a.negocio_id, n.nombre
  from public.aceptaciones a
  left join auth.users u on u.id = a.user_id
  left join public.profiles p on p.id = a.user_id
  left join public.negocios n on n.id = a.negocio_id
order by 1;
