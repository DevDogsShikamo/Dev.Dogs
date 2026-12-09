-- Security audit 2026-12-08, block 1: one row must not stop a nightly job for every business.
--   ATK-1  a malformed grupo_membresias.recurrencia (an owner can write it) made recurrencia_aplica raise inside
--          agenda_extender, which rolled back the whole agenda of every tenant. The recurrence is now validated on
--          write, and each membership runs in its own subtransaction: a failure is logged and the rest go on.
--   ATK-2  cuentas_purgar soft-deletes a dog only its leaving owner had; a dog with a profile photo raised
--          perro_con_foto (the photo guard) and rolled back the purge of every account. The purge now clears foto_at
--          and queues the R2 object for deletion (a database function cannot call R2), and each account runs in its
--          own subtransaction.
-- Failures of the jobs go to trabajos_errores; R2 objects left to delete go to r2_por_borrar. Neither is readable
-- through the API.

create table public.trabajos_errores (
  id      bigint generated always as identity primary key,
  trabajo text not null,
  ref     uuid,
  error   text not null,
  at      timestamptz not null default now()
);
alter table public.trabajos_errores enable row level security;
revoke all on public.trabajos_errores from public, anon, authenticated;

-- shortcut: nothing drains this queue yet (the photo is no longer served once foto_at is null); delete the objects
-- with wrangler, or add a scheduled Worker that drains it, before production volume grows.
create table public.r2_por_borrar (
  clave  text primary key,
  motivo text not null,
  at     timestamptz not null default now()
);
alter table public.r2_por_borrar enable row level security;
revoke all on public.r2_por_borrar from public, anon, authenticated;

-- The recurrence shapes recurrencia_aplica understands; anything else is refused on write.
create function public.recurrencia_valida(rec jsonb) returns boolean
  language plpgsql immutable set search_path = '' as
$$
begin
  if rec is null then return true; end if;
  if jsonb_typeof(rec) <> 'object' then return false; end if;
  if coalesce(rec ->> 'tipo', 'diario') not in ('diario', 'semanal', 'cada_n_dias', 'semanas_alternas') then return false; end if;
  if rec ? 'ancla' and (jsonb_typeof(rec -> 'ancla') <> 'string' or (rec ->> 'ancla') !~ '^\d{4}-\d{2}-\d{2}$') then return false; end if;
  if rec ? 'ancla' then perform (rec ->> 'ancla')::date; end if;
  if rec ? 'n' and not (jsonb_typeof(rec -> 'n') = 'number' and (rec ->> 'n') ~ '^\d{1,3}$' and (rec ->> 'n')::int between 1 and 365) then
    return false;
  end if;
  if rec ? 'dias' and (jsonb_typeof(rec -> 'dias') <> 'array' or exists (
       select 1 from jsonb_array_elements(rec -> 'dias') e
        where jsonb_typeof(e) <> 'string' or not (e #>> '{}' = any (array['lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'dom'])))) then
    return false;
  end if;
  return true;
exception when others then
  return false; -- an impossible date such as 2026-02-30
end;
$$;

alter table public.grupo_membresias
  add constraint grupo_membresias_recurrencia_valida check (public.recurrencia_valida(recurrencia));

-- The only public function without a pinned search_path (it reads no table).
alter function public.recurrencia_aplica(jsonb, date) set search_path = '';

create or replace function public.agenda_extender() returns integer
  language plpgsql security definer set search_path = '' as
$$
declare
  v_n integer := 0;
  m record;
  c integer;
begin
  for m in select gm.id from public.grupo_membresias gm join public.grupos g on g.id = gm.grupo_id
            where coalesce(gm.activo, true) and coalesce(g.activo, true) order by g.hora, gm.created_at
  loop
    begin
      select creados into c from public.agenda_materializar(m.id);
      v_n := v_n + coalesce(c, 0);
    exception when others then
      insert into public.trabajos_errores (trabajo, ref, error) values ('agenda_extender', m.id, sqlerrm);
    end;
  end loop;
  return v_n;
end;
$$;

create or replace function public.cuentas_purgar() returns integer
  language plpgsql security definer set search_path = '' as
$$
declare
  v_n integer := 0;
  c   record;
  l   record;
  v_otro uuid;
begin
  for c in select e.user_id from public.cuenta_eliminaciones e where e.eliminar_at <= now() order by e.eliminar_at loop
    continue when public.cuenta_bloqueo(c.user_id) is not null;
    begin
      for l in select pd.perro_id, pd.rol, p.negocio_id, p.foto_at from public.perro_duenos pd join public.perros p on p.id = pd.perro_id
                where pd.dueno_id = c.user_id and pd.estado = 'activo' loop
        select o.dueno_id into v_otro from public.perro_duenos o
         where o.perro_id = l.perro_id and o.dueno_id <> c.user_id and o.estado = 'activo' order by o.created_at nulls last limit 1;
        delete from public.perro_duenos where perro_id = l.perro_id and dueno_id = c.user_id;
        if v_otro is null then
          if l.foto_at is not null then
            insert into public.r2_por_borrar (clave, motivo) values ('p/' || l.negocio_id || '/' || l.perro_id || '.jpg', 'cuenta_purgada')
              on conflict (clave) do nothing;
            update public.perros set foto_at = null where id = l.perro_id;
          end if;
          perform public.perro_baja_aplicar(l.perro_id, l.negocio_id);
        elsif l.rol = 'principal' then
          update public.perro_duenos set rol = 'principal' where perro_id = l.perro_id and dueno_id = v_otro;
        end if;
      end loop;
      delete from auth.users where id = c.user_id;
      v_n := v_n + 1;
    exception when others then
      insert into public.trabajos_errores (trabajo, ref, error) values ('cuentas_purgar', c.user_id, sqlerrm);
    end;
  end loop;
  return v_n;
end;
$$;

revoke execute on function public.recurrencia_valida(jsonb) from public, anon;
grant execute on function public.recurrencia_valida(jsonb) to authenticated;
