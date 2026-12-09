-- Block 4 of the security audit (tests/security/auditoria-ataques.test.mjs ATK-8, ATK-9, ATK-L3 and
-- tests/security/fuzz-api.test.mjs FZ-5).

-- ---- ATK-8: a member who owes money or has a walk under way cannot leave the business --------------------
-- Leaving turns the member's dog links inactive, which would also hide the debt from cuenta_bloqueo.
create or replace function public.miembro_salir() returns void
  language plpgsql security definer set search_path = '' as
$$
declare
  v_neg uuid := public.my_negocio();
  v_bloqueo text;
begin
  if auth.uid() is null or v_neg is null then raise exception 'no_autorizado' using errcode = '42501'; end if;
  if public.is_owner() then raise exception 'dueno_no_puede_salir'; end if;
  v_bloqueo := public.cuenta_bloqueo(auth.uid());
  if v_bloqueo ~ '(deuda_pendiente|paseo_en_curso)' then raise exception 'salida_pendiente: %', v_bloqueo; end if;
  perform public.miembro_baja_aplicar(auth.uid(), v_neg);
end;
$$;

-- ---- ATK-9: a debt blocks only the dog's current owners --------------------------------------------------
-- A co-owner whose link the principal ended (estado inactivo) no longer answers for the dog's walks.
create or replace function public.cuenta_bloqueo(p_uid uuid) returns text
  language sql stable security definer set search_path = '' as
$$
  select case when exists (select 1 from public.cuentas_congeladas where user_id = p_uid) then 'cuenta_congelada'
  when exists (select 1 from public.negocios where owner_id = p_uid) then 'dueno_soporte'
  else nullif(concat_ws(',',
    case when exists (select 1 from public.cobros c
                        join public.prestaciones p on p.id = c.prestacion_id
                        join public.perro_duenos d on d.perro_id = p.perro_id and d.dueno_id = p_uid and d.estado = 'activo'
                       where c.cobrable and not c.cobrado and p.estado = 'finalizado') then 'deuda_pendiente' end,
    case when exists (select 1 from public.prestaciones p
                       where p.estado in ('recibido', 'en_curso')
                         and (p.cuidador_id = p_uid
                              or p.perro_id in (select perro_id from public.perro_duenos where dueno_id = p_uid and estado = 'activo'))) then 'paseo_en_curso' end,
    case when exists (select 1 from public.prestaciones p
                       where p.perro_id in (select public.perros_solo_mios(p_uid)) and p.estado = 'programado'
                         and p.fecha >= (now() at time zone 'America/Bogota')::date and p.tipo not in ('comida', 'accesorio')) then 'paseos_programados' end,
    case when exists (select 1 from public.grupo_membresias m
                       where m.perro_id in (select public.perros_solo_mios(p_uid)) and coalesce(m.activo, true)) then 'salida_fija' end,
    case when exists (select 1 from public.suscripciones s
                       where s.estado = 'activa' and (s.dueno_id = p_uid or s.perro_id in (select public.perros_solo_mios(p_uid)))) then 'plan_activo' end,
    case when exists (select 1 from public.prestaciones p
                       where p.cuidador_id = p_uid and p.estado = 'programado' and p.fecha >= (now() at time zone 'America/Bogota')::date)
           or exists (select 1 from public.grupos g where g.cuidador_id = p_uid and coalesce(g.activo, true)) then 'paseos_asignados' end
  ), '') end
$$;

DO $$
declare f text := pg_get_functiondef('public.cuenta_pendientes()'::regprocedure);
begin
  -- Same rule in the list the person sees: only active links carry the dog's debt.
  if position('where dueno_id = v_uid)),' in f) = 0 then raise exception 'cuenta_pendientes changed: update this migration'; end if;
  execute replace(f, 'where dueno_id = v_uid)),', 'where dueno_id = v_uid and estado = ''activo'')),');
end $$;

-- ---- ATK-L3: a member removed from the business stops reading what he uploaded or reported ---------------
create or replace function public.can_see_foto(p_id uuid) returns boolean
  language sql stable security definer set search_path = '' as
$$ select coalesce(exists(
     select 1 from public.paseo_fotos f
     where f.id = p_id
       and ((not f.oculta and (f.expires_at > now() or f.retener)
             and ((f.subido_por = auth.uid() and f.negocio_id = public.my_negocio())
                  or (f.estado = 'lista' and exists(
                        select 1 from public.paseo_foto_perros t where t.foto_id = f.id and public.owns_dog(t.perro_id)))))
            or (f.oculta and f.negocio_id = public.my_negocio() and (public.is_owner() or public.is_office())))
   ), false) $$;

drop policy "incidentes read" on public.incidentes;
create policy "incidentes read" on public.incidentes for select to authenticated
  using ((negocio_id = public.my_negocio() and (public.is_owner() or public.is_office() or reportado_por = auth.uid()))
         or public.owns_dog(perro_id));

-- ---- FZ-5: the owner's personal document is read by the owner only ---------------------------------------
-- The office still reads a company NIT (public by nature); every member keeps the masked view through
-- negocio_identidad_publica().
drop policy "negocio_identidad read office" on public.negocio_identidad;
create policy "negocio_identidad read office" on public.negocio_identidad
  for select using (negocio_id = public.my_negocio() and (public.is_owner() or (public.is_office() and doc_tipo = 'NIT')));
