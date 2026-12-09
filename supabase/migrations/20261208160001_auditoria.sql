-- Block 6 of the security audit: an append-only record of who changed what, from where.
-- Every write to a sensitive table leaves one row: the person (from the verified JWT), the role the request
-- ran as, the operation, the table and row, which columns changed, the new value of the operational columns
-- (state, role, money, assignment), and the IP and browser the request came from.
-- Personal data never lands here (names, phones, documents, notes are recorded by column name only), so a
-- purged account leaves no personal trace in the log; the row keys are opaque ids.
-- shortcut: refused attempts roll back with their transaction and are not logged here; the API gateway logs
-- them (Supabase API logs). A separate autonomous write (pg_background / an Edge Function) would be needed.
-- shortcut: the log grows without bound; add a retention job once its volume is known.

create table public.auditoria (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  actor      uuid,           -- auth.uid(); null for jobs and support (service_role)
  rol        text not null,  -- the request role: authenticated, service_role, postgres (jobs, migrations)
  operacion  text not null check (operacion in ('INSERT', 'UPDATE', 'DELETE')),
  tabla      text not null,
  fila       text,
  columnas   text[],         -- the columns an UPDATE changed
  valores    jsonb,          -- new values of the operational columns only
  ip         text,
  agente     text
);
create index auditoria_actor_at on public.auditoria (actor, at desc);
create index auditoria_tabla_fila on public.auditoria (tabla, fila);
alter table public.auditoria enable row level security;
revoke all on public.auditoria from public, anon, authenticated;
revoke insert, update, delete, truncate on public.auditoria from service_role;
grant select on public.auditoria to service_role;

-- Nobody rewrites history, not even through a SECURITY DEFINER function.
create function public.auditoria_inmutable() returns trigger
  language plpgsql set search_path = '' as
$$ begin raise exception 'auditoria_inmutable' using errcode = '42501'; end; $$;
create trigger trg_auditoria_inmutable before update or delete on public.auditoria
  for each row execute function public.auditoria_inmutable();
create trigger trg_auditoria_sin_truncate before truncate on public.auditoria
  for each statement execute function public.auditoria_inmutable();

create function public.auditoria_registrar() returns trigger
  language plpgsql security definer set search_path = '' as
$$
declare
  v_new jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  v_old jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_cols text[];
  v_hdr jsonb := nullif(current_setting('request.headers', true), '')::jsonb;
  v_rol text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', current_user);
  -- Values worth reading back; every other column is named only.
  v_seguras constant text[] := array['estado', 'rol', 'negocio_id', 'cuidador_id', 'servicio_id', 'perro_id', 'dueno_id',
    'grupo_id', 'precio', 'precio_aplicado', 'precio_mensual', 'cobrable', 'cobrado', 'activo', 'didit_estado',
    'finanzas', 'fecha', 'hora', 'modelo_cobro', 'tipo', 'oculta', 'retener', 'owner_id'];
begin
  if tg_op = 'UPDATE' then
    select array_agg(k order by k) into v_cols from jsonb_object_keys(v_new) k where v_new -> k is distinct from v_old -> k;
    if v_cols is null then return null; end if; -- a no-op update changes nothing worth a row
  end if;
  insert into public.auditoria (actor, rol, operacion, tabla, fila, columnas, valores, ip, agente)
  values (auth.uid(), v_rol, tg_op, tg_table_name,
          coalesce(v_row ->> 'id', v_row ->> 'user_id', v_row ->> 'prestacion_id', v_row ->> 'servicio_id', v_row ->> 'negocio_id', v_row ->> 'perro_id'),
          v_cols,
          case when tg_op = 'DELETE' then null else
            (select jsonb_object_agg(k, v_new -> k) from unnest(v_seguras) k
              where v_new ? k and (tg_op = 'INSERT' or k = any(v_cols))) end,
          split_part(coalesce(v_hdr ->> 'x-forwarded-for', v_hdr ->> 'cf-connecting-ip', ''), ',', 1),
          left(v_hdr ->> 'user-agent', 300));
  return null;
end;
$$;
revoke execute on function public.auditoria_registrar() from public, anon, authenticated;

DO $$
declare t text;
begin
  -- Identity, access and money: every write.
  foreach t in array array['identidad_personas', 'cuentas_congeladas', 'profiles', 'permisos', 'perro_duenos', 'negocio_identidad',
                           'negocios', 'grupos', 'grupo_membresias', 'suscripciones', 'tarifas', 'servicios', 'invitaciones', 'perros', 'nomina'] loop
    execute format('create trigger trg_auditoria after insert or update or delete on public.%I for each row execute function public.auditoria_registrar()', t);
  end loop;
  -- The walk book and its charges: changes and removals (the nightly agenda inserts thousands of planned rows).
  foreach t in array array['prestaciones', 'cobros'] loop
    execute format('create trigger trg_auditoria after update or delete on public.%I for each row execute function public.auditoria_registrar()', t);
  end loop;
end $$;
