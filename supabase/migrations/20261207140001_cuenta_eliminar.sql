-- Account deletion (docs/sdd/TASK-030.md, phase D, D5). A client or an employee walker deletes his own account:
--   cuenta_eliminar()   refuses while he owes money (deuda_pendiente: a finished chargeable walk not paid, of any dog
--                       he is or was linked to), while a walk of his is in progress (paseo_en_curso), and for a business
--                       owner, company or independent (dueno_soporte: closing a business goes through support).
--                       Accepted: the future editable walks of the dogs only he owns are cancelled, their outings and
--                       plans end, the walks assigned to him are unassigned, the Ley 1581 supresion request is put on
--                       record, and the account waits 30 days.
--   cuenta_reactivar()  logging in again within those days takes it back (true when something was pending).
--   cuentas_purgar()    daily pg_cron job: re-checks the blocks, then anonymises (a co-owner becomes the principal of
--                       a shared dog, a dog only he owned is removed as perro_baja_aplicar does) and deletes the auth
--                       user. Walks, charges, incidents and reviews stay without his link (set null); his consents and
--                       requests follow their own retention rules; registro_legal is kept by law.
-- The pending deletions live in a table with no grants (profiles can be updated by its owner).

create table public.cuenta_eliminaciones (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  solicitada_at timestamptz not null default now(),
  eliminar_at  timestamptz not null,
  solicitud_id uuid references public.solicitudes_datos (id) on delete set null
);
alter table public.cuenta_eliminaciones enable row level security;
revoke all on public.cuenta_eliminaciones from public, anon, authenticated;

-- A review outlives its author (it was public and moderated): the author link becomes null.
alter table public.resenas alter column autor_id drop not null;
alter table public.resenas drop constraint resenas_autor_id_fkey,
  add constraint resenas_autor_id_fkey foreign key (autor_id) references public.profiles (id) on delete set null;

-- Why the account cannot be deleted now, or null.
create function public.cuenta_bloqueo(p_uid uuid) returns text
  language sql stable security definer set search_path = '' as
$$
  select case
    when exists (select 1 from public.negocios where owner_id = p_uid) then 'dueno_soporte'
    when exists (select 1 from public.cobros c
                   join public.prestaciones p on p.id = c.prestacion_id
                   join public.perro_duenos d on d.perro_id = p.perro_id and d.dueno_id = p_uid
                  where c.cobrable and not c.cobrado and p.estado = 'finalizado') then 'deuda_pendiente'
    when exists (select 1 from public.prestaciones p
                  where p.estado in ('recibido', 'en_curso')
                    and (p.cuidador_id = p_uid
                         or p.perro_id in (select perro_id from public.perro_duenos where dueno_id = p_uid and estado = 'activo'))) then 'paseo_en_curso'
  end
$$;

create function public.cuenta_eliminar() returns timestamptz
  language plpgsql security definer set search_path = '' as
$$
declare
  v_uid   uuid := auth.uid();
  v_hoy   date := (now() at time zone 'America/Bogota')::date;
  v_fin   date := (date_trunc('month', (now() at time zone 'America/Bogota')::date) + interval '1 month - 1 day')::date;
  v_motivo text;
  v_cuando timestamptz;
  v_sol   uuid;
  d       uuid;
begin
  if v_uid is null or not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  select eliminar_at into v_cuando from public.cuenta_eliminaciones where user_id = v_uid;
  if found then return v_cuando; end if;
  v_motivo := public.cuenta_bloqueo(v_uid);
  if v_motivo is not null then raise exception '%', v_motivo; end if;

  -- The dogs only he owns stop being scheduled (a shared dog stays with its other owner).
  for d in select pd.perro_id from public.perro_duenos pd
            where pd.dueno_id = v_uid and pd.estado = 'activo'
              and not exists (select 1 from public.perro_duenos o where o.perro_id = pd.perro_id and o.dueno_id <> v_uid and o.estado = 'activo')
  loop
    update public.prestaciones p
       set estado = 'cancelado',
           detalle = coalesce(p.detalle, '{}'::jsonb) || jsonb_build_object('cancelado_por', 'eliminacion', 'cancelado_at', now())
     where p.perro_id = d and p.tipo not in ('comida', 'accesorio') and public.agenda_editable(p);
    update public.grupo_membresias set activo = false, fecha_hasta = v_hoy where perro_id = d and coalesce(activo, true);
    update public.suscripciones set estado = 'cancelada', fin = v_fin where perro_id = d and estado = 'activa';
  end loop;
  -- As a walker: the business reassigns what he had.
  update public.prestaciones p set cuidador_id = null where p.cuidador_id = v_uid and public.agenda_editable(p);
  update public.grupos set cuidador_id = null where cuidador_id = v_uid;

  v_cuando := now() + interval '30 days';
  insert into public.solicitudes_datos (user_id, tipo, detalle, vence_at, estado, respondida_at, respuesta)
    values (v_uid, 'supresion', 'Eliminación de la cuenta desde la app.', public.dias_habiles_sumar(v_hoy, 15), 'respondida', now(),
            'Cuenta desactivada: se elimina el ' || to_char(v_cuando at time zone 'America/Bogota', 'DD/MM/YYYY')
            || ' si no vuelves a entrar. Se conservan sin tus datos los registros contables, de servicios y de incidentes.')
    returning id into v_sol;
  insert into public.cuenta_eliminaciones (user_id, eliminar_at, solicitud_id) values (v_uid, v_cuando, v_sol);
  return v_cuando;
end;
$$;

create function public.cuenta_reactivar() returns boolean
  language plpgsql security definer set search_path = '' as
$$
declare
  v_sol uuid;
begin
  if auth.uid() is null then return false; end if;
  delete from public.cuenta_eliminaciones where user_id = auth.uid() returning solicitud_id into v_sol;
  if not found then return false; end if;
  update public.solicitudes_datos
     set respuesta = 'El titular reactivó su cuenta el ' || to_char(now() at time zone 'America/Bogota', 'DD/MM/YYYY') || ': no se eliminó.',
         respondida_at = now(), estado = 'respondida'
   where id = v_sol;
  return true;
end;
$$;

create function public.cuentas_purgar() returns integer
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
    for l in select pd.perro_id, pd.rol, p.negocio_id from public.perro_duenos pd join public.perros p on p.id = pd.perro_id
              where pd.dueno_id = c.user_id and pd.estado = 'activo' loop
      select o.dueno_id into v_otro from public.perro_duenos o
       where o.perro_id = l.perro_id and o.dueno_id <> c.user_id and o.estado = 'activo' order by o.created_at nulls last limit 1;
      delete from public.perro_duenos where perro_id = l.perro_id and dueno_id = c.user_id;
      if v_otro is null then
        perform public.perro_baja_aplicar(l.perro_id, l.negocio_id);
      elsif l.rol = 'principal' then
        update public.perro_duenos set rol = 'principal' where perro_id = l.perro_id and dueno_id = v_otro;
      end if;
    end loop;
    delete from auth.users where id = c.user_id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

revoke execute on function public.cuenta_bloqueo(uuid), public.cuentas_purgar() from public, anon, authenticated;
revoke execute on function public.cuenta_eliminar(), public.cuenta_reactivar() from public, anon;
grant execute on function public.cuenta_eliminar(), public.cuenta_reactivar() to authenticated;

-- Daily at 04:30 UTC (23:30 Bogota). Idempotent like dd_purga_fotos.
select cron.unschedule(jobid) from cron.job where jobname = 'dd_cuentas_purgar';
select cron.schedule('dd_cuentas_purgar', '30 4 * * *', 'select public.cuentas_purgar()');
